import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Mock wallet signing so payout flows run without a browser wallet extension.
 * Injects a minimal window.freighter / window.stellar stub before app scripts run.
 */
async function mockWallet(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const signedXdr = 'AAAA_MOCK_SIGNED_XDR';
    const publicKey = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
    const wallet = {
      isConnected: async () => ({ isConnected: true }),
      getPublicKey: async () => publicKey,
      getNetwork: async () => ({ network: 'TESTNET', networkPassphrase: 'Test SDF Network ; September 2015' }),
      signTransaction: async (xdr: string) => ({ signedTxXdr: xdr || signedXdr, signerAddress: publicKey }),
      signMessage: async (message: string) => ({ signedMessage: message, signerAddress: publicKey }),
    };
    // @ts-expect-error test-only global injection
    window.freighter = wallet;
    // @ts-expect-error test-only global injection
    window.freighterApi = wallet;
    // @ts-expect-error test-only global injection
    window.stellar = { ...(window.stellar || {}), signTransaction: wallet.signTransaction };
  });
}

test.describe('Payouts flow', () => {
  test.beforeEach(async ({ page }) => {
    await mockWallet(page);
    await page.goto('/payouts');
    await expect(page.getByRole('heading', { name: /Payouts & Withdrawals/i })).toBeVisible();
  });

  test('creates a new payout', async ({ page }) => {
    await page.getByRole('button', { name: /New Payout/i }).click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Fill destination and amount fields exposed by the New Payout modal.
    const destinationInput = modal.getByLabel(/destination|address/i).first();
    await destinationInput.fill('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF');

    const amountInput = modal.getByLabel(/amount/i).first();
    await amountInput.fill('10');

    const submit = modal.getByRole('button', { name: /send|confirm|create|payout/i }).last();
    await submit.click();

    // Modal closes and the new payout appears in the list.
    await expect(modal).toBeHidden();
    await expect(page.getByText(/10/).first()).toBeVisible();
  });

  test('shows saved destinations', async ({ page }) => {
    await page.getByRole('button', { name: /Saved Destinations/i }).click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await expect(modal.getByText(/saved destination/i).first()).toBeVisible();
  });

  test('shows validation errors for invalid payout input', async ({ page }) => {
    await page.getByRole('button', { name: /New Payout/i }).click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    // Submit with empty/invalid fields to trigger validation.
    const submit = modal.getByRole('button', { name: /send|confirm|create|payout/i }).last();
    await submit.click();

    await expect(modal.getByText(/required|invalid|enter|must/i).first()).toBeVisible();
  });

  test('passes accessibility checks', async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
