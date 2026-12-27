import { afterEach, describe, it, expect, vi } from 'vitest';
import { createBackendTokenExchange, TeamsHostedProvider } from '../providers/TeamsHostedProvider';
import * as personCache from '../utils/personCache';

describe('TeamsHostedProvider', () => {
  it('logs in and transitions to SignedIn', async () => {
    const getTeamsSsoToken = vi.fn().mockResolvedValue('teams-sso-token');
    const exchangeForGraphToken = vi.fn().mockResolvedValue('graph-token');

    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken,
      exchangeForGraphToken,
    });

    expect(provider.getState()).toBe('SignedOut');

    await provider.login();

    expect(provider.getState()).toBe('SignedIn');
    expect(getTeamsSsoToken).toHaveBeenCalledWith(['User.Read']);
    expect(exchangeForGraphToken).toHaveBeenCalledWith({
      ssoToken: 'teams-sso-token',
      scopes: ['User.Read'],
    });
  });

  it('returns cached token when still valid', async () => {
    const getTeamsSsoToken = vi.fn().mockResolvedValue('teams-sso-token');
    const exchangeForGraphToken = vi.fn().mockResolvedValue({
      accessToken: 'graph-token',
      expiresAt: Date.now() + 5 * 60_000,
    });

    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken,
      exchangeForGraphToken,
    });

    const first = await provider.getAccessToken();
    const second = await provider.getAccessToken();

    expect(first).toBe('graph-token');
    expect(second).toBe('graph-token');
    expect(getTeamsSsoToken).toHaveBeenCalledTimes(1);
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);
  });

  it('refreshes token when expired', async () => {
    const getTeamsSsoToken = vi
      .fn()
      .mockResolvedValueOnce('teams-sso-token-1')
      .mockResolvedValueOnce('teams-sso-token-2');
    const exchangeForGraphToken = vi
      .fn()
      .mockResolvedValueOnce({
        accessToken: 'graph-token-1',
        expiresAt: Date.now() - 1000,
      })
      .mockResolvedValueOnce({
        accessToken: 'graph-token-2',
        expiresAt: Date.now() + 5 * 60_000,
      });

    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken,
      exchangeForGraphToken,
    });

    const first = await provider.getAccessToken();
    const second = await provider.getAccessToken();

    expect(first).toBe('graph-token-1');
    expect(second).toBe('graph-token-2');
    expect(getTeamsSsoToken).toHaveBeenCalledTimes(2);
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(2);
  });

  it('sets SignedOut and rethrows on login failure', async () => {
    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken: vi.fn().mockResolvedValue('teams-sso-token'),
      exchangeForGraphToken: vi.fn().mockRejectedValue(new Error('exchange failed')),
    });

    await expect(provider.login()).rejects.toThrow('exchange failed');
    expect(provider.getState()).toBe('SignedOut');
  });

  it('notifies and removes state listeners', async () => {
    const handler = vi.fn();
    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken: vi.fn().mockResolvedValue('teams-sso-token'),
      exchangeForGraphToken: vi.fn().mockResolvedValue('graph-token'),
    });

    provider.onStateChanged(handler);
    await provider.login();

    expect(handler).toHaveBeenCalledTimes(1);

    provider.removeStateChangedHandler(handler);
    await provider.logout();

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('clears cached person data on logout and exposes the configured account ID', async () => {
    const clearSpy = vi.spyOn(personCache, 'clearPersonCache').mockResolvedValue();
    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken: vi.fn().mockResolvedValue('teams-sso-token'),
      exchangeForGraphToken: vi.fn().mockResolvedValue('graph-token'),
      getAccountId: () => 'Teams-User-Id',
    });

    expect(provider.getAccountId()).toBeNull();

    await provider.login();
    expect(provider.getAccountId()).toBe('Teams-User-Id');
    expect(clearSpy).not.toHaveBeenCalled();

    await provider.logout();
    expect(provider.getState()).toBe('SignedOut');
    expect(provider.getAccountId()).toBeNull();
    expect(clearSpy).toHaveBeenCalledTimes(1);

    clearSpy.mockRestore();
  });

  it('creates a backend token exchange callback', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      statusText: 'OK',
      json: async () => ({ accessToken: 'graph-token', expiresAt: 12345 }),
    });

    const exchange = createBackendTokenExchange({
      endpoint: '/api/token/exchange',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const token = await exchange({
      ssoToken: 'teams-sso-token',
      scopes: ['User.Read'],
    });

    expect(token).toEqual({ accessToken: 'graph-token', expiresAt: 12345 });
    expect(fetchFn).toHaveBeenCalledWith('/api/token/exchange', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer teams-sso-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ scopes: ['User.Read'] }),
    });
  });

  it('throws when backend token exchange fails', async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: false,
      statusText: 'Unauthorized',
      json: async () => ({ error: 'invalid token' }),
    });

    const exchange = createBackendTokenExchange({
      endpoint: '/api/token/exchange',
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    await expect(
      exchange({
        ssoToken: 'teams-sso-token',
        scopes: ['User.Read'],
      })
    ).rejects.toThrow('Backend token exchange failed: invalid token');
  });
});

