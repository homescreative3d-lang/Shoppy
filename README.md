# Shoppy

A responsive personalised-gifting commerce platform for customers and store administrators.

## Product scope

- Customer storefront: discovery, categories, product details, cart and checkout.
- Personalisation studio: photo uploads, text, layouts and product preview.
- Customer account: addresses, orders and order tracking.
- Admin workspace: catalogue, orders, customers, customisation jobs and reporting.

## Architecture

- Frontend: React + TypeScript + Vite.
- Styling: responsive CSS design tokens and component styles.
- Backend (planned): ASP.NET Core Web API.
- Data (planned): PostgreSQL.
- Authentication (planned): JWT with role-based authorization.
- Media (planned): object storage with signed upload URLs.
- Deployment: static frontend hosting + API hosting; local-first development.

## Getting started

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

## Repository structure

```
src/
  components/       Shared UI components
  data/             Temporary demo catalogue
  features/
    storefront/     Customer shopping experience
    admin/          Admin workspace
  styles/           Global design system
  App.tsx
  main.tsx
```

## Delivery principles

- Mobile-first, responsive layouts from 320px upward.
- Accessible controls, keyboard support and semantic HTML.
- No real payment, authentication or order persistence until the backend is implemented.
- Demo catalogue is clearly separated from production data.
- Keep customer and admin routes behind role-based authorization when API authentication is added.

## Roadmap

1. Responsive storefront and admin shell.
2. Product catalogue, search, cart and checkout flow.
3. Personalisation studio and media upload.
4. ASP.NET Core API, PostgreSQL and authentication.
5. Order operations, payments, testing and deployment.
