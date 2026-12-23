import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { getAccount, isAccountFunded } from './account';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('account helpers', () => {
  it('returns account details for a funded account', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:id`, () =>
        HttpResponse.json({
          id: 'GABC',
          account_id: 'GABC',
          sequence: '12345',
          balances: [{ asset_type: 'native', balance: '100.0000000' }],
        }),
      ),
    );

    const account = await getAccount('GABC');
    expect(account.account_id).toBe('GABC');
    expect(account.balances[0].asset_type).toBe('native');
  });

  it('handles an unfunded account (404)', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:id`, () =>
        HttpResponse.json({ status: 404, title: 'Resource Missing' }, { status: 404 }),
      ),
    );

    await expect(getAccount('GUNFUNDED')).rejects.toThrow();
  });

  it('reports funded status correctly', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:id`, () =>
        HttpResponse.json({ account_id: 'GABC', balances: [] }),
      ),
    );

    await expect(isAccountFunded('GABC')).resolves.toBe(true);
  });

  it('reports unfunded status on 404', async () => {
    server.use(
      http.get(`${HORIZON_URL}/accounts/:id`, () =>
        HttpResponse.json({ status: 404 }, { status: 404 }),
      ),
    );

    await expect(isAccountFunded('GUNFUNDED')).resolves.toBe(false);
  });
});