describe('TeamsHostedProvider token expiry', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * Build an unsigned JWT with the given payload, as returned by a token exchange.
   */
  const createJwt = (payload: Record<string, unknown>): string => {
    const encode = (value: unknown) =>
      btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    return `${encode({ alg: 'none' })}.${encode(payload)}.signature`;
  };

  const createProvider = (exchangeForGraphToken: ReturnType<typeof vi.fn>) => {
    const getTeamsSsoToken = vi.fn().mockResolvedValue('teams-sso-token');
    const provider = new TeamsHostedProvider({
      defaultScopes: ['User.Read'],
      getTeamsSsoToken,
      exchangeForGraphToken: exchangeForGraphToken as never,
    });

    return { provider, getTeamsSsoToken };
  };

  it('does not reuse a token without a known expiry until sign-out', async () => {
    vi.useFakeTimers();
    const exchangeForGraphToken = vi
      .fn()
      .mockResolvedValueOnce('opaque-token-1')
      .mockResolvedValueOnce('opaque-token-2');
    const { provider } = createProvider(exchangeForGraphToken);

    expect(await provider.getAccessToken()).toBe('opaque-token-1');
    expect(await provider.getAccessToken()).toBe('opaque-token-1');
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10 * 60_000);

    expect(await provider.getAccessToken()).toBe('opaque-token-2');
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(2);
  });

  it('reads the expiry from a JWT access token when none is reported', async () => {
    vi.useFakeTimers();
    const expiresAtSeconds = Math.floor(Date.now() / 1000) + 60 * 60;
    const firstToken = createJwt({ exp: expiresAtSeconds });
    const exchangeForGraphToken = vi
      .fn()
      .mockResolvedValueOnce(firstToken)
      .mockResolvedValueOnce('next-token');
    const { provider } = createProvider(exchangeForGraphToken);

    expect(await provider.getAccessToken()).toBe(firstToken);

    // Still valid long after the fallback lifetime for unknown expiries
    vi.advanceTimersByTime(30 * 60_000);
    expect(await provider.getAccessToken()).toBe(firstToken);
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(30 * 60_000);
    expect(await provider.getAccessToken()).toBe('next-token');
  });

  it.each([
    ['an ISO date string', () => new Date(Date.now() + 60 * 60_000).toISOString()],
    ['epoch seconds', () => Math.floor(Date.now() / 1000) + 60 * 60],
    ['epoch seconds as a string', () => String(Math.floor(Date.now() / 1000) + 60 * 60)],
    ['epoch milliseconds', () => Date.now() + 60 * 60_000],
    ['a Date', () => new Date(Date.now() + 60 * 60_000)],
  ])('accepts an expiry reported as %s', async (_label, createExpiresAt) => {
    const exchangeForGraphToken = vi.fn().mockImplementation(async () => ({
      accessToken: 'graph-token',
      expiresAt: createExpiresAt(),
    }));
    const { provider } = createProvider(exchangeForGraphToken);

    await provider.getAccessToken();
    await provider.getAccessToken();

    // An unreadable expiry would make every call exchange a new token
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);
  });

  it('refreshes a token whose reported expiry in epoch seconds has passed', async () => {
    const exchangeForGraphToken = vi.fn().mockImplementation(async () => ({
      accessToken: 'graph-token',
      expiresAt: Math.floor(Date.now() / 1000) - 60,
    }));
    const { provider } = createProvider(exchangeForGraphToken);

    await provider.getAccessToken();
    await provider.getAccessToken();

    expect(exchangeForGraphToken).toHaveBeenCalledTimes(2);
  });

  it('shares one token exchange between concurrent requests for the same scopes', async () => {
    let resolveExchange: (token: string) => void = () => undefined;
    const exchangeForGraphToken = vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolveExchange = resolve;
        })
    );
    const { provider, getTeamsSsoToken } = createProvider(exchangeForGraphToken);

    const requests = [provider.getAccessToken(), provider.getAccessToken(), provider.getAccessToken()];
    await vi.waitFor(() => expect(exchangeForGraphToken).toHaveBeenCalled());
    resolveExchange('graph-token');

    expect(await Promise.all(requests)).toEqual(['graph-token', 'graph-token', 'graph-token']);
    expect(getTeamsSsoToken).toHaveBeenCalledTimes(1);
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);
  });

  it('does not sign back in when a token request finishes after logout', async () => {
    let resolveExchange: (token: string) => void = () => undefined;
    const exchangeForGraphToken = vi
      .fn()
      .mockResolvedValueOnce('first-token')
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveExchange = resolve;
          })
      )
      .mockResolvedValueOnce('login-token')
      .mockResolvedValueOnce('token-after-login');
    const { provider } = createProvider(exchangeForGraphToken);

    await provider.login();
    const pending = provider.getAccessToken(['Presence.Read']);
    await vi.waitFor(() => expect(exchangeForGraphToken).toHaveBeenCalledTimes(2));

    await provider.logout();
    resolveExchange('stale-token');

    await expect(pending).rejects.toThrow('signed out');
    expect(provider.getState()).toBe('SignedOut');

    // The stale token was not cached: after signing in again a new one is exchanged
    await provider.login();
    expect(provider.getState()).toBe('SignedIn');
    expect(await provider.getAccessToken(['Presence.Read'])).toBe('token-after-login');
  });

  it('does not sign back in for a token requested after logout', async () => {
    const exchangeForGraphToken = vi.fn().mockResolvedValue('graph-token');
    const { provider } = createProvider(exchangeForGraphToken);

    await provider.login();
    await provider.logout();

    // For example a component that was still loading data when the user signed out
    await expect(provider.getAccessToken()).rejects.toThrow('signed out');
    expect(provider.getState()).toBe('SignedOut');
    expect(exchangeForGraphToken).toHaveBeenCalledTimes(1);

    await provider.login();
    expect(provider.getState()).toBe('SignedIn');
    expect(await provider.getAccessToken()).toBe('graph-token');
  });

  it('keeps a newer login when an earlier login fails because of a sign-out', async () => {
    const resolvers: Array<(token: string) => void> = [];
    const exchangeForGraphToken = vi.fn().mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          resolvers.push(resolve);
        })
    );
    const { provider } = createProvider(exchangeForGraphToken);

    const firstLogin = provider.login().catch((error: unknown) => error);
    await vi.waitFor(() => expect(resolvers).toHaveLength(1));

    await provider.logout();
    const secondLogin = provider.login();
    await vi.waitFor(() => expect(resolvers).toHaveLength(2));

    // The first exchange returns after the sign-out: that login fails...
    resolvers[0]('stale-token');
    expect(await firstLogin).toBeInstanceOf(Error);

    // ...without ending the session the second login is running in
    resolvers[1]('fresh-token');
    await secondLogin;

    expect(provider.getState()).toBe('SignedIn');
    expect(await provider.getAccessToken()).toBe('fresh-token');
  });
});
