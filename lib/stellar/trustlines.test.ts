import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { getTrustlines } from './trustlines';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('getTrustlines', () => {
  it('returns issued trustlines for a funded account', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({
          id: 'GACCOUNT',
          account_id: 'GACCOUNT',
          balances: [
            {
              balance: '100.0000000',
              asset_type: 'native',
            },
            {
              balance: '50.0000000',
              asset_type: 'credit_alphanum4',
              asset_code: 'USDC',
              asset_issuer: 'GISSUER',
              limit: '1000.0000000',
            },
          ],
        }),
      ),
    );

    const trustlines = await getTrustlines('GACCOUNT');

    expect(trustlines).toHaveLength(1);
    expect(trustlines[0]).toMatchObject({
      asset_code: 'USDC',
      asset_issuer: 'GISSUER',
      balance: '50.0000000',
    });
  });

  it('returns an empty list when the account has no issued trustlines', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json({
          id: 'GACCOUNT',
          account_id: 'GACCOUNT',
          balances: [
            {
              balance: '10.0000000',
              asset_type: 'native',
            },
          ],
        }),
      ),
    );

    const trustlines = await getTrustlines('GACCOUNT');

    expect(trustlines).toEqual([]);
  });

  it('returns an empty list for an unfunded account (404)', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:accountId`, () =>
        HttpResponse.json(
          {
            status: 404,
            title: 'Resource Missing',
            detail: 'The resource at the url requested was not found.',
          },
          { status: 404 },
        ),
      ),
    );

    const trustlines = await getTrustlines('GUNFUNDED');

    expect(trustlines).toEqual([]);
  });
});
