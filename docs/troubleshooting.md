# Troubleshooting and FAQ

This guide covers setup, wallet, Stellar, build and test problems commonly reported by contributors and merchants.

Start with a clean local setup:

```bash
cp .env.example .env.local
npm install
npm run dev
```

For a one-time environment change, restart the development server. For a `NEXT_PUBLIC_*` change in a deployed app, rebuild and redeploy the app: Next.js includes these values in the browser bundle at build time.

## Environment validation errors

### Symptom

The app or build fails at startup with:

- `FacilPay — invalid environment configuration`
- `NEXT_PUBLIC_<NAME> must be a valid URL`
- `NEXT_PUBLIC_STELLAR_NETWORK must be "mainnet", "testnet", or "futurenet"`

### Cause

The app validates every public environment variable with Zod when [`lib/env.ts`](../lib/env.ts) is loaded. A required variable is missing, has whitespace or the wrong format, or a network value is not an allowed option.

Common mistakes include using `.env` instead of `.env.local`, leaving an example URL placeholder in a deployment, omitting `http://` or `https://`, or setting `NEXT_PUBLIC_USE_MOCKS` to a value other than `true` or `false`.

### Fix

1. Copy the template again:

   ```bash
   cp .env.example .env.local
   ```

2. Compare every value with [`.env.example`](../.env.example) and the environment table in [deployment.md](deployment.md).
3. Use valid URLs for API, auth, Horizon, Soroban RPC and app URLs.
4. Set `NEXT_PUBLIC_STELLAR_NETWORK` to exactly `testnet`, `mainnet`, or `futurenet`.
5. Restart `npm run dev`. Rebuild and redeploy after changing a public variable.

Keep contract IDs blank unless a matching contract is deployed on the selected network. Never put secrets in a `NEXT_PUBLIC_*` variable.

## Wallet extension not detected

### Symptom

The connect-wallet dialog says `Wallet extension not detected`, the wallet cannot connect, or no wallet names are available.

### Cause

The browser cannot access the wallet provider. This can mean that the extension is not installed, it is disabled or installed only in a different browser/profile, its site access is blocked, or the page is opening in a browser context that has no extension support.

### Fix

1. Install the wallet, preferably Freighter for the supported integration.
2. Enable the extension and allow it to run on `localhost` and the deployed site.
3. Reload the page after installing or enabling it.
4. Open FacilPay in a normal browser window, not a private/incognito window that blocks extension access.
5. In the wallet settings, unlock the wallet and approve access for the FacilPay origin.
6. If the problem persists, disable conflicting wallet extensions temporarily and retry.

The app can restore Freighter or Lobstr connections; xBull and Albedo are also available through the wallet kit. Approving or cancelling in the wallet does not grant FacilPay access to private keys.

## Wrong network

### Symptom

The wallet reports a rejected transaction or a signing request for another network. Balances, assets or contracts appear missing, or a testnet action returns an account-not-found error.

### Cause

The app's configured network, the app's persisted network-mode toggle, and the wallet network are out of sync. The app initializes the wallet kit using `NEXT_PUBLIC_STELLAR_NETWORK`; the UI can also persist a testnet/mainnet mode in `localStorage`.

### Fix

1. Set `NEXT_PUBLIC_STELLAR_NETWORK` consistently:
   - Local/testnet: `testnet`
   - Public network: `mainnet`
2. Switch the wallet to the same network. Horizon and Soroban URLs must also match that network.
3. Use the network toggle in the app and reload if it appears stale.
4. Remove the old UI mode only if necessary:

   ```js
   localStorage.removeItem("facilpay.network_mode");
   ```

5. Restart the app or rebuild/redeploy after changing `NEXT_PUBLIC_*` values.

Do not use testnet public keys, Friendbot, testnet Horizon data or testnet contract IDs with mainnet. Never sign a real-funds transaction unless you have verified that the app and wallet are on public network.

## Unfunded testnet account

### Symptom

Horizon returns `404`, a balance page says the account is unfunded, or adding a trustline reports that the account does not exist.

### Cause

A Stellar account does not exist until it receives a starting XLM balance. Friendbot can fund only testnet accounts and cannot create or fund a mainnet account.

### Fix

1. Confirm that `NEXT_PUBLIC_STELLAR_NETWORK=testnet` and the app is in testnet mode.
2. Connect the wallet or copy the exact public `G...` account address.
3. Use **Fund with Friendbot** on the balances page, or open the Friendbot faucet with that address.

   ```text
   https://friendbot.stellar.org/?addr=<your-G-address>
   ```

4. Wait for Horizon to show the account and reserve balance, then retry.

