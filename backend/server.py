from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import logging
import uuid
import secrets
import requests
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
from fastapi import FastAPI, APIRouter, HTTPException, Request, Response, UploadFile, File, Depends, Query, Header
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict

from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout,
    CheckoutSessionResponse,
    CheckoutStatusResponse,
    CheckoutSessionRequest,
)

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger("nestro")

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

APP_NAME = os.environ.get("APP_NAME", "nestro")
JWT_ALGORITHM = "HS256"
JWT_SECRET = os.environ["JWT_SECRET"]
STRIPE_API_KEY = os.environ.get("STRIPE_API_KEY", "sk_test_emergent")
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")

STORAGE_URL = "https://integrations.emergentagent.com/objstore/api/v1/storage"
storage_key: Optional[str] = None

app = FastAPI(title="NESTRO API")
api = APIRouter(prefix="/api")

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email,
               "exp": datetime.now(timezone.utc) + timedelta(hours=24), "type": "access"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie("access_token", access_token, httponly=True, secure=False,
                        samesite="lax", max_age=86400, path="/")
    response.set_cookie("refresh_token", refresh_token, httponly=True, secure=False,
                        samesite="lax", max_age=604800, path="/")


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")


def public_user(user: dict) -> dict:
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user.get("name", ""),
        "role": user.get("role", "guest"),
        "avatar": user.get("avatar"),
        "created_at": user.get("created_at"),
    }


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


async def get_optional_user(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException:
        return None


# ---------------------------------------------------------------------------
# Brute force protection
# ---------------------------------------------------------------------------
LOCKOUT_THRESHOLD = 5
LOCKOUT_MINUTES = 15


async def check_lockout(identifier: str) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=LOCKOUT_MINUTES)
    entry = await db.login_attempts.find_one({"identifier": identifier})
    if entry and entry.get("count", 0) >= LOCKOUT_THRESHOLD:
        last = entry.get("last_at")
        if last and datetime.fromisoformat(last) > cutoff:
            raise HTTPException(status_code=429, detail="Too many failed attempts. Try again later.")


async def record_failed(identifier: str) -> None:
    await db.login_attempts.update_one(
        {"identifier": identifier},
        {"$inc": {"count": 1}, "$set": {"last_at": now_iso()}},
        upsert=True,
    )


async def clear_failed(identifier: str) -> None:
    await db.login_attempts.delete_one({"identifier": identifier})


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1, max_length=80)
    role: Optional[str] = "guest"  # guest | host


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str
    password: str = Field(min_length=6)


class ListingIn(BaseModel):
    title: str
    description: str
    location: str
    city: str
    country: str
    property_type: str  # cabin, beach, loft, villa, apartment, cottage
    price_per_night: float
    bedrooms: int = 1
    beds: int = 1
    bathrooms: float = 1.0
    max_guests: int = 2
    amenities: List[str] = []
    images: List[str] = []
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class BookingIn(BaseModel):
    listing_id: str
    check_in: str  # YYYY-MM-DD
    check_out: str
    guests: int = 1


class ReviewIn(BaseModel):
    rating: float = Field(ge=1, le=5)
    comment: str = Field(min_length=1, max_length=2000)


class CheckoutIn(BaseModel):
    booking_id: str
    origin_url: str


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------
def init_storage() -> Optional[str]:
    global storage_key
    if storage_key:
        return storage_key
    if not EMERGENT_LLM_KEY:
        logger.warning("EMERGENT_LLM_KEY not set; storage disabled")
        return None
    try:
        resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_LLM_KEY}, timeout=30)
        resp.raise_for_status()
        storage_key = resp.json()["storage_key"]
        return storage_key
    except Exception as e:
        logger.error(f"Storage init failed: {e}")
        return None


