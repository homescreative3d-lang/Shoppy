# Shoppy Python API

FastAPI service for Shoppy's catalogue, accounts, design templates, private media uploads and order management.

## Local setup

Requires Python 3.12+ and PostgreSQL 15+.

```bash
cd api
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set DATABASE_URL and a long random JWT_SECRET in .env
alembic upgrade head
uvicorn app.main:app --reload
```

Swagger UI: http://localhost:8000/docs

## First administrator

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before starting the service. On startup, the service creates that admin if it does not exist. Keep the password in the hosting provider's secret environment settings; never commit it. Customer registrations always receive the customer role.

## API overview

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/products`; admin product create/update/archive under `/api/v1/admin/products`
- Public published templates at `GET /api/v1/design-templates`; admin CRUD under `/api/v1/admin/design-templates`
- `POST /api/v1/media/upload-url` returns a short-lived S3-compatible presigned PUT URL. Upload the image directly to object storage using the returned Content-Type header.
- `POST /api/v1/orders`; authenticated customer order history at `GET /api/v1/orders`; admin list/status at `/api/v1/admin/orders`

## Media storage

Configure an S3-compatible private bucket (for example Cloudflare R2 or AWS S3). Customer photos and print-ready artwork are stored as private objects. Store object keys in order records, not public URLs. Configure lifecycle and retention policies before production use. Presigned upload URLs expire after 10 minutes.

## Security and production checklist

- Use HTTPS and a unique high-entropy JWT secret.
- Configure exact CORS origins.
- Configure a private bucket and restrict credentials to the required bucket.
- Configure backups and monitoring for PostgreSQL.
- Add payment-provider integration and verify webhooks server-side before accepting paid orders.
- Add rate limiting, email verification, password reset, audit logging, malware/image-content validation and a documented privacy/retention policy before public launch.
- Order creation validates product prices and available stock on the server; it does not charge a payment method.
