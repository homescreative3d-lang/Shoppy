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
- Order list and fulfilment status updates.
- Customer list derived from placed orders.
- Store settings and demo-data reset.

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

Checkout records a demo order only. It does not collect payment, reserve stock, send email, create shipping labels or contact a fulfilment provider. Photo uploads are previewed locally and are not uploaded to a server.

## Production architecture planned

- Frontend: React, TypeScript and Vite.
- API: ASP.NET Core 10 with role-based customer/admin authorization.
- Database: PostgreSQL.
- Media: private object storage with signed upload URLs.
- Payments: provider-hosted or tokenized checkout with server-side webhook verification.
- Notifications and shipping: provider integrations configured through server-side secrets.

Before public launch, replace localStorage data services with the API, add server-side validation and authorization, configure payment and shipping providers, add automated tests, and complete privacy/security review.