def put_object(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    if not key:
        raise HTTPException(status_code=503, detail="Storage unavailable")
    resp = requests.put(
        f"{STORAGE_URL}/objects/{path}",
        headers={"X-Storage-Key": key, "Content-Type": content_type},
        data=data, timeout=120,
    )
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    key = init_storage()
    if not key:
        raise HTTPException(status_code=503, detail="Storage unavailable")
    resp = requests.get(f"{STORAGE_URL}/objects/{path}",
                       headers={"X-Storage-Key": key}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


MIME = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
        "webp": "image/webp", "gif": "image/gif"}


# ---------------------------------------------------------------------------
# Routes — Auth
# ---------------------------------------------------------------------------
@api.post("/auth/register")
async def register(body: RegisterIn, response: Response):
    email = body.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = str(uuid.uuid4())
    role = body.role if body.role in ("guest", "host") else "guest"
    doc = {
        "id": user_id,
        "email": email,
        "password_hash": hash_password(body.password),
        "name": body.name.strip(),
        "role": role,
        "avatar": None,
        "created_at": now_iso(),
    }
    await db.users.insert_one(doc)
    access = create_access_token(user_id, email)
    refresh = create_refresh_token(user_id)
    set_auth_cookies(response, access, refresh)
    return public_user(doc)


@api.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response):
    email = body.email.lower().strip()
    ip = request.client.host if request.client else "unknown"
    identifier = f"{ip}:{email}"
    await check_lockout(identifier)
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        await record_failed(identifier)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await clear_failed(identifier)
    access = create_access_token(user["id"], email)
    refresh = create_refresh_token(user["id"])
    set_auth_cookies(response, access, refresh)
    return public_user(user)


@api.post("/auth/logout")
async def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return public_user(user)


