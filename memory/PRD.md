# NESTRO — Product Requirements Document

**Tagline:** _Your Nest Anywhere_ · Network of Exceptional Stays & Travel Rental Options

## Original Problem Statement
Build an Airbnb-similar application called NESTRO, a marketplace for booking exceptional homes worldwide — full marketplace with host onboarding, guest booking, reviews, JWT auth, Stripe test checkout, image uploads, and a deep-blue editorial visual identity inspired by the Nestro logo.

## Architecture

- **Frontend:** React 19 + React Router 7 + Tailwind + Shadcn primitives (`rounded-none` editorial style), Playfair Display + Outfit typography.
- **Backend:** FastAPI (routes prefixed `/api`) + Motor (async MongoDB driver).
- **Data:** MongoDB (`nestro_db`) — collections: `users`, `listings`, `bookings`, `reviews`, `payment_transactions`, `files`, `login_attempts`, `password_reset_tokens`.
- **Auth:** Custom JWT (bcrypt hashing, httpOnly `access_token` + `refresh_token` cookies, 24h + 7d TTL, brute-force lockout).
- **Payments:** Stripe Checkout via `emergentintegrations.payments.stripe.checkout` (test key `sk_test_emergent`).
- **File storage:** Emergent object storage (paths prefixed `nestro/uploads/{user_id}/...`).

## User Personas
1. **Traveler / Guest** — browses stays, filters by type & price, books & pays via Stripe, reviews after stay.
2. **Host** — lists properties (photos, amenities, price), views bookings & earnings on dashboard.
3. **Admin** — seeded via env; can host + moderate.

## Core Requirements
- Discoverable listings (search by city, type, price, guests).
- Detail page with gallery, amenities, host, reviews, dated booking widget.
- Booking checkout → Stripe → confirmation page with polling.
- Host onboarding form (title, description, city, country, type, price, capacity, amenities, images).
- Guest reviews with aggregate rating on listing.
- Auth required for booking, reviewing, hosting.

## What's Been Implemented (2026-06-30)

### Backend (`/app/backend/server.py`)
- `POST/GET /api/auth/{register,login,logout,me,refresh,forgot-password,reset-password}` — httpOnly cookie JWT.
- `GET /api/listings` (filters: location, property_type, min_price, max_price, guests).
- `GET/PUT/DELETE /api/listings/{id}` — owner-only mutations.
- `POST /api/listings` — auto-promotes user to `host` role.
- `GET /api/host/listings` and `GET /api/host/bookings`.
- `GET/POST /api/listings/{id}/reviews` — updates listing `rating_avg` / `rating_count` aggregate.
- `POST /api/bookings` (12% service fee, night-count calc), `GET /api/bookings/me`, `GET /api/bookings/{id}`.
- `POST /api/checkout/session` (server-side amount, dynamic success/cancel URLs, writes `payment_transactions`).
- `GET /api/checkout/status/{session_id}` — idempotent update of booking → `confirmed`/`paid`.
- `POST /api/webhook/stripe`.
- `POST /api/upload` (image validation, 8MB cap) + `GET /api/files/{path}` proxy.
- Startup: MongoDB indexes (unique email, TTL on reset tokens), seeded 3 users + 8 curated listings.

### Frontend (`/app/frontend/src/`)
- **Editorial dark-blue design system**: Playfair Display headings, Outfit body, JetBrains Mono for meta, `rounded-none` flat cards, asymmetric layouts, bento gallery.
- Pages: Home (hero + search + featured grid + CTA), Explore, Listing Detail (bento gallery, amenities, booking widget, reviews), Login, Register, Trips, Host Dashboard, Host New Listing, Booking Confirm (polls Stripe), Booking Cancel.
- Shared: `Layout` (sticky navbar + footer), `ProtectedRoute`, `AuthContext`, axios client with `withCredentials`.
- Every interactive element has a unique `data-testid`.

### Testing
- 23/23 backend pytest tests passed.
- All frontend flows verified via Playwright: browse, filter, sign-in, book → Stripe redirect, trips display, host publish new listing.

## Seed Credentials
- `admin@nestro.com` / `Admin@Nestro123` (admin+host)
- `host@nestro.com` / `Host@Nestro123` (host)
- `guest@nestro.com` / `Guest@Nestro123` (guest)

## Prioritized Backlog (P0 done; P1/P2 for next iterations)
- **P1:** Wishlist/favorites; per-listing calendar with blocked dates; guest ↔ host messaging; email notifications (Resend); map view of results.
- **P1:** Superhost badge, verified reviews (only after paid stay), cancellation policy per listing.
- **P2:** Multi-currency; i18n; admin moderation panel; ML-based recommendations; PWA / installable.
- **P2:** Stripe Connect (payouts to hosts), tax / VAT collection.

## Env Variables Required
Backend (`/app/backend/.env`):
- `MONGO_URL`, `DB_NAME`
- `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
- `STRIPE_API_KEY` (test: `sk_test_emergent`)
- `EMERGENT_LLM_KEY` (for object storage uploads)
- `CORS_ORIGINS`

Frontend (`/app/frontend/.env`):
- `REACT_APP_BACKEND_URL`
