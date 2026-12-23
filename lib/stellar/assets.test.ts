import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { getAccountAssets, getAssetBalance, isNativeAsset } from './assets';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
beforeAll(() => server.close());

describe('isNativeAsset', () => {
  it('returns true for native assets', () => {
    expect(isNativeAsset({ asset_type: 'native' })).toBe(true);
  });

  it('returns false for issued assets', () => {
    expect(
      isNativeAsset({
        asset_type: 'credit_alphanum4',
        asset_code: 'USDC',
        asset_issuer: 'GABC123',
      }),
    ).toBe(false);
  });
});

describe('getAccountAssets', () => {
  it('returns an empty list for unfunded accounts', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({ status: 404 }, { status: 404 }),
      ),
    );

    const assets = await getAccountAssets('GUNFUNDED');
    expect(assets).toEqual([]);
  });

  it('returns native and issued assets for funded accounts', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({
          balances: [
            { asset_type: 'native', balance: '100.0000000' },
            {
              asset_type: 'credit_alphanum4',
              asset_code: 'USDC',
              asset_issuer: 'GABC123',
              balance: '25.0000000',
            },
          ],
        }),
      ),
    );

    const assets = await getAccountAssets('GFUNDED');
    expect(assets).toHaveLength(2);
    expect(assets[0]).toMatchObject({ asset_type: 'native', balance: '100.0000000' });
    expect(assets[1]).toMatchObject({
      asset_type: 'credit_alphanum4',
      asset_code: 'USDC',
      asset_issuer: 'GABC123',
      balance: '25.0000000',
    });
  });
});

describe('getAssetBalance', () => {
  it('returns null when the trustline is missing', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({
          balances: [{ asset_type: 'native', balance: '10.0000000' }],
        }),
      ),
    );

    const balance = await getAssetBalance('GFUNDED', {
      asset_type: 'credit_alphanum4',
      asset_code: 'USDC',
      asset_issuer: 'GABC123',
    });
    expect(balance).toBeNull();
  });

  it('returns the balance for a matching issued asset', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({
          balances: [
            {
              asset_type: 'credit_alphanum4',
              asset_code: 'USDC',
              asset_issuer: 'GABC123',
              balance: '42.5000000',
            },
          ],
        }),
      ),
    );

    const balance = await getAssetBalance('GFUNDED', {
      asset_type: 'credit_alphanum4',
      asset_code: 'USDC',
      asset_issuer: 'GABC123',
    });
    expect(balance).toBe('42.5000000');
  });
});