@api.post("/auth/refresh")
async def refresh_token(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid token type")
    user = await db.users.find_one({"id": payload["sub"]})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    access = create_access_token(user["id"], user["email"])
    response.set_cookie("access_token", access, httponly=True, secure=False,
                        samesite="lax", max_age=86400, path="/")
    return {"ok": True}


@api.post("/auth/forgot-password")
async def forgot_password(body: ForgotPasswordIn):
    email = body.email.lower().strip()
    user = await db.users.find_one({"email": email})
    if user:
        token = secrets.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({
            "token": token,
            "user_id": user["id"],
            "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)),
            "used": False,
        })
        logger.info(f"Password reset link for {email}: /reset-password?token={token}")
    return {"ok": True}


@api.post("/auth/reset-password")
async def reset_password(body: ResetPasswordIn):
    record = await db.password_reset_tokens.find_one({"token": body.token, "used": False})
    if not record:
        raise HTTPException(status_code=400, detail="Invalid or expired token")
    expires_at = record["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Token expired")
    await db.users.update_one(
        {"id": record["user_id"]},
        {"$set": {"password_hash": hash_password(body.password)}}
    )
    await db.password_reset_tokens.update_one({"token": body.token}, {"$set": {"used": True}})
    return {"ok": True}


# ---------------------------------------------------------------------------
# Routes — Listings
# ---------------------------------------------------------------------------
def listing_doc_to_public(doc: dict) -> dict:
    doc = {k: v for k, v in doc.items() if k != "_id"}
    return doc


@api.get("/listings")
async def list_listings(
    location: Optional[str] = None,
    property_type: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    guests: Optional[int] = None,
    limit: int = 60,
):
    query: Dict[str, Any] = {"is_published": True}
    if location:
        query["$or"] = [
            {"city": {"$regex": location, "$options": "i"}},
            {"country": {"$regex": location, "$options": "i"}},
            {"location": {"$regex": location, "$options": "i"}},
            {"title": {"$regex": location, "$options": "i"}},
        ]
    if property_type and property_type != "all":
        query["property_type"] = property_type
    if min_price is not None:
        query.setdefault("price_per_night", {})["$gte"] = min_price
    if max_price is not None:
        query.setdefault("price_per_night", {})["$lte"] = max_price
    if guests is not None:
        query["max_guests"] = {"$gte": guests}
    items = await db.listings.find(query, {"_id": 0}).limit(limit).to_list(limit)
    return items


@api.get("/listings/{listing_id}")
async def get_listing(listing_id: str):
    doc = await db.listings.find_one({"id": listing_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Listing not found")
    host = await db.users.find_one({"id": doc["host_id"]}, {"_id": 0})
    doc["host"] = public_user(host) if host else None
    return doc


@api.post("/listings")
async def create_listing(body: ListingIn, user: dict = Depends(get_current_user)):
    if user.get("role") not in ("host", "admin"):
        await db.users.update_one({"id": user["id"]}, {"$set": {"role": "host"}})
        user["role"] = "host"
    listing_id = str(uuid.uuid4())
    doc = {
        "id": listing_id,
        "host_id": user["id"],
        "is_published": True,
        "created_at": now_iso(),
        "rating_avg": 0.0,
        "rating_count": 0,
        **body.model_dump(),
    }
    await db.listings.insert_one(doc)
    return listing_doc_to_public(doc)


@api.put("/listings/{listing_id}")
async def update_listing(listing_id: str, body: ListingIn, user: dict = Depends(get_current_user)):
    doc = await db.listings.find_one({"id": listing_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Listing not found")
    if doc["host_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not your listing")
    await db.listings.update_one({"id": listing_id}, {"$set": body.model_dump()})
    updated = await db.listings.find_one({"id": listing_id}, {"_id": 0})
    return updated


@api.delete("/listings/{listing_id}")
async def delete_listing(listing_id: str, user: dict = Depends(get_current_user)):
    doc = await db.listings.find_one({"id": listing_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Listing not found")
    if doc["host_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Not your listing")
    await db.listings.delete_one({"id": listing_id})
    return {"ok": True}


@api.get("/host/listings")
async def host_listings(user: dict = Depends(get_current_user)):
    items = await db.listings.find({"host_id": user["id"]}, {"_id": 0}).to_list(200)
    return items


# ---------------------------------------------------------------------------
# Routes — Reviews
# ---------------------------------------------------------------------------
@api.get("/listings/{listing_id}/reviews")
async def list_reviews(listing_id: str):
    items = await db.reviews.find({"listing_id": listing_id}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return items


@api.post("/listings/{listing_id}/reviews")
async def create_review(listing_id: str, body: ReviewIn, user: dict = Depends(get_current_user)):
    listing = await db.listings.find_one({"id": listing_id})
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    review = {
        "id": str(uuid.uuid4()),
        "listing_id": listing_id,
        "user_id": user["id"],
        "user_name": user.get("name", "Guest"),
        "rating": body.rating,
        "comment": body.comment,
        "created_at": now_iso(),
    }
    await db.reviews.insert_one(review)
    # Update aggregate rating
    pipeline = [
        {"$match": {"listing_id": listing_id}},
        {"$group": {"_id": None, "avg": {"$avg": "$rating"}, "count": {"$sum": 1}}},
    ]
    agg = await db.reviews.aggregate(pipeline).to_list(1)
    if agg:
        await db.listings.update_one(
            {"id": listing_id},
            {"$set": {"rating_avg": round(agg[0]["avg"], 2), "rating_count": agg[0]["count"]}},
        )
    review.pop("_id", None)
    return review


# ---------------------------------------------------------------------------
# Routes — Bookings
# ---------------------------------------------------------------------------
def days_between(check_in: str, check_out: str) -> int:
    d1 = datetime.fromisoformat(check_in)
    d2 = datetime.fromisoformat(check_out)
    return max(1, (d2 - d1).days)


@api.post("/bookings")
async def create_booking(body: BookingIn, user: dict = Depends(get_current_user)):
    listing = await db.listings.find_one({"id": body.listing_id})
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    try:
        d1 = datetime.fromisoformat(body.check_in)
        d2 = datetime.fromisoformat(body.check_out)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid dates")
    if d2 <= d1:
        raise HTTPException(status_code=400, detail="Check-out must be after check-in")
    if body.guests > listing.get("max_guests", 1):
        raise HTTPException(status_code=400, detail="Too many guests")
    nights = days_between(body.check_in, body.check_out)
    subtotal = float(listing["price_per_night"]) * nights
    service_fee = round(subtotal * 0.12, 2)
    total = round(subtotal + service_fee, 2)
    booking_id = str(uuid.uuid4())
    doc = {
        "id": booking_id,
        "listing_id": body.listing_id,
        "listing_title": listing["title"],
        "listing_image": (listing.get("images") or [None])[0],
        "host_id": listing["host_id"],
        "user_id": user["id"],
        "guest_name": user.get("name", "Guest"),
        "check_in": body.check_in,
        "check_out": body.check_out,
        "nights": nights,
        "guests": body.guests,
        "subtotal": subtotal,
        "service_fee": service_fee,
        "total": total,
        "currency": "usd",
        "status": "pending_payment",
        "payment_status": "unpaid",
        "created_at": now_iso(),
    }
    await db.bookings.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/bookings/me")
async def my_bookings(user: dict = Depends(get_current_user)):
    items = await db.bookings.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return items


@api.get("/bookings/{booking_id}")
async def get_booking(booking_id: str, user: dict = Depends(get_current_user)):
    doc = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Booking not found")
    if doc["user_id"] != user["id"] and doc["host_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden")
    return doc


@api.get("/host/bookings")
async def host_bookings(user: dict = Depends(get_current_user)):
    items = await db.bookings.find({"host_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return items


# ---------------------------------------------------------------------------
# Routes — Stripe Checkout
# ---------------------------------------------------------------------------
@api.post("/checkout/session")
async def create_checkout(body: CheckoutIn, request: Request, user: dict = Depends(get_current_user)):
    booking = await db.bookings.find_one({"id": body.booking_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking["user_id"] != user["id"]:
        raise HTTPException(status_code=403, detail="Not your booking")
    if booking.get("payment_status") == "paid":
        raise HTTPException(status_code=400, detail="Already paid")

    host_url = str(request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    origin = body.origin_url.rstrip("/")
    success_url = f"{origin}/booking/{booking['id']}/confirm?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/booking/{booking['id']}/cancel"

    amount = float(booking["total"])  # server-side amount
    metadata = {
        "booking_id": booking["id"],
        "listing_id": booking["listing_id"],
        "user_id": user["id"],
        "nights": str(booking["nights"]),
    }
    req = CheckoutSessionRequest(
        amount=amount,
        currency="usd",
        success_url=success_url,
        cancel_url=cancel_url,
        metadata=metadata,
    )
    session: CheckoutSessionResponse = await stripe_checkout.create_checkout_session(req)

    await db.payment_transactions.insert_one({
        "id": str(uuid.uuid4()),
        "session_id": session.session_id,
        "booking_id": booking["id"],
        "user_id": user["id"],
        "amount": amount,
        "currency": "usd",
        "metadata": metadata,
        "status": "initiated",
        "payment_status": "pending",
        "created_at": now_iso(),
    })
    await db.bookings.update_one({"id": booking["id"]},
                                 {"$set": {"checkout_session_id": session.session_id}})
    return {"url": session.url, "session_id": session.session_id}


@api.get("/checkout/status/{session_id}")
async def checkout_status(session_id: str, request: Request):
    tx = await db.payment_transactions.find_one({"session_id": session_id})
    if not tx:
        raise HTTPException(status_code=404, detail="Session not found")

    host_url = str(request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
    status: CheckoutStatusResponse = await stripe_checkout.get_checkout_status(session_id)

    # Idempotent update
    if tx["payment_status"] != "paid" and status.payment_status == "paid":
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"payment_status": "paid", "status": status.status,
                      "updated_at": now_iso()}},
        )
        booking_id = tx.get("booking_id")
        if booking_id:
            await db.bookings.update_one(
                {"id": booking_id},
                {"$set": {"payment_status": "paid", "status": "confirmed",
                          "confirmed_at": now_iso()}},
            )
    elif status.status == "expired":
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"payment_status": "expired", "status": "expired",
                      "updated_at": now_iso()}},
        )

    return {
        "session_id": session_id,
        "status": status.status,
        "payment_status": status.payment_status,
        "amount_total": status.amount_total,
        "currency": status.currency,
        "booking_id": tx.get("booking_id"),
    }


@api.post("/webhook/stripe")
async def stripe_webhook(request: Request):
    body = await request.body()
    signature = request.headers.get("Stripe-Signature", "")
    host_url = str(request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)
    try:
        evt = await stripe_checkout.handle_webhook(body, signature)
    except Exception as e:
        logger.error(f"Webhook error: {e}")
        return JSONResponse({"received": False}, status_code=400)

    if evt.payment_status == "paid" and evt.session_id:
        tx = await db.payment_transactions.find_one({"session_id": evt.session_id})
        if tx and tx.get("payment_status") != "paid":
            await db.payment_transactions.update_one(
                {"session_id": evt.session_id},
                {"$set": {"payment_status": "paid", "status": "complete",
                          "updated_at": now_iso()}},
            )
            booking_id = (evt.metadata or {}).get("booking_id") or tx.get("booking_id")
            if booking_id:
                await db.bookings.update_one(
                    {"id": booking_id},
                    {"$set": {"payment_status": "paid", "status": "confirmed",
                              "confirmed_at": now_iso()}},
                )
    return {"received": True}


# ---------------------------------------------------------------------------
# Routes — Upload
# ---------------------------------------------------------------------------
@api.post("/upload")
async def upload_file(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    ext = (file.filename.rsplit(".", 1)[-1] if file.filename and "." in file.filename else "bin").lower()
    if ext not in MIME:
        raise HTTPException(status_code=400, detail="Unsupported file type")
    data = await file.read()
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 8MB)")
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4()}.{ext}"
    result = put_object(path, data, MIME[ext])
    await db.files.insert_one({
        "id": str(uuid.uuid4()),
        "storage_path": result["path"],
        "user_id": user["id"],
        "original_filename": file.filename,
        "content_type": MIME[ext],
        "size": result.get("size", len(data)),
        "is_deleted": False,
        "created_at": now_iso(),
    })
    # Return URL the frontend can render
    return {"url": f"/api/files/{result['path']}", "path": result["path"]}


@api.get("/files/{path:path}")
async def serve_file(path: str):
    record = await db.files.find_one({"storage_path": path, "is_deleted": False})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    data, ct = get_object(path)
    return Response(content=data, media_type=record.get("content_type", ct))


# ---------------------------------------------------------------------------
# Root
# ---------------------------------------------------------------------------
@api.get("/")
async def root():
    return {"name": "NESTRO API", "status": "ok"}


@api.get("/health")
async def health():
    return {"ok": True}


# ---------------------------------------------------------------------------
# Seed data
# ---------------------------------------------------------------------------
SEED_LISTINGS = [
    {
        "title": "Oceanfront Modern Beach House",
        "description": "Floor-to-ceiling glass, private deck, and direct sand access. Wake up to the Pacific.",
        "location": "Malibu, California",
        "city": "Malibu",
        "country": "United States",
        "property_type": "beach",
        "price_per_night": 850,
        "bedrooms": 4, "beds": 5, "bathrooms": 3.5, "max_guests": 8,
        "amenities": ["Ocean view", "Private beach", "Hot tub", "Wi-Fi", "Kitchen", "Free parking", "Fireplace"],
        "images": [
            "https://images.unsplash.com/photo-1730005523015-422bd53dda0b?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzB8MHwxfHNlYXJjaHwyfHxtb2Rlcm4lMjBiZWFjaCUyMGhvdXNlJTIwYXJjaGl0ZWN0dXJlfGVufDB8fHx8MTc4MDM4NzQ1OHww&ixlib=rb-4.1.0&q=85",
            "https://images.pexels.com/photos/13203188/pexels-photo-13203188.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
            "https://images.unsplash.com/photo-1502672023488-70e25813eb80?w=1200&q=80",
            "https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=1200&q=80",
            "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1200&q=80",
        ],
        "rating_avg": 4.96, "rating_count": 142,
    },
    {
        "title": "Industrial Luxury Loft",
        "description": "Cast-iron columns, original brickwork, and 14-ft ceilings in the heart of SoHo.",
        "location": "SoHo, New York",
        "city": "New York", "country": "United States",
        "property_type": "loft",
        "price_per_night": 420,
        "bedrooms": 2, "beds": 2, "bathrooms": 2.0, "max_guests": 4,
        "amenities": ["Wi-Fi", "Workspace", "Elevator", "Kitchen", "Air conditioning", "Washer"],
        "images": [
            "https://images.unsplash.com/photo-1773069459487-3d2d7bb4532e?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Nzh8MHwxfHNlYXJjaHwzfHxsdXh1cnklMjB1cmJhbiUyMGxvZnQlMjBpbnRlcmlvcnxlbnwwfHx8fDE3ODAzODc0NTd8MA&ixlib=rb-4.1.0&q=85",
            "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=1200&q=80",
            "https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=1200&q=80",
            "https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=1200&q=80",
        ],
        "rating_avg": 4.88, "rating_count": 96,
    },
    {
        "title": "A-Frame Forest Retreat",
        "description": "A 1970s A-frame, restored and tucked into aspen groves. Wood stove and stargazing deck.",
        "location": "Aspen, Colorado",
        "city": "Aspen", "country": "United States",
        "property_type": "cabin",
        "price_per_night": 310,
        "bedrooms": 2, "beds": 3, "bathrooms": 1.0, "max_guests": 5,
        "amenities": ["Fireplace", "Hot tub", "Wi-Fi", "Kitchen", "Mountain view", "Ski-in/out"],
        "images": [
            "https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDJ8MHwxfHNlYXJjaHwxfHxjb3p5JTIwYS1mcmFtZSUyMGNhYmluJTIwZm9yZXN0fGVufDB8fHx8MTc4MDM4NzQ1OHww&ixlib=rb-4.1.0&q=85",
            "https://images.unsplash.com/photo-1570793005386-840846445fed?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDJ8MHwxfHNlYXJjaHwyfHxjb3p5JTIwYS1mcmFtZSUyMGNhYmluJTIwZm9yZXN0fGVufDB8fHx8MTc4MDM4NzQ1OHww&ixlib=rb-4.1.0&q=85",
            "https://images.unsplash.com/photo-1518602164578-cd0074062767?w=1200&q=80",
            "https://images.unsplash.com/photo-1542718610-a1d656d1884c?w=1200&q=80",
        ],
        "rating_avg": 5.0, "rating_count": 71,
    },
    {
        "title": "Hillside Golden Hour Villa",
        "description": "Infinity pool, panoramic coast views, and locally crafted furniture throughout.",
        "location": "Currumbin, Gold Coast",
        "city": "Currumbin", "country": "Australia",
        "property_type": "villa",
        "price_per_night": 600,
        "bedrooms": 5, "beds": 6, "bathrooms": 4.0, "max_guests": 10,
        "amenities": ["Pool", "Ocean view", "Wi-Fi", "Kitchen", "BBQ grill", "Hot tub", "Free parking"],
        "images": [
            "https://images.pexels.com/photos/28366031/pexels-photo-28366031.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
            "https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=1200&q=80",
            "https://images.unsplash.com/photo-1582268611958-ebfd161ef9cf?w=1200&q=80",
            "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&q=80",
        ],
        "rating_avg": 4.92, "rating_count": 53,
    },
    {
        "title": "Secluded Wooden Cabin",
        "description": "Hand-built cedar cabin steps from Banff trails. Wood-fire sauna in the back.",
        "location": "Banff, Alberta",
        "city": "Banff", "country": "Canada",
        "property_type": "cabin",
        "price_per_night": 250,
        "bedrooms": 2, "beds": 2, "bathrooms": 1.5, "max_guests": 4,
        "amenities": ["Sauna", "Wi-Fi", "Kitchen", "Fireplace", "Mountain view"],
        "images": [
            "https://images.unsplash.com/photo-1570793005386-840846445fed?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NDQ2NDJ8MHwxfHNlYXJjaHwyfHxjb3p5JTIwYS1mcmFtZSUyMGNhYmluJTIwZm9yZXN0fGVufDB8fHx8MTc4MDM4NzQ1OHww&ixlib=rb-4.1.0&q=85",
            "https://images.unsplash.com/photo-1518602164578-cd0074062767?w=1200&q=80",
            "https://images.unsplash.com/photo-1542718610-a1d656d1884c?w=1200&q=80",
        ],
        "rating_avg": 4.75, "rating_count": 38,
    },
    {
        "title": "Contemporary Art Apartment",
        "description": "Curated gallery walls, a Steinway upright, and a sunny Mitte balcony.",
        "location": "Mitte, Berlin",
        "city": "Berlin", "country": "Germany",
        "property_type": "apartment",
        "price_per_night": 180,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Wi-Fi", "Workspace", "Kitchen", "Balcony", "Piano"],
        "images": [
            "https://images.pexels.com/photos/7045921/pexels-photo-7045921.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940",
            "https://images.unsplash.com/photo-1502672023488-70e25813eb80?w=1200&q=80",
            "https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=1200&q=80",
        ],
        "rating_avg": 4.81, "rating_count": 64,
    },
    {
        "title": "Cliffside Cycladic Suite",
        "description": "Whitewashed walls, sunset cave bath, and a private terrace above the caldera.",
        "location": "Oia, Santorini",
        "city": "Santorini", "country": "Greece",
        "property_type": "villa",
        "price_per_night": 720,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Sea view", "Plunge pool", "Wi-Fi", "Air conditioning", "Breakfast"],
        "images": [
            "https://images.unsplash.com/photo-1570213489059-0aac6626d401?w=1200&q=80",
            "https://images.unsplash.com/photo-1602343168117-bb8ffe3e2e9f?w=1200&q=80",
            "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&q=80",
        ],
        "rating_avg": 4.97, "rating_count": 211,
    },
    {
        "title": "Kyoto Machiya Townhouse",
        "description": "Restored 1920s machiya with tatami rooms, a small zen garden, and cedar bath.",
        "location": "Higashiyama, Kyoto",
        "city": "Kyoto", "country": "Japan",
        "property_type": "cottage",
        "price_per_night": 290,
        "bedrooms": 2, "beds": 4, "bathrooms": 1.0, "max_guests": 4,
        "amenities": ["Tatami", "Garden", "Wi-Fi", "Kitchen", "Cedar bath"],
        "images": [
            "https://images.unsplash.com/photo-1545569310-c55e6e0e1aae?w=1200&q=80",
            "https://images.unsplash.com/photo-1480796927426-f609979314bd?w=1200&q=80",
            "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?w=1200&q=80",
        ],
        "rating_avg": 4.89, "rating_count": 87,
    },
    # --- Indore, India (Real hotels — representative stock imagery) ---
    {
        "title": "Radisson Blu Hotel Indore",
        "description": "5★ luxury hotel in Vijay Nagar. Indoor pool, rooftop spa, contemporary rooms and easy access to Bombay Hospital and Phoenix Citadel. A dependable base for business and leisure travelers alike.",
        "location": "Scheme 94, Sector C, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 140,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Spa", "Gym", "Wi-Fi", "Air conditioning", "Restaurant", "Bar", "24×7 concierge", "Free parking"],
        "images": [
            "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1400&q=80",
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=80",
            "https://images.unsplash.com/photo-1445019980597-93fa8acb246c?w=1400&q=80",
            "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=80",
            "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1400&q=80",
        ],
        "rating_avg": 4.6, "rating_count": 2140,
    },
    {
        "title": "Indore Marriott Hotel",
        "description": "5★ Marriott flagship on Vijay Nagar. 236 rooms with skyline views, an all-day dining restaurant, rooftop bar, and one of Indore's largest ballrooms.",
        "location": "H-2, Scheme 94, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 130,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Spa", "Gym", "Wi-Fi", "Air conditioning", "Restaurant", "Bar", "Concierge", "Business center"],
        "images": [
            "https://images.unsplash.com/photo-1445019980597-93fa8acb246c?w=1400&q=80",
            "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1400&q=80",
            "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=80",
            "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1400&q=80",
        ],
        "rating_avg": 4.5, "rating_count": 1876,
    },
    {
        "title": "Sayaji Hotel Indore",
        "description": "5★ flagship of the Sayaji group. Grand marble lobby, multi-cuisine restaurants (Sana-di-ge, MBB), a large swimming pool and lush landscaped grounds off H-1 Scheme 54.",
        "location": "H-1, Scheme 54, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 110,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Spa", "Gym", "Wi-Fi", "Air conditioning", "Restaurant", "Bar", "Free parking", "Airport shuttle"],
        "images": [
            "https://images.unsplash.com/photo-1596436889106-be35e843f974?w=1400&q=80",
            "https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1400&q=80",
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=80",
            "https://images.unsplash.com/photo-1595576508898-0ad5c879a061?w=1400&q=80",
        ],
        "rating_avg": 4.4, "rating_count": 3125,
    },
    {
        "title": "Sheraton Grand Palace Indore",
        "description": "5★ Sheraton on Sweety Road, adjacent to the Race Course. Expansive rooms, refined dining, indoor pool and a serene spa — one of Indore's most polished stays.",
        "location": "Sweety Road, near Race Course, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 150,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Spa", "Gym", "Wi-Fi", "Air conditioning", "Multi-cuisine restaurant", "Bar", "Concierge", "Free parking"],
        "images": [
            "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1400&q=80",
            "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1400&q=80",
            "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1400&q=80",
            "https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1400&q=80",
        ],
        "rating_avg": 4.5, "rating_count": 1420,
    },
    {
        "title": "The Park Indore",
        "description": "5★ boutique-luxury by The Park hotels. Iconic contemporary design, rooftop bar, Aqua pool and prime location near Bombay Hospital in Vijay Nagar.",
        "location": "10, Scheme 94, Sector C, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "loft",
        "price_per_night": 135,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Spa", "Gym", "Wi-Fi", "Air conditioning", "Rooftop bar", "Restaurant", "24×7 room service"],
        "images": [
            "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1400&q=80",
            "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1400&q=80",
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=80",
            "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=80",
        ],
        "rating_avg": 4.5, "rating_count": 980,
    },
    {
        "title": "Effotel by Sayaji Indore",
        "description": "4★ Effotel by Sayaji. 181 modern rooms, a five-minute walk to Bombay Hospital, well-appointed for business travelers with a great pool deck and evening lounge.",
        "location": "Plot 10, Scheme 94, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 70,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Pool", "Gym", "Wi-Fi", "Air conditioning", "Restaurant", "Bar", "Free parking", "Airport shuttle"],
        "images": [
            "https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?w=1400&q=80",
            "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=80",
            "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=1400&q=80",
            "https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1400&q=80",
        ],
        "rating_avg": 4.3, "rating_count": 2650,
    },
    {
        "title": "Lemon Tree Hotel Indore",
        "description": "4★ Lemon Tree Hotel near South Tukoganj. Cheerful contemporary rooms, all-day dining, eco-friendly initiatives, and complimentary airport transfer.",
        "location": "Near Bombay Hospital, Vijay Nagar",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 60,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Wi-Fi", "Air conditioning", "Restaurant", "Gym", "Free parking", "Airport shuttle", "24×7 front desk"],
        "images": [
            "https://images.unsplash.com/photo-1551776235-dde6d482980b?w=1400&q=80",
            "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=1400&q=80",
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=80",
            "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1400&q=80",
        ],
        "rating_avg": 4.2, "rating_count": 1780,
    },
    {
        "title": "Ginger Indore",
        "description": "3★ smart-basic from the Taj group, close to Devi Ahilya Bai Holkar Airport. Bright, functional rooms, a Qmin café and a great value for shorter stays.",
        "location": "Near Airport, Rau",
        "city": "Indore", "country": "India",
        "property_type": "apartment",
        "price_per_night": 40,
        "bedrooms": 1, "beds": 1, "bathrooms": 1.0, "max_guests": 2,
        "amenities": ["Wi-Fi", "Air conditioning", "Café", "24×7 front desk", "Airport shuttle", "Free parking"],
        "images": [
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=1400&q=80",
            "https://images.unsplash.com/photo-1590490360182-c33d57733427?w=1400&q=80",
            "https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=1400&q=80",
        ],
        "rating_avg": 4.1, "rating_count": 1230,
    },
]


async def seed_users():
    seeds = [
        {"email": os.environ.get("ADMIN_EMAIL", "admin@nestro.com"),
         "password": os.environ.get("ADMIN_PASSWORD", "Admin@Nestro123"),
         "name": "Nestro Admin", "role": "admin"},
        {"email": "host@nestro.com", "password": "Host@Nestro123",
         "name": "Lena Park", "role": "host"},
        {"email": "guest@nestro.com", "password": "Guest@Nestro123",
         "name": "Sam Rivera", "role": "guest"},
    ]
    ids = {}
    for s in seeds:
        existing = await db.users.find_one({"email": s["email"]})
        if existing:
            if not verify_password(s["password"], existing["password_hash"]):
                await db.users.update_one(
                    {"email": s["email"]},
                    {"$set": {"password_hash": hash_password(s["password"]),
                              "name": s["name"], "role": s["role"]}},
                )
            ids[s["role"]] = existing["id"]
        else:
            uid = str(uuid.uuid4())
            await db.users.insert_one({
                "id": uid, "email": s["email"],
                "password_hash": hash_password(s["password"]),
                "name": s["name"], "role": s["role"], "avatar": None,
                "created_at": now_iso(),
            })
            ids[s["role"]] = uid
    return ids


async def seed_listings(host_ids: List[str]):
    for idx, raw in enumerate(SEED_LISTINGS):
        host_id = host_ids[idx % len(host_ids)]
        existing = await db.listings.find_one({"title": raw["title"]})
        if existing:
            continue
        doc = {
            "id": str(uuid.uuid4()),
            "host_id": host_id,
            "is_published": True,
            "created_at": now_iso(),
            "latitude": None, "longitude": None,
            **raw,
        }
        await db.listings.insert_one(doc)


# ---------------------------------------------------------------------------
# Startup
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def startup():
    try:
        await db.users.create_index("email", unique=True)
        await db.listings.create_index("host_id")
        await db.bookings.create_index("user_id")
        await db.bookings.create_index("host_id")
        await db.reviews.create_index("listing_id")
        await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
        await db.login_attempts.create_index("identifier")
        await db.payment_transactions.create_index("session_id", unique=True)
    except Exception as e:
        logger.warning(f"Index creation issue: {e}")

    ids = await seed_users()
    host_pool = [ids.get("admin"), ids.get("host")]
    host_pool = [h for h in host_pool if h]
    # One-time cleanup of earlier fictional Indore seed titles
    await db.listings.delete_many({"title": {"$in": [
        "Sarafa Nights Heritage Suite",
        "Vijay Nagar Boutique Studio",
        "Rajwada Palace-View Loft",
        "AB Road Skyline Serviced Apartment",
        "Mhow Hills Colonial Cottage",
    ]}})
    if host_pool:
        await seed_listings(host_pool)
    try:
        init_storage()
    except Exception as e:
        logger.warning(f"Storage init at startup: {e}")
    logger.info("NESTRO startup complete")


@app.on_event("shutdown")
async def shutdown():
    client.close()


# ---------------------------------------------------------------------------
# Mount
# ---------------------------------------------------------------------------
app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
