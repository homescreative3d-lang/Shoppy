# Shoppy

Shoppy is a responsive personalised-gifting storefront and store-operations workspace.

## Features

- **Storefront:** paper-cut hero carousel, live name preview, search, categories, sorting, saved gifts, bag and checkout. Works on phone, tablet and desktop.
- **Product pages:** swipe and zoom gallery, a turning view from real angle photos, a 3D view built from one picture (`src/product/model.ts`), highlights, facts, tags, PIN code check with arrival dates, shareable address (`#/gift/<id>`), similar gifts and reviews. Only accounts with a delivered order can review.
- **Photo improver:** runs in the admin's browser (`src/product/enhance.ts`). Balances light and colour, sharpens, and replaces plain backgrounds. Busy backgrounds are kept.
- **Design Studio:** one to nine photo windows (square, rounded, oval, heart), drag, pinch-zoom and turn, looks, movable text in English and Hindi, stickers, undo and redo. The preview and the print file use the same drawing code (`src/studio/render.ts`).
- **Orders:** Indian mobile, PIN code and state validation in the browser and the API, order history with progress and tracking number.
- **Admin (`/#/admin`):** to-do list, order value chart, drag-and-drop order board, in-place price and stock editing, a product editor with a ready-to-sell checklist, review replies, visual frame editor, customers, access control.
- **Payments:** Razorpay with server-side signature checks and a webhook. Off until its keys are set.
- **Motion:** a day-to-night gift box and jharokha doorway, a silk cover, petal lettering and ink-soaked photo looks (`src/effects`), card-to-page growth, falling frames and photos in the studio, gift wrapping, a bow-tied lid and a travelling parcel. `src/lib/motion.ts` sets `<html data-motion="rich|lite">`. Lite is used for reduced motion, data saver, weak devices and slow frame rates.

Business details and policies live in `src/lib/store.ts`. Blank entries show as "not published yet".

### Sample products and frames

```bash
cd api
python -m app.seed_demo --site-url https://shoppy-storefront.onrender.com
python -m app.seed_demo --remove
```

The sample pictures in `public/demo` and `public/real` are computer-made renders of invented products, not photos of your stock. The cat and coffee pictures shown inside them are CC0 photos by Stéfan van der Walt and Rachel Michetti, from scikit-image.

Samples are labelled in the shop and the API refuses orders for them. Untick "Sample product" in Admin to sell one. The sample pictures are served by the storefront, so deploy it first.

### Optional API settings

| Variable | Purpose |
| --- | --- |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Both are needed to switch on online payment |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies `POST /api/v1/payments/razorpay/webhook`; subscribe it to `payment.captured` |
| `SERVICEABLE_PIN_PREFIXES` | Comma-separated PIN prefixes you deliver to, such as `46,11`. Blank means all of India |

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

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as server environment secrets before first startup. The initial administrator password must be at least 12 characters and is re-hashed at service startup. Customer registration cannot assign the admin role. Administrators can list accounts and promote/demote users through `GET /api/v1/admin/users` and `PATCH /api/v1/admin/users/{user_id}/role`, or from Admin → Settings. At least one active administrator must remain, and an administrator cannot demote their own account.

## API overview

- `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- `GET /api/v1/products`; admin product CRUD under `/api/v1/admin/products`
- Public published templates at `GET /api/v1/design-templates`; admin template CRUD under `/api/v1/admin/design-templates`
- Authenticated presigned media upload/download URLs under `/api/v1/media`
- `GET /api/v1/products/{id}/reviews`, `GET`/`PUT /api/v1/products/{id}/my-review`, `GET /api/v1/admin/reviews`, `PATCH /api/v1/admin/reviews/{id}`
- `POST /api/v1/admin/product-images` and public `GET /api/v1/product-images/{name}` (only the bucket's `products/` folder)
- `GET /api/v1/store/config`, `GET /api/v1/store/pincode/{pincode}`
- `POST /api/v1/orders/{id}/payment` and `/payment/verify`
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

The media upload flow uses the same Neon Object Storage project as Tended, with a separate private bucket named `shoppy-uploads`. `S3_BUCKET=shoppy-uploads` is already configured. Copy the four existing Tended service values (`AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) into the Shoppy API service environment; the API accepts these variable names and uses path-style S3 requests. After those credentials are present and an administrator can sign in, use Admin → Settings → Set up or check storage. That endpoint creates the private bucket if missing and configures storefront CORS. Until the credentials are present, uploads return HTTP 503.


## Remaining production work

- Razorpay account, keys and a live test payment. Refunds are made in the Razorpay dashboard.
- Courier API booking (courier and tracking number are entered by hand) and email/SMS notifications.
- Rate limiting, email verification, password reset, audit logs and image-content validation.
- Automated API integration and browser end-to-end test coverage.
- Configure a durable database plan and backups before accepting live orders. The current Render free PostgreSQL instance is temporary and expires 27 January 2027.
