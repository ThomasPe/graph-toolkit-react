import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderHook, act } from '@testing-library/react';
import { InteractionRequiredAuthError } from '@azure/msal-browser';
import {
  GraphProvider,
  usePersonCacheOptions,
  useProvider,
  useProviderAccountId,
  useProviderState,
} from '../providers/ProviderContext';
import { MockProvider } from '../providers/MockProvider';
import { isPersonDataProvider } from '../providers/IPersonDataProvider';
import { IProvider } from '../providers/IProvider';
import { MsalBrowserProvider, RedirectInProgressError } from '../providers/MsalBrowserProvider';
import * as personCache from '../utils/personCache';

describe('ProviderContext', () => {
  it('exposes provider and state transitions', async () => {
    const mock = new MockProvider();

    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <GraphProvider provider={mock}>{children}</GraphProvider>
    );

    const { result: providerResult } = renderHook(() => useProvider(), { wrapper });
    const { result: stateResult } = renderHook(() => useProviderState(), { wrapper });

    expect(providerResult.current).toBe(mock);
    expect(stateResult.current).toBe('SignedOut');

    await act(async () => {
      await mock.login();
    });

    expect(stateResult.current).toBe('SignedIn');

    await act(async () => {
      await mock.logout();
    });
    expect(stateResult.current).toBe('SignedOut');
  });
});

describe('GraphProvider person cache', () => {
  it('clears cached person data when the user signs out', async () => {
    const clearSpy = vi.spyOn(personCache, 'clearPersonCache').mockResolvedValue();
    const mock = new MockProvider({ autoSignIn: true });

    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <GraphProvider provider={mock}>{children}</GraphProvider>
    );

    renderHook(() => useProviderState(), { wrapper });
    expect(clearSpy).not.toHaveBeenCalled();

    await act(async () => {
      await mock.logout();
    });
    expect(clearSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await mock.login();
    });
    expect(clearSpy).toHaveBeenCalledTimes(1);

    clearSpy.mockRestore();
  });

  it('clears cached person data when sign-out is followed by sign-in before React renders', async () => {
    const clearSpy = vi.spyOn(personCache, 'clearPersonCache').mockResolvedValue();
    const mock = new MockProvider({ autoSignIn: true });

    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <GraphProvider provider={mock}>{children}</GraphProvider>
    );

    const { result } = renderHook(() => useProviderState(), { wrapper });

    await act(async () => {
      // Both transitions happen in the same tick, so no render ever sees `SignedOut`
      void mock.logout();
      void mock.login();
    });

    expect(result.current).toBe('SignedIn');
    expect(clearSpy).toHaveBeenCalledTimes(1);

    clearSpy.mockRestore();
  });
});

describe('GraphProvider account ID', () => {
  it('exposes the provider account ID and updates it when the provider reports a change', async () => {
    let accountId: string | null = 'account-a';
    const listeners: Array<() => void> = [];
    const provider: IProvider = {
      getAccessToken: () => Promise.resolve('token'),
      login: () => Promise.resolve(),
      logout: () => Promise.resolve(),
      getState: () => 'SignedIn',
      onStateChanged: (handler) => {
        listeners.push(handler);
      },
      getAccountId: () => accountId,
    };

    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <GraphProvider provider={provider}>{children}</GraphProvider>
    );

    const { result } = renderHook(() => useProviderAccountId(), { wrapper });
    expect(result.current).toBe('account-a');

    act(() => {
      accountId = 'account-b';
      listeners.forEach((listener) => listener());
    });

    expect(result.current).toBe('account-b');
  });

  it('returns null for providers without getAccountId', () => {
    const mock = new MockProvider({ autoSignIn: true });
    const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
      <GraphProvider provider={mock}>{children}</GraphProvider>
    );

    const { result } = renderHook(() => useProviderAccountId(), { wrapper });
    expect(result.current).toBeNull();
  });
});

