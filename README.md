# NESTRO — Your Nest Anywhere

An Airbnb-style vacation rental marketplace: host onboarding, curated listings, dated booking, Stripe test checkout, guest reviews. Bold editorial deep-blue design.

## Tech Stack
- **Frontend:** React 19, React Router 7, Tailwind CSS, Shadcn UI, Playfair Display + Outfit fonts
- **Backend:** FastAPI, Motor (async MongoDB), PyJWT, bcrypt
- **Database:** MongoDB
- **Payments:** Stripe Checkout (test mode)
- **Storage:** Emergent object storage for host image uploads

## Local Development

### 1. Backend
```bash
cd backend
pip install -r requirements.txt
# create .env — see below
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```

### 2. Frontend
```bash
cd frontend
yarn install
# create .env — see below
yarn start
```

### 3. Environment Variables

`backend/.env`
```
MONGO_URL="mongodb://localhost:27017"
DB_NAME="nestro_db"
CORS_ORIGINS="http://localhost:3000"
JWT_SECRET="<generate a 64-char hex>"
ADMIN_EMAIL="admin@nestro.com"
ADMIN_PASSWORD="Admin@Nestro123"
STRIPE_API_KEY="<your Stripe test key>"
EMERGENT_LLM_KEY="<your Emergent LLM key — only for object storage>"
APP_NAME="nestro"
```

`frontend/.env`
```
REACT_APP_BACKEND_URL="http://localhost:8001"
```

## Seed Accounts (created automatically on first startup)
| Role  | Email               | Password         |
|-------|---------------------|------------------|
| Admin | admin@nestro.com    | Admin@Nestro123  |
| Host  | host@nestro.com     | Host@Nestro123   |
| Guest | guest@nestro.com    | Guest@Nestro123  |

Eight curated listings are also seeded on first run.

## Key Endpoints (all under `/api`)
- `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
- `GET /listings` (with filters), `GET /listings/{id}`, `POST /listings`
- `POST /listings/{id}/reviews`, `GET /listings/{id}/reviews`
- `POST /bookings`, `GET /bookings/me`, `GET /bookings/{id}`
- `POST /checkout/session`, `GET /checkout/status/{session_id}`, `POST /webhook/stripe`
- `POST /upload`, `GET /files/{path}`

Full endpoint list in `memory/PRD.md`.

## Deployment
The frontend is a standard CRA build (`yarn build` → static assets to any host / Vercel / Netlify).
The backend is a single-file FastAPI app — deploy on Railway, Render, Fly.io, or any Docker host. Point it at any MongoDB provider (Atlas works out of the box).

Ensure `REACT_APP_BACKEND_URL` on the frontend matches the deployed backend URL, and set the backend `CORS_ORIGINS` to the deployed frontend origin.

## Notes
- All API routes are prefixed with `/api`.
- Auth uses httpOnly cookies (`samesite=lax`); set `secure=true` in `server.py` cookie helpers when deploying over HTTPS.
- The Stripe integration uses the `emergentintegrations` library — replace with the standard `stripe` Python SDK if deploying outside Emergent.
- Object storage uses Emergent's storage API — swap for S3 / R2 / GCS by adjusting `put_object` / `get_object` in `server.py`.
