import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Mock wallet signing so trustline flows run without a browser wallet extension.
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

test.describe('Trustlines flow', () => {
  test.beforeEach(async ({ page }) => {
    await mockWallet(page);
    await page.goto('/trustlines');
    await expect(page.getByRole('heading', { name: /trustline/i }).first()).toBeVisible();
  });

  test('adds a trustline', async ({ page }) => {
    await page.getByRole('button', { name: /add trustline|new trustline|add asset/i }).first().click();

    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();

    const assetInput = modal.getByLabel(/asset|code/i).first();
    await assetInput.fill('USDC');

    const issuerInput = modal.getByLabel(/issuer/i).first();
    await issuerInput.fill('GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF');

    const submit = modal.getByRole('button', { name: /add|confirm|sign|create/i }).last();
    await submit.click();

    await expect(modal).toBeHidden();
    await expect(page.getByText(/USDC/).first()).toBeVisible();
  });

  test('removes a trustline', async ({ page }) => {
    // Ensure at least one trustline exists to remove.
    const removeButton = page.getByRole('button', { name: /remove|delete/i }).first();
    await expect(removeButton).toBeVisible();
    await removeButton.click();

    // Confirm removal if a confirmation dialog appears.
    const confirm = page.getByRole('button', { name: /confirm|remove|delete/i }).last();
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.click();
    }

    await expect(page.getByText(/removed|no trustlines/i).first()).toBeVisible();
  });

  test('passes accessibility checks', async ({ page }) => {
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