describe('isPersonDataProvider', () => {
  it('returns true for MockProvider which implements IPersonDataProvider', () => {
    const provider = new MockProvider();
    expect(isPersonDataProvider(provider)).toBe(true);
  });

  it('returns false for null provider', () => {
    expect(isPersonDataProvider(null)).toBe(false);
  });

  it('returns false for provider without getPersonData method', () => {
    const provider: IProvider = {
      getAccessToken: async () => 'token',
      login: async () => {},
      logout: async () => {},
      getState: () => 'SignedIn',
    };
    expect(isPersonDataProvider(provider)).toBe(false);
  });

  it('returns false for provider with non-function getPersonData', () => {
    const provider = {
      getAccessToken: async () => 'token',
      login: async () => {},
      logout: async () => {},
      getState: () => 'SignedIn',
      getPersonData: 'not-a-function',
    } as unknown as IProvider;
    expect(isPersonDataProvider(provider)).toBe(false);
  });
});

describe('MockProvider.getPersonData', () => {
  it('returns mock user data with default values', async () => {
    const provider = new MockProvider();
    const result = await provider.getPersonData({
      identifier: 'me',
      fetchPresence: false,
      fetchPhoto: false,
    });

    expect(result.user).toBeDefined();
    expect(result.user?.displayName).toBe('Adele Vance');
    expect(result.user?.userPrincipalName).toBe('adelev@contoso.com');
    expect(result.user?.jobTitle).toBe('Product Manager');
    expect(result.user?.department).toBe('Marketing');
    expect(result.presence).toBeNull();
    expect(result.photoUrl).toBeNull();
  });

  it('returns mock presence when fetchPresence is true', async () => {
    const provider = new MockProvider();
    const result = await provider.getPersonData({
      identifier: 'me',
      fetchPresence: true,
      fetchPhoto: false,
    });

    expect(result.presence).toBeDefined();
    expect(result.presence?.availability).toBe('Available');
    expect(result.presence?.activity).toBe('Available');
  });

  it('returns mock photo when fetchPhoto is true', async () => {
    const provider = new MockProvider();
    const result = await provider.getPersonData({
      identifier: 'me',
      fetchPresence: false,
      fetchPhoto: true,
    });

    expect(result.photoUrl).toBeDefined();
    expect(result.photoUrl).toMatch(/^data:image/);
  });

  it('uses custom identifier when provided', async () => {
    const provider = new MockProvider();
    const customIdentifier = 'john@contoso.com';
    const result = await provider.getPersonData({
      identifier: customIdentifier,
      fetchPresence: false,
      fetchPhoto: false,
    });

    expect(result.user?.userPrincipalName).toBe(customIdentifier);
  });

  it('trims custom identifiers before using them as mock UPN fallbacks', async () => {
    const provider = new MockProvider();
    const result = await provider.getPersonData({
      identifier: '  john@contoso.com  ',
      fetchPresence: false,
      fetchPhoto: false,
    });

    expect(result.user?.userPrincipalName).toBe('john@contoso.com');
  });

  it('returns all data when all fetch options are true', async () => {
    const provider = new MockProvider();
    const result = await provider.getPersonData({
      identifier: 'me',
      fetchPresence: true,
      fetchPhoto: true,
    });

    expect(result.user).toBeDefined();
    expect(result.presence).toBeDefined();
    expect(result.photoUrl).toBeDefined();
    expect(result.user?.displayName).toBe('Adele Vance');
    expect(result.presence?.availability).toBe('Available');
    expect(result.photoUrl).toMatch(/^data:image/);
  });
});

