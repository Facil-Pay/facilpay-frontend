# Frontend Security Model

This document describes the browser-side security controls implemented in the FacilPay frontend. It is not a substitute for backend authorization, server-side validation, or a production threat model.

## Table of contents

- [Security header policy](#security-header-policy)
- [Adding an allowed CSP source](#adding-an-allowed-csp-source)
- [Step-up 2FA](#step-up-2fa)
- [Browser storage rules](#browser-storage-rules)
- [Testnet and mainnet mode](#testnet-and-mainnet-mode)
- [Responsible disclosure](#responsible-disclosure)

## Security header policy

[`next.config.ts`](../next.config.ts) adds security headers to every route, with a separate policy for embeddable checkout routes.

### Dashboard routes

The catch-all route policy applies to dashboard and public app routes:

| Header or directive | Policy |
| --- | --- |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | Camera, microphone, geolocation and browsing topics are disabled |
| `X-Frame-Options` | `DENY` |
| `frame-ancestors 'none'` | Prevents the dashboard from being embedded in an iframe |
| `default-src 'self'` | Resources default to the same origin |
| `base-uri 'self'` | Restricts `<base>` elements to the app origin |
| `form-action 'self'` | Restricts form submissions to the app origin |

The dashboard currently allows inline and evaluated scripts through `script-src 'self' 'unsafe-eval' 'unsafe-inline'`. Inline styles and Google Fonts are also allowed. These exceptions support Next.js development tooling, wallet SDKs and the current UI. They should be removed only after the application and wallet integrations support a nonce or equivalent CSP design.

### Checkout and payment-link routes

`/checkout/:path*` and `/pay/:path*` use the same HSTS, MIME, referrer and permissions protections. Their CSP and framing policy differ:

- `frame-ancestors *` permits approved merchant sites to embed the hosted checkout.
- `X-Frame-Options` is omitted for these routes.
- `form-action 'self'` and `base-uri 'self'` remain restricted.

Never embed `/overview`, `/settings/*` or other dashboard routes in a checkout iframe. Those routes send `frame-ancestors 'none'` and `X-Frame-Options: DENY`.

`middleware.ts` currently runs next-intl routing middleware and does not authenticate users or set these CSP headers. Route authentication and request authorization must remain in layouts, route guards and server/API code.

## Adding an allowed CSP source

A browser blocks a request before application code can handle it if the relevant CSP directive does not allow the source.

1. Identify the resource type and directive:
   - API, Horizon or RPC calls: `connect-src`
   - Fonts: `font-src`
   - Images: `img-src`
   - Styles: `style-src`
   - Scripts: `script-src`
2. Add the exact HTTPS origin or supported wildcard to both the dashboard and checkout `next.config.ts` header arrays when the source is used by both route families.
3. Prefer an origin such as `https://api.example.com`, not a complete endpoint path.
4. Use the narrowest origin possible. Avoid `https:` or wildcard additions unless a third-party protocol intentionally requires them.
5. Rebuild and redeploy. Security headers are build/server configuration, and CSP changes are not applied by changing a browser variable alone.
6. Verify the deployed response and browser console:

   ```bash
   curl -sI https://<deployment>/overview | grep -iE 'content-security|strict-transport|x-frame'
   curl -sI https://<deployment>/checkout/test | grep -iE 'content-security|x-frame'
   ```

For example, to allow a new API origin:

```ts
"connect-src 'self' https://api.example.com https://horizon.stellar.org",
```

Add it to both `dashboardSecurityHeaders` and `checkoutSecurityHeaders`. When adding a custom Horizon or Soroban provider, also add its origin to `connect-src` and keep the Horizon and RPC variables in `.env.local` or the deployment environment pointed at the same provider.

In front of Next.js, remove only conflicting proxy CSP headers or align them with the app policy. A proxy and Next.js should not add two separate `Content-Security-Policy` headers with incompatible rules.

## Step-up 2FA

Step-up verification provides a fresh proof of possession for a sensitive action in an already authenticated session. It is implemented by [`use-step-up.tsx`](../components/security/use-step-up.tsx) and [`useTwoFactor.ts`](../lib/api/hooks/useTwoFactor.ts).

The flow is:

1. The component calls `requestStepUp(action)`.
2. The hook loads merchant 2FA status.
3. If 2FA is disabled, the hook returns an empty grant and the action can proceed normally.
4. If 2FA is enabled, the component opens the challenge dialog and the user enters a 6-digit TOTP code or recovery code.
5. The client posts the code and action to `POST /merchant/2fa/verify`.
6. The API returns a short-lived step-up token.
7. The component adds `X-FacilPay-2FA-Token: <token>` to the sensitive API request.

When 2FA status cannot be loaded, the hook rejects instead of silently permitting the sensitive operation. The browser-side dialog is convenience and UX; the API must independently validate the action and step-up token. A UI-only check is not authorization.

Wrong codes must return `422 invalid_two_factor_code`, not `401`. The API client treats `401` as an expired login and performs logout.

### Requiring step-up for a new action

Require fresh verification for actions that transfer funds, reveal credentials, change settlement destinations, change authentication or authorization, or otherwise cannot be safely reversed.

Before implementing an action:

1. Add a named value to `SensitiveAction` in [`lib/types/settings.ts`](../lib/types/settings.ts).
2. Add user-facing title, description and submit-label copy to `ACTION_COPY` in `use-step-up.tsx`.
3. Call `requestStepUp(action)` immediately before the mutation or request.
4. Stop if the returned grant is `null` (cancelled or failed).
5. Spread `grant.headers` into the request.
6. Require server-side validation for the exact action and require a valid token when 2FA is enabled.
7. Set an appropriate short server lifetime for the token and invalidate it after use if the endpoint treats it as one-time.
8. Add tests for disabled 2FA, enabled 2FA, cancellation and server rejection.

Existing sensitive actions are payouts, API key reveal/creation flows, settlement-address changes and scheduled payouts.

Do not use step-up for every read or harmless preference. Use it where the action has financial, credential or account-control impact.

## Browser storage rules

[`lib/storage.ts`](../lib/storage.ts) provides guarded JSON accessors around `window.localStorage`. Values should be treated as untrusted, editable by the browser owner and readable by any script running in the app origin.

### localStorage: allowed

Use `localStorage` for non-secret UX and mock/demo state, including:

- Onboarding progress and getting-started checklist state
- Dashboard layout and collapsed sidebar preferences
- Notification preferences
- Saved merchant views and tax/risk configuration
- Webhook and API-key fixture data in mock mode
- Mock merchant/audit/subscription/team state
- Selected active merchant fixture ID
- Test/live network-mode preference under `facilpay.network_mode`

Local storage values must have safe defaults and should be revalidated on read. They must not be assumed to be server state or evidence of authorization.

### sessionStorage: allowed

The API client stores its mock stand-in access token under `fp_access_token` in `sessionStorage`. It is not durable like `localStorage`, but it is still readable by JavaScript and is not a secret-protected browser store.

The current in-repository API client uses session storage because this project is a frontend. Production authentication should prefer an HTTP-only, Secure, SameSite cookie managed by the backend. If an access token must exist in session storage during a browser-only integration, minimize its lifetime and ensure backend authorization is never inferred from it.

### Never store in localStorage or sessionStorage

Do not put these values in browser storage:

- Wallet seed phrases or private keys
- Wallet passwords or PINs
- Production API secrets, signing keys or webhook secrets
- Recovery secrets or TOTP seed values
- Raw 2FA step-up tokens unless a formally reviewed, short-lived design requires and safely protects them
- Authorization decisions, because a browser can modify any stored value
- Sensitive server records that can replace backend source-of-truth data

If a current UI stores an API key, payment credential or secret as a mock fixture, it is a development placeholder. Moving to production requires server-side secret storage and reveal APIs protected by step-up 2FA.

### Storage hygiene

- Clear stale authentication state through the API client's `logout()` path.
- Reset mock state only in explicit development/test flows.
- Do not log stored values or API key bodies.
- Validate JSON and types after loading, as `loadFromStorage` catches malformed data but does not enforce application schemas.
- Do not use browser storage for cross-tab authorization propagation unless the backend session is authoritative.

## Testnet and mainnet mode

The network preference is stored in `localStorage` under `facilpay.network_mode`. [`lib/network-mode.ts`](../lib/network-mode.ts) accepts `testnet` or `mainnet` and exposes whether Friendbot is available.

The configured default comes from `NEXT_PUBLIC_STELLAR_NETWORK`:

- `mainnet` defaults to mainnet mode.
- `testnet` or `futurenet` defaults to testnet mode.
- A valid stored preference takes precedence over the build-time default.

This UI mode is not authorization or transaction safety. Keep the UI mode, wallet network, Horizon URL, Soroban RPC URL and contract IDs aligned:

- Testnet: testnet passphrase, testnet Horizon/RPC and testnet contract IDs.
- Mainnet: public passphrase, mainnet Horizon/RPC and mainnet contract IDs.

Friendbot and testnet funding actions must remain unavailable in mainnet mode. Before a real transaction, verify that the app and wallet show the public-network passphrase and stop if they differ.

Changing a `NEXT_PUBLIC_*` variable requires rebuilding or redeploying because Next.js bakes public values into the client bundle. If a stale stored preference conflicts with a deployment, remove `facilpay.network_mode` or change the preference explicitly in the UI.

## Responsible disclosure

Report suspected vulnerabilities privately. Do not open a public issue containing exploit details, credentials, live merchant data or proof that affects a running deployment.

Please include:

- A concise description and affected route/component
- Reproduction steps and a minimal proof of concept
- Impact, affected environment and network (testnet or mainnet)
- Browser and app version, when relevant
- Any logs or screenshots with secrets and personal data redacted

Do not exploit data, modify another merchant's records, disrupt availability, run social engineering, or test with real funds. Use test accounts and testnet assets unless a maintainer explicitly authorizes a different scope.

Use GitHub's private vulnerability-reporting form for this repository if it is enabled. Otherwise, contact a repository maintainer through a private channel listed on the maintainer or organization profile. Do not send secrets or full exploit chains in ordinary public issues or chat channels.

Maintainers should acknowledge reports, assess severity and affected deployments, coordinate remediation and publish an advisory with credit where the reporter agrees. Coordinated disclosure timing should allow a fix and deployment before technical details are public.