See [Getting a funded testnet account](stellar.md#getting-a-funded-testnet-account) for browser and programmatic methods.

## Missing trustlines

### Symptom

The account cannot receive USDC or EURC, a payment fails for `trust line` or `op_not_authorized`, or an asset balance is absent.

### Cause

Stellar requires an explicit trustline for each issued asset and issuer. The account must already exist and have enough XLM to cover the network fee and the trustline reserve. A trustline for a testnet issuer will not authorize a mainnet asset with the same code.

### Fix

1. Confirm the account is funded and the app and wallet use the same network.
2. Open `/trustlines` or the balances trustline controls.
3. Add the asset with the intended issuer. For the repository's testnet USDC and EURC catalogue, the issuer is:

   ```text
   GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
   ```

4. Approve the signing request in the wallet and wait for the transaction to appear on Horizon.
5. Reload balances and verify the asset code and issuer, not only the code.

Each trustline reserves 0.5 XLM. A trustline can be removed only after its balance is zero.

## Build issues

### Symptom

`npm run build` fails, hangs, runs out of memory, or produces a different result from local development.

### Cause

Dependencies or Node versions differ, public environment variables are absent or malformed, or stale build output is masking a current source problem.

### Fix

1. Use Node 22, which CI and deployment use; Node 18 or later can work locally.
2. Reinstall the lockfile exactly:

   ```bash
   rm -rf node_modules
   npm ci
   ```

3. Copy `.env.example` to `.env.local` and set valid public variables.
4. Clear stale Next.js output and retry:

   ```bash
   rm -rf .next
   npm run build
   ```

5. If the build passes locally but fails in CI or a deployment, compare Node version and all `NEXT_PUBLIC_*` values. Public values are build-time values and require a rebuild after every change.

Do not use `rm -rf` with unreviewed broad paths. The commands above are limited to the repository's `node_modules` and `.next` directories.

## Lint issues

### Symptom

`npm run lint` reports Prettier, React hooks, TypeScript or import errors, or a commit is blocked by a Husky hook.

### Cause

The staged code differs from the repository's ESLint/Prettier rules, an import is unused or invalid, or lint-staged could not run against the commit.

### Fix

1. Run the repository linter:

   ```bash
   npm run lint
   ```

2. Fix the exact file and rule named in the output. If formatting is the only problem:

   ```bash
   npm run format
   ```

   Review the resulting diff rather than formatting unrelated files.
3. Initialize hooks after a fresh clone if needed:

   ```bash
   npm run prepare
   ```

4. Run `npm run typecheck` as well, because lint is not a substitute for TypeScript checking.

If a pre-commit hook modifies staged files, review and restage the intended formatting changes before committing.

## Playwright browser or server issues

### Symptom

`npm run test:e2e` reports that Chromium is missing, browser dependencies are unavailable, port 3000 is occupied, or the web server does not become ready.

### Cause

The Playwright package is installed but browser binaries or OS libraries are missing, a stale process is using port 3000, or the Next.js server cannot start with its environment.

### Fix

1. Install Chromium for the Playwright version used by the repository:

   ```bash
   npx playwright install chromium
   ```

   On a Linux host or CI container, install browser OS dependencies as well:

   ```bash
   npx playwright install --with-deps chromium
   ```

2. Run one spec while debugging:

   ```bash
   npx playwright test e2e/<file>.spec.ts
   npx playwright test --headed
   ```

3. Stop the conflicting process on port 3000 or stop a stale `npm run dev`, then retry:

   ```bash
   npm run test:e2e
   ```

4. Check that the Playwright web server started with mock mode and testnet:

   ```text
   NEXT_PUBLIC_USE_MOCKS=true
   NEXT_PUBLIC_STELLAR_NETWORK=testnet
   ```

5. Inspect a failure:

   ```bash
   npx playwright show-report
   npx playwright show-trace test-results/<trace>.zip
   ```

If a browser-specific package is missing, `npx playwright install-deps chromium` may be required on a bare Linux image. See [the testing guide](testing.md#end-to-end-tests-playwright) for focused and debug commands.

## FAQ

### Can I run the app without the backend?

Yes. Copy `.env.example` and keep `NEXT_PUBLIC_USE_MOCKS=true`. Mock Service Worker serves fixture API responses locally. Set it to `false` only when a reachable backend is configured through `NEXT_PUBLIC_API_BASE_URL`.

### Why are environment variables not updated after editing `.env.local`?

Stop the dev server and start it again for local development. On a deployed app, `NEXT_PUBLIC_*` values are compiled during `npm run build`, so rebuild and redeploy after the change.

### Why does Playwright use mock mode?

The Playwright config starts Next.js with `NEXT_PUBLIC_USE_MOCKS=true` and `NEXT_PUBLIC_STELLAR_NETWORK=testnet`, so tests do not need a running backend. It also keeps tests isolated from real merchant and Stellar data.

### Can I use mainnet with the testnet Friendbot button?

No. Friendbot exists only for test networks. It is hidden from mainnet UI mode. Use a real, funded public-network account and never add real funds unless the complete network and contract configuration has been verified.

### Why do USDC and EURC have the same code on testnet and mainnet?

The code is the asset ticker; the issuer account identifies the asset on a Stellar network. Verify both code and issuer, and use the contract and Horizon endpoints configured for the matching network.

### Does removing a trustline return the reserved XLM?

Only if the trustline has a zero balance and is successfully removed. The UI prevents removal while its asset balance is non-zero.

### What Node.js version should I use?

Use Node.js 22 for the best match with CI and deployment. Node 18 or later can work for local development, but Node 22 is recommended.

### Where should I report a reproducible bug?

Open the bug report template in `.github/ISSUE_TEMPLATE/bug_report.md` and include the operating system, Node/npm versions, relevant redacted environment settings, exact symptom, console output and steps to reproduce.