describe('MsalBrowserProvider.initialize', () => {
  it('processes redirect response and signs in when account is returned', async () => {
    const account = {
      homeAccountId: 'home-account-id',
      environment: 'login.microsoftonline.com',
      tenantId: 'tenant-id',
      username: 'user@contoso.com',
      localAccountId: 'local-account-id',
      name: 'Test User',
    };

    const initialize = vi.fn().mockResolvedValue(undefined);
    const handleRedirectPromise = vi.fn().mockResolvedValue({ account });
    const getActiveAccount = vi.fn().mockReturnValue(null);
    const getAllAccounts = vi.fn().mockReturnValue([]);
    const setActiveAccount = vi.fn();

    const provider = new MsalBrowserProvider(
      {
        initialize,
        handleRedirectPromise,
        getActiveAccount,
        getAllAccounts,
        setActiveAccount,
      } as never,
      ['User.Read']
    );

    await provider.initialize();

    expect(initialize).toHaveBeenCalledTimes(1);
    expect(handleRedirectPromise).toHaveBeenCalledTimes(1);
    expect(setActiveAccount).toHaveBeenCalledWith(account);
    expect(provider.getState()).toBe('SignedIn');
  });

  it('falls back to cached account when no redirect response', async () => {
    const account = {
      homeAccountId: 'home-account-id',
      environment: 'login.microsoftonline.com',
      tenantId: 'tenant-id',
      username: 'user@contoso.com',
      localAccountId: 'local-account-id',
      name: 'Test User',
    };

    const initialize = vi.fn().mockResolvedValue(undefined);
    const handleRedirectPromise = vi.fn().mockResolvedValue(null);
    const getActiveAccount = vi.fn().mockReturnValue(null);
    const getAllAccounts = vi.fn().mockReturnValue([account]);
    const setActiveAccount = vi.fn();

    const provider = new MsalBrowserProvider(
      {
        initialize,
        handleRedirectPromise,
        getActiveAccount,
        getAllAccounts,
        setActiveAccount,
      } as never,
      ['User.Read']
    );

    await provider.initialize();

    expect(handleRedirectPromise).toHaveBeenCalledTimes(1);
    expect(setActiveAccount).toHaveBeenCalledWith(account);
    expect(provider.getState()).toBe('SignedIn');
  });

  it('sets SignedOut when there is no cached account', async () => {
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        setActiveAccount: vi.fn(),
      } as never,
      ['User.Read']
    );

    await provider.initialize();

    expect(provider.getState()).toBe('SignedOut');
  });
});

describe('MsalBrowserProvider.getAccessToken', () => {
  const account = {
    homeAccountId: 'home-account-id',
    environment: 'login.microsoftonline.com',
    tenantId: 'tenant-id',
    username: 'user@contoso.com',
    localAccountId: 'local-account-id',
    name: 'Test User',
  };

  it('returns access token when silent acquisition succeeds', async () => {
    const acquireTokenSilent = vi.fn().mockResolvedValue({ accessToken: 'silent-token' });
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        acquireTokenSilent,
        acquireTokenRedirect,
      } as never,
      ['User.Read']
    );

    const token = await provider.getAccessToken();

    expect(token).toBe('silent-token');
    expect(acquireTokenSilent).toHaveBeenCalledWith({ scopes: ['User.Read'], account });
    expect(acquireTokenRedirect).not.toHaveBeenCalled();
  });

  it('invokes acquireTokenRedirect and throws RedirectInProgressError when InteractionRequiredAuthError is caught', async () => {
    const interactionError = new InteractionRequiredAuthError('interaction_required');
    const acquireTokenSilent = vi.fn().mockRejectedValue(interactionError);
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        acquireTokenSilent,
        acquireTokenRedirect,
      } as never,
      ['User.Read']
    );

    let caughtError: unknown;
    try {
      await provider.getAccessToken();
    } catch (e) {
      caughtError = e;
    }

    expect(caughtError).toBeInstanceOf(RedirectInProgressError);
    expect((caughtError as RedirectInProgressError).message).toBe('Redirecting for interactive token acquisition.');
    expect(acquireTokenRedirect).toHaveBeenCalledWith({ scopes: ['User.Read'], account });
  });

  it('uses provided scopes for redirect request when InteractionRequiredAuthError is caught', async () => {
    const interactionError = new InteractionRequiredAuthError('interaction_required');
    const acquireTokenSilent = vi.fn().mockRejectedValue(interactionError);
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        acquireTokenSilent,
        acquireTokenRedirect,
      } as never,
      ['User.Read']
    );

    let caughtError: unknown;
    try {
      await provider.getAccessToken(['Mail.Read']);
    } catch (e) {
      caughtError = e;
    }

    expect(caughtError).toBeInstanceOf(RedirectInProgressError);
    expect((caughtError as RedirectInProgressError).message).toBe('Redirecting for interactive token acquisition.');
    expect(acquireTokenRedirect).toHaveBeenCalledWith({ scopes: ['Mail.Read'], account });
  });

  it('rethrows non-InteractionRequiredAuthError errors', async () => {
    const networkError = new Error('network failure');
    const acquireTokenSilent = vi.fn().mockRejectedValue(networkError);
    const acquireTokenRedirect = vi.fn();

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        acquireTokenSilent,
        acquireTokenRedirect,
      } as never,
      ['User.Read']
    );

    await expect(provider.getAccessToken()).rejects.toThrow('network failure');
    expect(acquireTokenRedirect).not.toHaveBeenCalled();
  });

  it('throws when there is no active account', async () => {
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        setActiveAccount: vi.fn(),
        acquireTokenSilent: vi.fn(),
        acquireTokenRedirect: vi.fn(),
      } as never,
      ['User.Read']
    );

    await expect(provider.getAccessToken()).rejects.toThrow(
      'No active account. User must sign in first.'
    );
  });
});

