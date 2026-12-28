# Shoppy

Shoppy is a responsive personalised-gifting storefront with a companion store-operations workspace.

## V1 features

### Customer storefront
- Responsive gifting homepage, curated collection and category browsing.
- Product search, product detail view and wishlist.
- Shopping bag with quantity updates and item removal.
- Product personalisation message and optional local photo preview.
- Demo checkout that records an order locally in the browser.

### Admin workspace
- Overview metrics and recent order snapshot.
- Product create, edit and delete.
- Design Studio for uploading transparent PNG frame artwork, defining a photo window, setting print dimensions, saving drafts and publishing templates.
- Order list and fulfilment status updates, including customer-approved design preview and source-photo thumbnail.
- Customer list derived from placed orders.
- Store settings and demo-data reset.

### Personalisation Studio
- Customers can choose a published template linked to a product, upload a photo, adjust zoom and position, add a short message and preview the composition.
- The editor exports a 300-DPI PNG based on the configured physical print dimensions and adds a compressed preview plus photo reference to the demo cart/order.
- Frame artwork: transparent PNG, up to 3 MB in this local prototype. Customer image: common browser-supported image formats, up to 3 MB. A template defines one rectangular photo window in percentage coordinates.

## Run locally

Requirements: Node.js 20.19+ or 22.12+ and npm.

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

## V1 data and security limitations

This first version is a **local-first functional prototype**. Products, cart, wishlist and orders persist in the current browser using localStorage. They are not shared between devices or users. The admin workspace is a demo interface and is not protected by server-side authentication. Do not enter real customer information or use this prototype for live orders.

Checkout records a demo order only. It does not collect payment, reserve stock, send email, create shipping labels or contact a fulfilment provider. Photo uploads and design templates are handled locally in the browser. The order stores compressed local preview data and a thumbnail of the uploaded photo; the full-resolution print PNG is downloaded by the customer and is not uploaded to a server.

## Python API

The first FastAPI backend foundation is in `api/`: PostgreSQL models and an Alembic initial migration, JWT customer/admin authentication, catalogue management, published design templates, presigned private-media uploads, server-priced order creation and admin order status management. See [`api/README.md`](api/README.md) for local setup and environment variables. The existing React screens still need their localStorage data flows migrated to these API endpoints before the application is fully backend-connected.

## Production architecture

- Frontend: React, TypeScript and Vite.
- API: Python 3.12+ and FastAPI with role-based customer/admin authorization (initial API implementation lives in `api/`).
- Database: PostgreSQL.
- Media: private object storage with signed upload URLs.
- Payments: provider-hosted or tokenized checkout with server-side webhook verification.
- Notifications and shipping: provider integrations configured through server-side secrets.

Before public launch, replace localStorage data services with the API, add server-side validation and authorization, configure payment and shipping providers, add automated tests, and complete privacy/security review.
