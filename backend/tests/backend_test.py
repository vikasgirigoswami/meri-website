"""NESTRO backend API tests — covers auth, listings, reviews, bookings, Stripe, uploads."""
import os
import io
import time
import uuid
import pytest
import requests
from datetime import datetime, timedelta

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://book-homes-4.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN = {"email": "admin@nestro.com", "password": "Admin@Nestro123"}
HOST = {"email": "host@nestro.com", "password": "Host@Nestro123"}
GUEST = {"email": "guest@nestro.com", "password": "Guest@Nestro123"}


# ---------- helpers / fixtures ----------
def new_session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


def login(session, creds):
    r = session.post(f"{API}/auth/login", json=creds, timeout=20)
    return r


@pytest.fixture(scope="module")
def admin_session():
    s = new_session()
    r = login(s, ADMIN)
    if r.status_code != 200:
        pytest.skip(f"Admin login failed: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="module")
def host_session():
    s = new_session()
    r = login(s, HOST)
    if r.status_code != 200:
        pytest.skip(f"Host login failed: {r.status_code} {r.text}")
    return s


@pytest.fixture(scope="module")
def guest_session():
    s = new_session()
    r = login(s, GUEST)
    if r.status_code != 200:
        pytest.skip(f"Guest login failed: {r.status_code} {r.text}")
    return s


# ---------- Public endpoints ----------
class TestPublic:
    def test_root(self):
        r = requests.get(f"{API}/", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d.get("status") == "ok"

    def test_listings_count(self):
        r = requests.get(f"{API}/listings", timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        assert len(data) >= 8, f"Expected at least 8 seeded listings, got {len(data)}"
        first = data[0]
        for key in ("id", "title", "host_id", "price_per_night", "property_type"):
            assert key in first, f"missing {key}"

    def test_listing_detail(self):
        listings = requests.get(f"{API}/listings", timeout=15).json()
        lid = listings[0]["id"]
        r = requests.get(f"{API}/listings/{lid}", timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d["id"] == lid
        # Detail expected to contain amenities (host info may be in 'host' or just host_id)
        assert "amenities" in d or "images" in d

    def test_listing_not_found(self):
        r = requests.get(f"{API}/listings/does-not-exist-xxx", timeout=15)
        assert r.status_code == 404


# ---------- Auth ----------
class TestAuth:
    def test_register_new_user_sets_cookies(self):
        s = new_session()
        email = f"TEST_user_{uuid.uuid4().hex[:8]}@nestro.com"
        r = s.post(f"{API}/auth/register",
                   json={"email": email, "password": "Passw0rd!", "name": "Test User", "role": "guest"},
                   timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["email"] == email.lower()
        # cookies set
        assert "access_token" in s.cookies, f"access_token cookie not set; got {s.cookies.get_dict()}"
        assert "refresh_token" in s.cookies
        # me works
        r2 = s.get(f"{API}/auth/me", timeout=15)
        assert r2.status_code == 200
        assert r2.json()["email"] == email.lower()

    def test_register_duplicate_email(self):
        s = new_session()
        r = s.post(f"{API}/auth/register",
                   json={"email": ADMIN["email"], "password": "Passw0rd!", "name": "Dup", "role": "guest"},
                   timeout=15)
        assert r.status_code == 400

    def test_login_admin(self, admin_session):
        r = admin_session.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN["email"]

    def test_wrong_password_returns_401(self):
        s = new_session()
        r = s.post(f"{API}/auth/login",
                   json={"email": ADMIN["email"], "password": "wrong-password-zzz"},
                   timeout=15)
        assert r.status_code in (401, 429)

    def test_logout_clears_cookies(self, guest_session):
        # use a temporary session so we don't kill the shared one
        s = new_session()
        r = login(s, GUEST)
        assert r.status_code == 200
        rl = s.post(f"{API}/auth/logout", timeout=15)
        assert rl.status_code == 200
        # me should fail after logout (cookie cleared)
        r2 = s.get(f"{API}/auth/me", timeout=15)
        assert r2.status_code == 401

    def test_brute_force_lockout(self):
        """6 failed attempts should trigger 429 lockout (per the spec)."""
        s = new_session()
        # Use a unique email so we don't lock out a real account permanently
        fake_email = f"TEST_bf_{uuid.uuid4().hex[:8]}@nestro.com"
        statuses = []
        for _ in range(7):
            r = s.post(f"{API}/auth/login",
                       json={"email": fake_email, "password": "wrong"},
                       timeout=15)
            statuses.append(r.status_code)
        assert 429 in statuses, f"Expected 429 lockout in {statuses}"


# ---------- Listings (host) ----------
created_listing_id = {"id": None}


class TestHostListings:
    def test_host_create_listing(self, host_session):
        payload = {
            "title": "TEST_Listing Sunset Villa",
            "description": "Test listing created by automated test",
            "location": "Test City, TC",
            "city": "Test City",
            "country": "TC",
            "property_type": "beach",
            "price_per_night": 199.0,
            "max_guests": 4,
            "bedrooms": 2,
            "beds": 2,
            "bathrooms": 1,
            "amenities": ["Wifi", "Pool"],
            "images": ["https://images.unsplash.com/photo-1"],
        }
        r = host_session.post(f"{API}/listings", json=payload, timeout=20)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["title"] == payload["title"]
        assert d["price_per_night"] == 199.0
        assert "id" in d
        created_listing_id["id"] = d["id"]

    def test_host_listings_includes_new(self, host_session):
        r = host_session.get(f"{API}/host/listings", timeout=15)
        assert r.status_code == 200
        ids = [x["id"] for x in r.json()]
        assert created_listing_id["id"] in ids

    def test_non_owner_cannot_update(self, guest_session):
        if not created_listing_id["id"]:
            pytest.skip("no listing created")
        payload = {
            "title": "Hacked", "description": "x", "location": "x", "city": "x",
            "country": "x", "property_type": "beach", "price_per_night": 1.0,
            "max_guests": 1, "bedrooms": 1, "beds": 1, "bathrooms": 1,
            "amenities": [], "images": [],
        }
        r = guest_session.put(f"{API}/listings/{created_listing_id['id']}", json=payload, timeout=15)
        assert r.status_code == 403

    def test_owner_can_delete(self, host_session):
        if not created_listing_id["id"]:
            pytest.skip("no listing created")
        r = host_session.delete(f"{API}/listings/{created_listing_id['id']}", timeout=15)
        assert r.status_code == 200


# ---------- Reviews ----------
class TestReviews:
    def test_create_review_updates_rating(self, guest_session):
        listings = requests.get(f"{API}/listings", timeout=15).json()
        lid = listings[0]["id"]
        before = requests.get(f"{API}/listings/{lid}", timeout=15).json()
        r = guest_session.post(f"{API}/listings/{lid}/reviews",
                               json={"rating": 5, "comment": "TEST_great stay"},
                               timeout=15)
        assert r.status_code == 200, r.text
        rev = r.json()
        assert rev["rating"] == 5
        # rating updated
        after = requests.get(f"{API}/listings/{lid}", timeout=15).json()
        assert after["rating_count"] == before.get("rating_count", 0) + 1

    def test_list_reviews(self):
        listings = requests.get(f"{API}/listings", timeout=15).json()
        lid = listings[0]["id"]
        r = requests.get(f"{API}/listings/{lid}/reviews", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# ---------- Bookings ----------
created_booking_id = {"id": None}


class TestBookings:
    def test_create_booking(self, guest_session):
        listings = requests.get(f"{API}/listings", timeout=15).json()
        lid = listings[0]["id"]
        price = float(listings[0]["price_per_night"])
        check_in = (datetime.utcnow() + timedelta(days=10)).date().isoformat()
        check_out = (datetime.utcnow() + timedelta(days=13)).date().isoformat()
        r = guest_session.post(f"{API}/bookings",
                               json={"listing_id": lid, "check_in": check_in,
                                     "check_out": check_out, "guests": 2},
                               timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["nights"] == 3
        assert abs(d["subtotal"] - price * 3) < 0.01
        assert abs(d["service_fee"] - round(d["subtotal"] * 0.12, 2)) < 0.01
        assert abs(d["total"] - (d["subtotal"] + d["service_fee"])) < 0.01
        created_booking_id["id"] = d["id"]

    def test_invalid_dates(self, guest_session):
        listings = requests.get(f"{API}/listings", timeout=15).json()
        lid = listings[0]["id"]
        check_in = (datetime.utcnow() + timedelta(days=5)).date().isoformat()
        # check_out <= check_in
        r = guest_session.post(f"{API}/bookings",
                               json={"listing_id": lid, "check_in": check_in,
                                     "check_out": check_in, "guests": 1},
                               timeout=15)
        assert r.status_code == 400

    def test_bookings_me_contains_new(self, guest_session):
        r = guest_session.get(f"{API}/bookings/me", timeout=15)
        assert r.status_code == 200
        ids = [b["id"] for b in r.json()]
        assert created_booking_id["id"] in ids

    def test_get_booking_by_id(self, guest_session):
        if not created_booking_id["id"]:
            pytest.skip("no booking")
        r = guest_session.get(f"{API}/bookings/{created_booking_id['id']}", timeout=15)
        assert r.status_code == 200
        assert r.json()["id"] == created_booking_id["id"]


# ---------- Stripe checkout ----------
class TestStripe:
    def test_create_checkout_session(self, guest_session):
        if not created_booking_id["id"]:
            pytest.skip("no booking")
        r = guest_session.post(f"{API}/checkout/session",
                               json={"booking_id": created_booking_id["id"],
                                     "origin_url": BASE_URL},
                               timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "url" in d and "session_id" in d
        assert "stripe.com" in d["url"] or d["url"].startswith("http")
        TestStripe.session_id = d["session_id"]

    def test_checkout_status(self, guest_session):
        sid = getattr(TestStripe, "session_id", None)
        if not sid:
            pytest.skip("no session")
        r = guest_session.get(f"{API}/checkout/status/{sid}", timeout=20)
        assert r.status_code == 200
        d = r.json()
        for key in ("session_id", "status", "payment_status"):
            assert key in d


# ---------- Upload ----------
class TestUpload:
    def test_host_upload_image(self, host_session):
        # tiny PNG (1x1)
        png_bytes = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
                     b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\xff"
                     b"\xff?\x00\x05\xfe\x02\xfe\xa3>\xb1\xc7\x00\x00\x00\x00IEND\xaeB`\x82")
        files = {"file": ("test.png", io.BytesIO(png_bytes), "image/png")}
        # need to remove json content-type for multipart
        s = requests.Session()
        s.cookies.update(host_session.cookies)
        r = s.post(f"{API}/upload", files=files, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "url" in d or "path" in d
