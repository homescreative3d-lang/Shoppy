# Shoppy

Shoppy is a responsive personalised-gifting storefront and store-operations workspace.

## Current V1 features

- React + TypeScript responsive storefront, product search, categories, product details, wishlist and cart.
- Customer account registration and sign-in using FastAPI JWT authentication; order placement requires a signed-in customer.
- Server-backed product catalogue and admin product create/edit/archive.
- Admin workspace with overview, customer and order views.
- Design Studio: admin uploads transparent PNG frame artwork, defines one photo-window rectangle, sets print dimensions and publishes a template.
- Customers can upload a photo, adjust crop/zoom, add a message, preview a composition and export a 300-DPI PNG.
- Customer source photo, print artwork and preview can be uploaded to private S3-compatible storage; order records store object keys.
- Orders are created against server-side product prices and stock, and admins can update fulfilment status.
- PostgreSQL persistence through SQLAlchemy and Alembic migrations.

## Frontend local setup

Requirements: Node.js 20.19+ or 22.12+ and npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Set `VITE_API_URL` to the API base URL. For local development use `http://localhost:8000`.

## Python API local setup

Requires Python 3.12+ and PostgreSQL 15+.

```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set DATABASE_URL and a random JWT_SECRET of at least 32 bytes.
alembic upgrade head
uvicorn app.main:app --reload
```

API docs: `http://localhost:8000/docs`; health: `http://localhost:8000/healthz`.

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as server environment secrets before first startup. The API bootstraps this account as an administrator. Customer registration cannot assign the admin role.

## API overview

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/products`; admin product CRUD under `/api/v1/admin/products`
- Public published templates at `GET /api/v1/design-templates`; admin template CRUD under `/api/v1/admin/design-templates`
- Authenticated presigned media upload/download URLs under `/api/v1/media`
- `POST /api/v1/orders`; admin list and status update under `/api/v1/admin/orders`

## Deployment

`render.yaml` defines a Render Python web service and PostgreSQL database in Singapore. Review the Render Blueprint plan before applying it. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` on the API service in Render's Environment page. Set the frontend's `VITE_API_URL` to the deployed API origin and redeploy the frontend.

Configure an S3-compatible private bucket (Cloudflare R2 or AWS S3) and set `S3_ENDPOINT_URL`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and optional `S3_PUBLIC_BASE_URL` on the API service. The media upload and template artwork flows return 503 until storage is configured. Use least-privilege bucket credentials and lifecycle/retention rules.

## Remaining production work

- Payment-provider integration and server-side verified webhooks.
- Shipping/fulfilment and email/SMS notifications.
- Rate limiting, email verification, password reset, audit logs and image-content validation.
- Customer order-history UI and full order detail/artwork download view.
- Automated API integration and browser end-to-end test coverage.
- Configure a durable database plan and backups before accepting live orders. The current Render free PostgreSQL instance is temporary and expires 27 January 2027.