describe('MsalBrowserProvider.logout', () => {
  const account = {
    homeAccountId: 'home-account-id',
    environment: 'login.microsoftonline.com',
    tenantId: 'tenant-id',
    username: 'user@contoso.com',
    localAccountId: 'local-account-id',
    name: 'Test User',
  };

  it('clears account and sets SignedOut state before calling logoutRedirect', async () => {
    const setActiveAccount = vi.fn();
    let stateAtLogoutTime: string | undefined;
    let activeAccountAtLogoutTime: unknown;

    const logoutRedirect = vi.fn().mockImplementation(() => {
      // Capture state and account at the moment logoutRedirect is called
      stateAtLogoutTime = provider.getState();
      activeAccountAtLogoutTime = setActiveAccount.mock.calls.at(-1)?.[0];
      return Promise.resolve();
    });

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue({ account }),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount,
        logoutRedirect,
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    expect(provider.getState()).toBe('SignedIn');

    await provider.logout();

    expect(stateAtLogoutTime).toBe('SignedOut');
    expect(activeAccountAtLogoutTime).toBeNull();
    expect(logoutRedirect).toHaveBeenCalledTimes(1);
  });

  it('calls logoutRedirect with the active account', async () => {
    const logoutRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue({ account }),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        logoutRedirect,
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    await provider.logout();

    expect(logoutRedirect).toHaveBeenCalledWith({ account });
  });

  it('notifies state listeners when logout is called', async () => {
    const handler = vi.fn();
    const logoutRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue({ account }),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
        logoutRedirect,
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    provider.onStateChanged(handler);

    await provider.logout();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(provider.getState()).toBe('SignedOut');
  });

  it('uses cached account when getActiveAccount returns null', async () => {
    const logoutRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        // Redirect response sets the cached account
        handleRedirectPromise: vi.fn().mockResolvedValue({ account }),
        // getActiveAccount always returns null (e.g. after another tab cleared it)
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        setActiveAccount: vi.fn(),
        logoutRedirect,
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    await provider.logout();

    expect(logoutRedirect).toHaveBeenCalledWith({ account });
  });

  it('calls logoutRedirect with undefined account when no account is available', async () => {
    const logoutRedirect = vi.fn().mockResolvedValue(undefined);

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        setActiveAccount: vi.fn(),
        logoutRedirect,
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    await provider.logout();

    expect(logoutRedirect).toHaveBeenCalledWith({ account: undefined });
  });
});

describe('MsalBrowserProvider.initialize failures', () => {
  const account = {
    homeAccountId: 'home-account-id',
    environment: 'login.microsoftonline.com',
    tenantId: 'tenant-id',
    username: 'user@contoso.com',
    localAccountId: 'local-account-id',
    name: 'Test User',
  };

  it('leaves Loading and rethrows when redirect handling fails without a cached account', async () => {
    const redirectError = new Error('redirect failed');
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockRejectedValue(redirectError),
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        setActiveAccount: vi.fn(),
      } as never,
      ['User.Read']
    );
    const listener = vi.fn();
    provider.onStateChanged(listener);

    await expect(provider.initialize()).rejects.toBe(redirectError);

    expect(provider.getState()).toBe('SignedOut');
    expect(listener).toHaveBeenCalled();
  });

  it('keeps a cached account signed in when redirect handling fails', async () => {
    const redirectError = new Error('redirect failed');
    const setActiveAccount = vi.fn();
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockRejectedValue(redirectError),
        getActiveAccount: vi.fn().mockReturnValue(null),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount,
      } as never,
      ['User.Read']
    );

    await expect(provider.initialize()).rejects.toBe(redirectError);

    expect(provider.getState()).toBe('SignedIn');
    expect(setActiveAccount).toHaveBeenCalledWith(account);
  });

  it('sets SignedOut and rethrows when MSAL initialization fails', async () => {
    const initError = new Error('init failed');
    const handleRedirectPromise = vi.fn();
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockRejectedValue(initError),
        handleRedirectPromise,
      } as never,
      ['User.Read']
    );

    await expect(provider.initialize()).rejects.toBe(initError);

    expect(provider.getState()).toBe('SignedOut');
    expect(handleRedirectPromise).not.toHaveBeenCalled();
  });
});

