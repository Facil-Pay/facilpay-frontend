# facilpay-frontend

[![CI](https://github.com/Facil-Pay/facilpay-frontend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Facil-Pay/facilpay-frontend/actions/workflows/ci.yml)
[![E2E](https://github.com/Facil-Pay/facilpay-frontend/actions/workflows/e2e.yml/badge.svg?branch=main)](https://github.com/Facil-Pay/facilpay-frontend/actions/workflows/e2e.yml)
[![License](https://img.shields.io/github/license/Facil-Pay/facilpay-frontend)](https://github.com/Facil-Pay/facilpay-frontend)

Merchant dashboard for FacilPay. Manage payments, view analytics, configure webhooks, and handle refunds through an intuitive web interface.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Screenshots](#screenshots)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Environment Variables](#environment-variables)
- [Mock Mode](#mock-mode)
- [Localisation](#localisation)
- [Two-factor authentication](#two-factor-authentication)
- [Development Workflow](#development-workflow)
- [Project Structure](#project-structure)
- [API Client Layer](#api-client-layer)
- [Stellar Integration](#stellar-integration)
- [Running the App](#running-the-app)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [Troubleshooting](docs/troubleshooting.md)
- [Contribution](#contribution)

---

## Project Overview

A **production-ready Next.js 16 application** built with TypeScript and modern tooling. It serves as the foundation for:

- Payment management and lifecycle tracking
- Analytics dashboards with on-chain metrics
- Webhook configuration and delivery monitoring
- Refund management and escrow handling

## Screenshots

| Overview | Payments | Checkout |
|---|---|---|
| [![Merchant overview](docs/screenshots/overview.svg)](docs/screenshots/overview.svg) | [![Payments list](docs/screenshots/payments.svg)](docs/screenshots/payments.svg) | [![Hosted checkout](docs/screenshots/checkout.svg)](docs/screenshots/checkout.svg) |
| `/overview` | `/payments` | `/pay/[linkId]` |

These are illustrative previews built from mock data. To replace them with real captures, run the app in mock mode (`npm run dev`) and capture each page at 1440 × 900. Save the captures in [`docs/screenshots/`](docs/screenshots/).

**Tech stack:**

## Design Tokens

Tailwind utilities use the brand and semantic tokens defined in `app/globals.css`.
The brand palette is primary blue `#55C2FF`, secondary blue `#A5D4FF`, and deep navy
`#000F24`. Use semantic utilities such as `bg-background`, `text-danger`, and
`border-border` instead of hard-coding colors. Use `font-heading` for Montserrat,
`font-sans` for Inter, and `font-mono` for wallet addresses, hashes, and API keys.
The same theme defines the type scale, spacing, radii, and elevation tokens; `.dark`
overrides the semantic surface colors.

---

## Prerequisites

- **Node.js** ≥ 18
- **npm** ≥ 9 (or pnpm / yarn)
- **Git**

---

## Installation

```bash
git clone https://github.com/Facil-Pay/facilpay-frontend.git
cd facilpay-frontend
npm install
cp .env.example .env.local   # then fill in the values
```

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in the values. All `NEXT_PUBLIC_*` variables are validated with Zod at startup — the app throws a clear error message if any required variable is missing or malformed.

```env
# ── API ──────────────────────────────────────────────────────────────────────
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000/api/v1

# ── Auth ─────────────────────────────────────────────────────────────────────
NEXT_PUBLIC_AUTH_LOGOUT_URL=http://localhost:3000/login

# ── Stellar ───────────────────────────────────────────────────────────────────
NEXT_PUBLIC_STELLAR_NETWORK=testnet          # mainnet | testnet | futurenet
NEXT_PUBLIC_STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
NEXT_PUBLIC_SOROBAN_RPC_URL=https://soroban-testnet.stellar.org

NEXT_PUBLIC_PAYMENT_CONTRACT_ID=             # leave blank to disable
NEXT_PUBLIC_ESCROW_CONTRACT_ID=
NEXT_PUBLIC_REFUND_CONTRACT_ID=

# ── App ───────────────────────────────────────────────────────────────────────
NEXT_PUBLIC_APP_URL=http://localhost:3000

# ── Mock mode (see below) ─────────────────────────────────────────────────────
NEXT_PUBLIC_USE_MOCKS=true
```

> ⚠️ Never commit `.env.local`. Only `.env.example` is tracked.

---

## Mock Mode

The app ships with a complete **Mock Service Worker (MSW)** setup so you can do frontend development without a running backend.

### Enabling mock mode

Set `NEXT_PUBLIC_USE_MOCKS=true` in `.env.local` (it is already `true` in the provided example).

When mock mode is active:

- The browser service worker at `/mockServiceWorker.js` intercepts every `fetch` call that targets `NEXT_PUBLIC_API_BASE_URL`.
- Realistic fixture data is returned for every supported endpoint (payments, dashboard, refunds, escrows, webhooks, API keys, merchant, team, payouts).
- A simulated 200 ms latency is applied so loading states are visible during development.
- Unrecognised requests (assets, Next.js internal routes) are passed through to the real network.

### Disabling mock mode

Set `NEXT_PUBLIC_USE_MOCKS=false` (or remove the variable). The MSW worker will not start and all requests go to the real API.

### Mock handlers

All handlers live in `lib/mocks/handlers.ts`. They support:

| Method | Behaviour |
|---|---|
| `GET /payments` | Returns paginated list; honours `page`, `pageSize`, `status`, `network`, `search` |
| `GET /payments/:id` | Returns one payment or 404 |
| `POST /payments` | Creates a stub payment (201) |
| `POST /payments/:id/cancel` | Cancels a payment |
| `POST /payments/:id/retry` | Sets status to `processing` |
| `POST /payments/:id/refund` | Creates a stub refund |
| `GET /dashboard` | Returns full KPI / chart data |
| `GET /refunds` | Paginated refund list |
| `GET /webhooks` | Paginated webhook list with full CRUD |
| `GET /merchant` | Returns merchant profile |
| `GET /merchant/team` | Returns team member list |
| `GET /payouts` | Paginated payout list |
| … | All list endpoints honour `page` / `pageSize` |

### Adding a handler

```ts
// lib/mocks/handlers.ts
import { http, HttpResponse } from "msw";

http.get(`${base}/your-endpoint`, async () => {
  await delay(200);
  return HttpResponse.json({ data: [] });
}),
```

### Accessing the MSW server (Node / tests)

```ts
import { server } from "@/lib/mocks/server";

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

## Refund flow integration

The refund screen currently uses sample payment records because this starter repository does not include a payment API or query cache. Replace the `initialPayments` data in `app/dev/soroban/SorobanDemo.tsx` with the merchant payment source and invalidate/refetch its payment and refund queries after confirmation.

The Soroban call expects the configured refund contract to expose `refund(payment_id: u64, amount: i128, destination: Address, reason: String)`. Amounts are sent in Stellar's 7-decimal base units. The transaction is simulated through `NEXT_PUBLIC_SOROBAN_RPC_URL` (or the connected wallet's RPC URL), signed through Freighter, and submitted to that network. Confirm this ABI and the payment ID mapping against the deployed contract before enabling production refunds.

---

## Localisation

Locales are declared in `i18n/routing.ts` (`en`, `es`, `pt`, `fr`), with one file per locale in `messages/`. `tests/i18n-messages.test.ts` fails if any locale is missing a key, has an extra key, or changes an ICU placeholder, so add every new key to all four files.

The merchant's language (`NEXT_LOCALE` cookie) and time zone (`FACILPAY_TZ` cookie) are set from **Settings → Preferences** or the top-bar switcher. `i18n/request.ts` reads both, so server and client components render identically.

Format amounts and dates through `useFormat()` from `lib/i18n/use-format.ts`, never `toFixed`/`toLocaleString`:

```tsx
const f = useFormat();
f.amount(1250, "USDC");      // "1,250.00 USDC" (en) · "1 250,00 USDC" (fr)
f.amount("0.1234567", "XLM"); // XLM keeps up to 7 decimals
f.dateTime(payment.createdAt); // in the merchant's time zone
f.relative(session.lastActiveAt); // "3 minutes ago"
```

Use `toDecimalString()` from `lib/i18n/format.ts` for values that must stay machine-readable (input values, SEP-7 URIs, Horizon payloads).

## Two-factor authentication

The dashboard expects these endpoints (mocked in `lib/mocks/handlers.ts`):

| Endpoint | Purpose |
| --- | --- |
| `GET /merchant/2fa` | `{ enabled, enrolledAt, recoveryCodesRemaining }` |
| `POST /merchant/2fa/enroll` | Pending TOTP `{ secret, otpauthUrl }` |
| `POST /merchant/2fa/enroll/confirm` | `{ code }` → `{ recoveryCodes }` (shown once) |
| `POST /merchant/2fa/disable` | `{ password, code }` |
| `POST /merchant/2fa/verify` | `{ action, code }` → short-lived step-up `{ token, expiresAt }` |
| `POST /auth/login` | `{ status: "authenticated", token }` or `{ status: "two_factor_required", challengeId }` |
| `POST /auth/login/2fa` | `{ challengeId, code }` → `{ token }` |

Codes may be a 6-digit TOTP code or a `XXXX-XXXX` recovery code. Reject a wrong code with **422** `invalid_two_factor_code`. Don't use 401, because the API client treats 401 as an expired session and logs the user out.

Sensitive actions (`create_payout`, `reveal_api_key`, `change_settlement_address`) go through `useStepUp()` in `components/security/use-step-up.tsx`, which prompts for a code and sends the resulting token in the `X-FacilPay-2FA-Token` header. When 2FA is enabled, the API must reject those requests without a valid token.

---

## Development Workflow

```bash
npm run dev     # start dev server at http://localhost:3000
npm run build   # production build
npm run lint    # ESLint
npm start       # start production server (after build)
```

---

## Project Structure

```
facilpay-frontend/
│
├── app/                          # Next.js App Router
│   ├── layout.tsx                # Root layout (fonts, i18n, Providers)
│   ├── providers.tsx             # QueryClientProvider + MSW init + Devtools
│   ├── page.tsx                  # Redirects to /overview or /login
│   ├── (auth)/                   # login/, onboarding/
│   ├── (dashboard)/              # Authenticated dashboard (shared AppShell layout)
│   │   ├── overview/             # Merchant overview
│   │   ├── payments/             # Payments list + [id]/ detail
│   │   ├── refunds/  escrow/  subscriptions/  customers/
│   │   ├── analytics/  reconciliation/  trustlines/  notifications/
│   │   ├── webhooks/             # Endpoints + [endpointId]/ deliveries
│   │   ├── developers/           # API keys, events, request logs
│   │   └── settings/             # profile, branding, preferences, tax, security, team, …
│   ├── balances/  payouts/       # Stellar balances & payouts
│   ├── pay/[linkId]/             # Hosted payment-link checkout
│   ├── checkout/                 # Hosted SEP-7 checkout
│   ├── api/export/route.ts       # Server-side CSV export
│   ├── dev/                      # Component gallery & Soroban demo
│   └── lib/                      # App-layer mock API (used before backend)
│
├── components/                   # React components, grouped by feature
│   ├── ui/                       # Badge, Button, Card, Dialog, Toast, …
│   ├── layout/                   # AppShell, Sidebar, TopBar, TestModeBanner
│   ├── payments/  refunds/  payouts/  balances/  webhooks/  …
│   └── wallet/                   # Wallet provider & connect button
│
├── lib/                          # Framework-agnostic infrastructure
│   ├── env.ts                    # Zod env validation (fail-fast)
│   ├── api/                      # client.ts, keys.ts, hooks/
│   ├── types/  types.ts          # Domain types: Payment, Refund, Escrow, …
│   ├── stellar/                  # Horizon, Soroban, SEP-7, federation, prices
│   ├── i18n/                     # Locale-aware formatting (useFormat)
│   ├── mocks/                    # MSW fixtures, handlers, browser/server entry-points
│   └── csvExport.ts  pdfReceipt.ts  tax.ts  network-mode.ts  …
│
├── i18n/                         # next-intl routing & request config
├── messages/                     # en / es / fr / pt translations
├── types/                        # Shared UI types (onboarding, payments, webhooks)
├── tests/                        # Vitest unit & component tests
├── e2e/                          # Playwright end-to-end tests
├── docs/                         # Deployment guide, screenshots
├── public/
│   └── mockServiceWorker.js      # MSW service worker (auto-generated)
├── .github/                      # CI workflows, issue & PR templates
├── middleware.ts                 # next-intl locale middleware
├── next.config.ts                # Security headers, redirects, i18n plugin
└── .env.example                  # Template — copy to .env.local
```

---

## API Client Layer

```ts
import { apiClient, ApiError } from "@/lib/api/client";

// GET with typed response
const payment = await apiClient.get<Payment>("/payments/pay_123");

// POST with typed body + response
const created = await apiClient.post<Payment, CreatePaymentRequest>(
  "/payments",
  { body: { amount: 100, currency: "USDC", … } }
);

// Error handling
try {
  await apiClient.get("/payments/unknown");
} catch (err) {
  if (err instanceof ApiError) {
    console.log(err.status, err.code, err.message); // 404, "payment_not_found", …
    if (err.isNotFound) { /* handle 404 */ }
  }
}
```

### React Query hooks

```ts
import { usePayments, usePayment, useCreatePayment } from "@/lib/api/hooks";

// In a client component:
const { data, isLoading, error } = usePayments({ status: "completed", page: 1 });
const { data: payment } = usePayment("pay_123");
const { mutate: createPayment } = useCreatePayment();
```

### Query key factories

```ts
import { paymentKeys, dashboardKeys } from "@/lib/api/keys";

queryClient.invalidateQueries({ queryKey: paymentKeys.all() });
queryClient.invalidateQueries({ queryKey: paymentKeys.detail("pay_123") });
```

---

## Stellar Integration

```ts
import { horizonServer, sorobanRpc, contracts } from "@/lib/stellar";

// Horizon — account info
const account = await horizonServer.loadAccount("G…");

// Soroban RPC — latest ledger
const ledger = await sorobanRpc.getLatestLedger();

// Contract helpers
if (contracts.payment.isConfigured) {
  const result = await contracts.payment.simulate("pay", args, signerKeypair);
}
```

Configure contract addresses via environment variables:

```env
NEXT_PUBLIC_PAYMENT_CONTRACT_ID=C...
NEXT_PUBLIC_ESCROW_CONTRACT_ID=C...
NEXT_PUBLIC_REFUND_CONTRACT_ID=C...
```

---

## Running the App

| Command | Description |
|---|---|
| `npm run dev` | Start dev server (hot reload) at http://localhost:3000 |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run format` | Format the codebase with Prettier |
| `npm test` | Run unit tests with Vitest |

### Pre-Commit Hooks

This project uses [Husky](https://typicode.github.io/husky/) and [lint-staged](https://github.com/lint-staged/lint-staged) to enforce code quality before commits are made:
- Automatically runs `eslint --fix` and `prettier --write` on staged TypeScript/TSX files.
- Commits containing unresolved lint errors are blocked automatically.
- Initialize hooks locally with `npm run prepare`.

---

## Deployment

See [docs/deployment.md](docs/deployment.md) for Vercel and Docker/self-hosted deployment, per-environment variables, security headers and the mainnet checklist.

---

## Documentation

Extended reference docs live in the `docs/` folder.

| Document | Contents |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Route groups, provider tree, data flow diagram, MSW mock mode |
| [docs/stellar.md](docs/stellar.md) | Stellar modules (`lib/stellar/`), SEP-7/10/24, federation, testnet/mainnet switching, getting a funded testnet account |
| [docs/components.md](docs/components.md) | Every `components/ui/` export — props, variants, accessibility notes |
| [docs/deployment.md](docs/deployment.md) | Vercel and Docker/self-hosted deployment, environment variables, security headers, mainnet checklist |
| [docs/security.md](docs/security.md) | CSP and security headers, step-up 2FA, browser storage rules, network mode and responsible disclosure |
| [docs/webhooks.md](docs/webhooks.md) | Merchant webhook setup, test events, Node.js/Python signature verification, retries, rotation, and idempotency |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Environment, wallet, Stellar network, build, lint and Playwright troubleshooting plus FAQ |

---

## Contribution

See [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, development checks, branch and commit conventions, and code placement guidance. Use the issue templates in `.github/ISSUE_TEMPLATE/` when reporting bugs or proposing features, and the pull request template when opening a change.

Community: https://t.me/+afM9uh7GGtVkYmZk

## Handsoff notes

<!-- handsoff-issue-204 -->
- #204: Add Unit Tests for Refund Approvals and Payout Schedules
