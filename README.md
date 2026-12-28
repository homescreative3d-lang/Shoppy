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
- Orders are created against server-side product prices and stock, require a signed-in customer, validate delivery/contact/artwork ownership, reject duplicate product lines and enforce valid fulfilment status transitions. Product, design, order and role changes require confirmation in the UI.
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

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as server environment secrets before first startup. The initial administrator password must be at least 12 characters and is re-hashed at service startup. Customer registration cannot assign the admin role. Administrators can list accounts and promote/demote users through `GET /api/v1/admin/users` and `PATCH /api/v1/admin/users/{user_id}/role`, or from Admin → Store settings. At least one active administrator must remain, and an administrator cannot demote their own account.

## API overview

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/products`; admin product CRUD under `/api/v1/admin/products`
- Public published templates at `GET /api/v1/design-templates`; admin template CRUD under `/api/v1/admin/design-templates`
- Authenticated presigned media upload/download URLs under `/api/v1/media`
- `POST /api/v1/orders`; admin list and status update under `/api/v1/admin/orders`

## Live preview

- Storefront: https://shoppy-storefront.onrender.com
- FastAPI API: https://shoppy-api-8z15.onrender.com
- API health: https://shoppy-api-8z15.onrender.com/healthz
- Interactive API docs: https://shoppy-api-8z15.onrender.com/docs

The Render services and PostgreSQL instance have been provisioned. The API health check returned HTTP 200 and the frontend production build is live.

## Deployment and first-time setup

`render.yaml` defines the Render Python API, PostgreSQL database and static storefront. The static storefront is configured with `VITE_API_URL=https://shoppy-api-8z15.onrender.com`.

Before using admin features, open the [API service environment settings](https://dashboard.render.com/web/srv-dcp6sdkipgvc739q1mkg/env) and add:
- `ADMIN_EMAIL`: `measadmin@sops.com` (already staged in the Render service).
- `ADMIN_PASSWORD`: a unique password of at least 12 characters (not yet set; keep it in Render secrets and do not commit it).

Save the password and allow Render to restart the API. On startup, the service creates or refreshes this administrator account. Do not use short or reused passwords.

The media upload flow uses the same Neon Object Storage project as Tended, with a separate private bucket named `shoppy-uploads`. `S3_BUCKET=shoppy-uploads` is already configured. Copy the four existing Tended service values (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) into the Shoppy API service environment; the API accepts these variable names and uses path-style S3 requests. After those credentials are present and an administrator can sign in, use Admin → Store settings → Create / verify private bucket. That endpoint creates the private bucket if missing and configures storefront CORS. Until the credentials are present, uploads return HTTP 503.


## Remaining production work

- Payment-provider integration and server-side verified webhooks.
- Shipping/fulfilment and email/SMS notifications.
- Rate limiting, email verification, password reset, audit logs and image-content validation.
- Customer order-history UI and full order detail/artwork download view.
- Automated API integration and browser end-to-end test coverage.
- Configure a durable database plan and backups before accepting live orders. The current Render free PostgreSQL instance is temporary and expires 27 January 2027.