describe('MsalBrowserProvider interaction-required detection', () => {
  it('redirects for an interaction-required error from a different copy of MSAL', async () => {
    // Simulates the app and this library resolving separate copies of @azure/msal-browser,
    // where an `instanceof` check against our copy of the class would fail.
    class InteractionRequiredAuthError extends Error {
      constructor(message: string) {
        super(message);
        this.name = 'InteractionRequiredAuthError';
      }
    }

    const account = { homeAccountId: 'home-account-id' };
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);
    const provider = new MsalBrowserProvider(
      {
        getActiveAccount: vi.fn().mockReturnValue(account),
        acquireTokenSilent: vi
          .fn()
          .mockRejectedValue(new InteractionRequiredAuthError('interaction_required')),
        acquireTokenRedirect,
      } as never,
      ['User.Read']
    );

    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(RedirectInProgressError);
    expect(acquireTokenRedirect).toHaveBeenCalledWith({ scopes: ['User.Read'], account });
  });
});

describe('MsalBrowserProvider.getAccountId', () => {
  it('returns the home account ID of the active account once signed in', async () => {
    const account = { homeAccountId: 'home-account-id' };
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: vi.fn().mockReturnValue(account),
        getAllAccounts: vi.fn().mockReturnValue([account]),
        setActiveAccount: vi.fn(),
      } as never,
      ['User.Read']
    );

    expect(provider.getAccountId()).toBeNull();

    await provider.initialize();

    expect(provider.getAccountId()).toBe('home-account-id');
  });

  it('returns null when MSAL still has a cached account but initialization failed', async () => {
    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockRejectedValue(new Error('init failed')),
        getActiveAccount: vi.fn().mockReturnValue({ homeAccountId: 'home-account-id' }),
      } as never,
      ['User.Read']
    );

    await expect(provider.initialize()).rejects.toThrow('init failed');

    expect(provider.getState()).toBe('SignedOut');
    expect(provider.getAccountId()).toBeNull();
  });

  it('returns null when no account is signed in', () => {
    const provider = new MsalBrowserProvider(
      { getActiveAccount: vi.fn().mockReturnValue(null) } as never,
      ['User.Read']
    );

    expect(provider.getAccountId()).toBeNull();
  });
});

describe('MsalBrowserProvider active account changes', () => {
  it('notifies listeners and reports the new account when MSAL switches the active account', async () => {
    const accountA = { homeAccountId: 'account-a' };
    const accountB = { homeAccountId: 'account-b' };
    let activeAccount: { homeAccountId: string } | null = accountA;
    let eventCallback: (event: { eventType: string }) => void = () => undefined;

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: () => activeAccount,
        getAllAccounts: () => [accountA, accountB],
        setActiveAccount: vi.fn(),
        addEventCallback: (callback: (event: { eventType: string }) => void) => {
          eventCallback = callback;
          return 'callback-id';
        },
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    expect(provider.getAccountId()).toBe('account-a');

    const listener = vi.fn();
    provider.onStateChanged(listener);

    eventCallback({ eventType: 'msal:loginSuccess' });
    expect(listener).not.toHaveBeenCalled();

    activeAccount = accountB;
    eventCallback({ eventType: 'msal:activeAccountChanged' });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(provider.getAccountId()).toBe('account-b');
    expect(provider.getState()).toBe('SignedIn');
  });

  it('signs out and drops the previous account when MSAL clears the active account', async () => {
    const accountA = { homeAccountId: 'account-a' };
    let activeAccount: { homeAccountId: string } | null = accountA;
    let eventCallback: (event: { eventType: string }) => void = () => undefined;

    const provider = new MsalBrowserProvider(
      {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getActiveAccount: () => activeAccount,
        getAllAccounts: () => [accountA],
        setActiveAccount: vi.fn(),
        addEventCallback: (callback: (event: { eventType: string }) => void) => {
          eventCallback = callback;
          return 'callback-id';
        },
      } as never,
      ['User.Read']
    );

    await provider.initialize();
    expect(provider.getState()).toBe('SignedIn');

    activeAccount = null;
    eventCallback({ eventType: 'msal:activeAccountChanged' });

    expect(provider.getState()).toBe('SignedOut');
    expect(provider.getAccountId()).toBeNull();
    await expect(provider.getAccessToken()).rejects.toThrow('No active account');

    activeAccount = accountA;
    eventCallback({ eventType: 'msal:activeAccountChanged' });

    expect(provider.getState()).toBe('SignedIn');
    expect(provider.getAccountId()).toBe('account-a');
  });
});

describe('MsalBrowserProvider interactive redirect', () => {
  const account = { homeAccountId: 'home-account-id' };

  const createInteractionRequiredProvider = (
    acquireTokenRedirect: ReturnType<typeof vi.fn>,
    options?: ConstructorParameters<typeof MsalBrowserProvider>[2]
  ) =>
    new MsalBrowserProvider(
      {
        getActiveAccount: vi.fn().mockReturnValue(account),
        acquireTokenSilent: vi
          .fn()
          .mockRejectedValue(new InteractionRequiredAuthError('interaction_required')),
        acquireTokenRedirect,
      } as never,
      ['User.Read'],
      options
    );

  it('starts a single redirect when several token requests need interaction at once', async () => {
    let finishRedirect: () => void = () => undefined;
    const acquireTokenRedirect = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishRedirect = resolve;
        })
    );
    const provider = createInteractionRequiredProvider(acquireTokenRedirect);

    const requests = [
      provider.getAccessToken(),
      provider.getAccessToken(['Presence.Read']),
      provider.getAccessToken(),
    ].map((request) => request.catch((error: unknown) => error));

    await vi.waitFor(() => expect(acquireTokenRedirect).toHaveBeenCalled());
    finishRedirect();

    const errors = await Promise.all(requests);
    expect(errors.every((error) => error instanceof RedirectInProgressError)).toBe(true);
    expect(acquireTokenRedirect).toHaveBeenCalledTimes(1);
  });

  it('treats an interaction in progress as a redirect in progress once it has started a redirect', async () => {
    const interactionInProgress = Object.assign(new Error('busy'), {
      errorCode: 'interaction_in_progress',
    });
    const acquireTokenRedirect = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(interactionInProgress);
    const provider = createInteractionRequiredProvider(acquireTokenRedirect);

    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(RedirectInProgressError);
    // The page has not unloaded yet and another component asks for a token
    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(RedirectInProgressError);
    expect(acquireTokenRedirect).toHaveBeenCalledTimes(2);
  });

  it('rethrows the MSAL error for an interaction in progress that it did not start', async () => {
    // MSAL also raises this error for an interaction that was abandoned, for example
    // with the Back button on the sign-in page
    const interactionInProgress = Object.assign(new Error('busy'), {
      errorCode: 'interaction_in_progress',
    });
    const acquireTokenRedirect = vi.fn().mockRejectedValue(interactionInProgress);
    const provider = createInteractionRequiredProvider(acquireTokenRedirect);

    await expect(provider.getAccessToken()).rejects.toBe(interactionInProgress);
  });

  it('calls onInteractionRequired before redirecting', async () => {
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);
    const onInteractionRequired = vi.fn().mockImplementation(() => {
      expect(acquireTokenRedirect).not.toHaveBeenCalled();
    });
    const provider = createInteractionRequiredProvider(acquireTokenRedirect, { onInteractionRequired });

    await expect(provider.getAccessToken(['Mail.Read'])).rejects.toBeInstanceOf(RedirectInProgressError);

    expect(onInteractionRequired).toHaveBeenCalledWith({
      scopes: ['Mail.Read'],
      error: expect.any(InteractionRequiredAuthError),
    });
    expect(acquireTokenRedirect).toHaveBeenCalledTimes(1);
  });

  it('stays on the page and rethrows the MSAL error when onInteractionRequired returns false', async () => {
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);
    const onInteractionRequired = vi.fn().mockResolvedValue(false);
    const provider = createInteractionRequiredProvider(acquireTokenRedirect, { onInteractionRequired });

    const errors = await Promise.all(
      [provider.getAccessToken(), provider.getAccessToken()].map((request) =>
        request.catch((error: unknown) => error)
      )
    );

    expect(errors.every((error) => error instanceof InteractionRequiredAuthError)).toBe(true);
    expect(onInteractionRequired).toHaveBeenCalledTimes(1);
    expect(acquireTokenRedirect).not.toHaveBeenCalled();
  });

  it('does not ask again after onInteractionRequired returned false, until login is called', async () => {
    const acquireTokenRedirect = vi.fn().mockResolvedValue(undefined);
    const loginRedirect = vi.fn().mockResolvedValue(undefined);
    const onInteractionRequired = vi.fn().mockReturnValue(false);
    const provider = new MsalBrowserProvider(
      {
        getActiveAccount: vi.fn().mockReturnValue(account),
        acquireTokenSilent: vi
          .fn()
          .mockRejectedValue(new InteractionRequiredAuthError('interaction_required')),
        acquireTokenRedirect,
        loginRedirect,
      } as never,
      ['User.Read'],
      { onInteractionRequired }
    );

    // Token requests that follow each other, as a list loading its people in batches does
    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(InteractionRequiredAuthError);
    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(InteractionRequiredAuthError);
    await expect(provider.getAccessToken(['user.read'])).rejects.toBeInstanceOf(
      InteractionRequiredAuthError
    );
    expect(onInteractionRequired).toHaveBeenCalledTimes(1);

    // Other scopes are a different question
    await expect(provider.getAccessToken(['Mail.Read'])).rejects.toBeInstanceOf(
      InteractionRequiredAuthError
    );
    expect(onInteractionRequired).toHaveBeenCalledTimes(2);

    await provider.login();
    onInteractionRequired.mockReturnValue(true);

    await expect(provider.getAccessToken()).rejects.toBeInstanceOf(RedirectInProgressError);
    expect(onInteractionRequired).toHaveBeenCalledTimes(3);
    expect(acquireTokenRedirect).toHaveBeenCalledTimes(1);
  });
});

describe('GraphProvider subscriptions and options', () => {
  it('removes its state handlers from the provider when it unmounts', () => {
    const handlers = new Set<() => void>();
    const provider: IProvider = {
      getAccessToken: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      getState: () => 'SignedIn',
      onStateChanged: (handler) => {
        handlers.add(handler);
      },
      removeStateChangedHandler: (handler) => {
        handlers.delete(handler);
      },
    };

    const { unmount } = renderHook(() => useProviderState(), {
      wrapper: ({ children }) => <GraphProvider provider={provider}>{children}</GraphProvider>,
    });

    expect(handlers.size).toBeGreaterThan(0);

    unmount();

    expect(handlers.size).toBe(0);
  });

  it('keeps the person cache options stable when an equal inline object is passed', () => {
    const provider = new MockProvider({ autoSignIn: true });

    const { result, rerender } = renderHook(() => usePersonCacheOptions(), {
      wrapper: ({ children }) => (
        <GraphProvider provider={provider} personCacheOptions={{ enabled: false, userTtlMs: 1000 }}>
          {children}
        </GraphProvider>
      ),
    });

    const firstOptions = result.current;
    rerender();

    expect(result.current).toBe(firstOptions);
    expect(result.current).toMatchObject({ enabled: false, userTtlMs: 1000 });
  });
});

describe('MockProvider current user', () => {
  it('uses mockUserId to choose who "me" resolves to', async () => {
    const provider = new MockProvider({ autoSignIn: true, mockUserId: 'alexw@contoso.com' });

    const me = await provider.getPersonData({ identifier: 'me', fetchPresence: false, fetchPhoto: false });
    const unspecified = await provider.getPersonData({ fetchPresence: false, fetchPhoto: false });

    expect(me.user?.displayName).toBe('Alex Wilber');
    expect(unspecified.user?.displayName).toBe('Alex Wilber');
  });

  it('falls back to the first mock person for an unknown mockUserId', async () => {
    const provider = new MockProvider({ autoSignIn: true, mockUserId: 'nobody@contoso.com' });

    const me = await provider.getPersonData({ identifier: 'me', fetchPresence: false, fetchPhoto: false });

    expect(me.user?.displayName).toBe('Adele Vance');
  });
});
