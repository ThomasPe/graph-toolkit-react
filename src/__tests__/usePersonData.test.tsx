import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { User, Presence } from '@microsoft/microsoft-graph-types';
import { usePersonData } from '../hooks/usePersonData';
import { useGraphClient } from '../hooks/useGraphClient';
import {
  usePersonCacheOptions,
  useProvider,
  useProviderAccountId,
  useProviderState,
} from '../providers/ProviderContext';
import * as personCache from '../utils/personCache';
import { IProvider } from '../providers/IProvider';
import { IPersonDataProvider } from '../providers/IPersonDataProvider';

vi.mock('../hooks/useGraphClient', () => ({
  useGraphClient: vi.fn(),
}));

vi.mock('../providers/ProviderContext', () => ({
  useProvider: vi.fn(),
  useProviderState: vi.fn(),
  useProviderAccountId: vi.fn(() => null),
  usePersonCacheOptions: vi.fn(),
}));

vi.mock('../utils/personCache', async () => ({
  USER_CACHE_TTL_MS: 60 * 60 * 1000,
  PHOTO_CACHE_TTL_MS: 60 * 60 * 1000,
  PRESENCE_CACHE_TTL_MS: 5 * 60 * 1000,
  getPersonCacheKey: (
    await vi.importActual<typeof import('../utils/personCache')>('../utils/personCache')
  ).getPersonCacheKey,
  getPersonCacheGeneration: vi.fn(() => 0),
  isTimestampFresh: vi.fn((timestamp: number | undefined, ttlMs: number) => {
    if (!timestamp) {
      return false;
    }
    return Date.now() - timestamp < ttlMs;
  }),
  readPersonCache: vi.fn(),
  writePersonCache: vi.fn(),
}));

describe('usePersonData caching', () => {
  const mockedUseGraphClient = vi.mocked(useGraphClient);
  const mockedUseProvider = vi.mocked(useProvider);
  const mockedUseProviderState = vi.mocked(useProviderState);
  const mockedUsePersonCacheOptions = vi.mocked(usePersonCacheOptions);
  const mockedUseProviderAccountId = vi.mocked(useProviderAccountId);
  const mockedReadPersonCache = vi.mocked(personCache.readPersonCache);
  const mockedWritePersonCache = vi.mocked(personCache.writePersonCache);
  const mockedGetPersonCacheGeneration = vi.mocked(personCache.getPersonCacheGeneration);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseProvider.mockReturnValue({} as never);
    mockedUseProviderAccountId.mockReturnValue(null);
    mockedGetPersonCacheGeneration.mockReturnValue(0);
    mockedUseProviderState.mockReturnValue('SignedIn');
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: true,
      userTtlMs: 60 * 60 * 1000,
      photoTtlMs: 60 * 60 * 1000,
      presenceTtlMs: 5 * 60 * 1000,
    });
    mockedReadPersonCache.mockResolvedValue(null);
    mockedWritePersonCache.mockResolvedValue();
  });

  it('returns fully cached data without calling Graph', async () => {
    const now = Date.now();
    const cachedUser = {
      id: 'user-1',
      displayName: 'Cached User',
      givenName: 'Cached',
      surname: 'User',
      userPrincipalName: 'cached@contoso.com',
    } as User;

    mockedReadPersonCache.mockResolvedValue({
      user: cachedUser,
      userCachedAt: now,
      presence: {
        id: 'user-1',
        availability: 'Available',
      },
      presenceCachedAt: now,
      photoUrl: 'data:image/png;base64,AAAA',
      photoCachedAt: now,
    });

    const apiMock = vi.fn();
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: true,
        fetchPhoto: true,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.displayName).toBe('Cached User');
    expect(result.current.presence?.availability).toBe('Available');
    expect(result.current.photoUrl).toBe('data:image/png;base64,AAAA');
    expect(apiMock).not.toHaveBeenCalled();
    expect(mockedWritePersonCache).not.toHaveBeenCalled();
  });

  it('does not persist the current user when the provider exposes no account', async () => {
    const selectMock = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ id: 'user-1', displayName: 'Signed In User' }),
    });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() => usePersonData({ userId: 'me', fetchPhoto: false }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.displayName).toBe('Signed In User');
    expect(apiMock).toHaveBeenCalledWith('/me');
    expect(mockedReadPersonCache).not.toHaveBeenCalled();
    expect(mockedWritePersonCache).not.toHaveBeenCalled();
  });

  it('scopes cached data for the current user to the signed-in account', async () => {
    let accountId = 'account-a';
    mockedUseProvider.mockReturnValue({ getAccountId: () => accountId } as never);
    mockedUseProviderAccountId.mockImplementation(() => accountId);

    const getMock = vi.fn().mockResolvedValue({ id: 'user-1', displayName: 'Signed In User' });
    mockedUseGraphClient.mockReturnValue({
      api: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ get: getMock }) }),
    } as never);

    const { result, rerender } = renderHook(() => usePersonData({ userId: 'me', fetchPhoto: false }));
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const keyForAccountA = mockedReadPersonCache.mock.calls[0][0];
    expect(keyForAccountA).toContain('account-a');
    expect(mockedWritePersonCache).toHaveBeenCalledWith(keyForAccountA, expect.anything(), 0);

    // The app switches the active account while the provider stays signed in
    getMock.mockResolvedValue({ id: 'user-2', displayName: 'Other Signed In User' });
    accountId = 'account-b';
    rerender();

    // The previous account's data is dropped immediately, before the reload finishes
    expect(result.current.user).toBeNull();
    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(mockedReadPersonCache).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const keyForAccountB = mockedReadPersonCache.mock.calls[1][0];
    expect(keyForAccountB).toContain('account-b');
    expect(keyForAccountB).not.toBe(keyForAccountA);
    expect(getMock).toHaveBeenCalledTimes(2);
    expect(result.current.user?.displayName).toBe('Other Signed In User');
  });

  it('does not write to the cache when the cache was cleared while loading', async () => {
    let resolveUser: (user: User) => void = () => undefined;
    const getMock = vi.fn().mockReturnValue(
      new Promise<User>((resolve) => {
        resolveUser = resolve;
      })
    );
    mockedUseGraphClient.mockReturnValue({
      api: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ get: getMock }) }),
    } as never);

    const { result } = renderHook(() => usePersonData({ userId: 'user-1', fetchPhoto: false }));
    await waitFor(() => {
      expect(getMock).toHaveBeenCalledTimes(1);
    });

    // Sign-out clears the cache (and bumps its generation) before the request returns
    mockedGetPersonCacheGeneration.mockReturnValue(1);
    resolveUser({ id: 'user-1', displayName: 'Previous Session User' } as User);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(mockedWritePersonCache).not.toHaveBeenCalled();
  });

  it('does not write to the cache when the provider signed out or switched account while loading', async () => {
    let providerState = 'SignedIn';
    let providerAccountId = 'account-a';
    mockedUseProvider.mockReturnValue({
      getState: () => providerState,
      getAccountId: () => providerAccountId,
    } as never);
    mockedUseProviderAccountId.mockReturnValue('account-a');

    const pending: Array<(user: User) => void> = [];
    const getMock = vi.fn().mockImplementation(
      () =>
        new Promise<User>((resolve) => {
          pending.push(resolve);
        })
    );
    mockedUseGraphClient.mockReturnValue({
      api: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ get: getMock }) }),
    } as never);

    const signedOut = renderHook(() => usePersonData({ userId: 'user-1', fetchPhoto: false }));
    await waitFor(() => {
      expect(pending).toHaveLength(1);
    });
    providerState = 'SignedOut';
    pending[0]({ id: 'user-1', displayName: 'User One' } as User);
    await waitFor(() => {
      expect(signedOut.result.current.loading).toBe(false);
    });
    signedOut.unmount();

    providerState = 'SignedIn';
    const switched = renderHook(() => usePersonData({ userId: 'user-2', fetchPhoto: false }));
    await waitFor(() => {
      expect(pending).toHaveLength(2);
    });
    providerAccountId = 'account-b';
    pending[1]({ id: 'user-2', displayName: 'User Two' } as User);
    await waitFor(() => {
      expect(switched.result.current.loading).toBe(false);
    });

    expect(mockedWritePersonCache).not.toHaveBeenCalled();
  });

  it('refreshes a cached user that predates the default name-part selection', async () => {
    const now = Date.now();
    const selectMock = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({
        id: 'user-1',
        displayName: 'Adele Vance Displayname',
        givenName: 'Adele',
        surname: 'Vance',
      }),
    });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);
    mockedReadPersonCache.mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Adele Vance Displayname',
      } as User,
      userCachedAt: now,
    });

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: false,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(apiMock).toHaveBeenCalledWith('/users/user-1');
    expect(result.current.user).toMatchObject({
      givenName: 'Adele',
      surname: 'Vance',
    });
    expect(mockedWritePersonCache).toHaveBeenCalledWith(
      'person::user-1',
      expect.objectContaining({
        user: expect.objectContaining({
          givenName: 'Adele',
          surname: 'Vance',
        }),
      }),
      0
    );
  });

  it('reuses cached user and refreshes stale presence only', async () => {
    const now = Date.now();
    const stale = now - 10 * 60 * 1000;
    const cachedUser = {
      id: 'user-1',
      displayName: 'Cached User',
      givenName: 'Cached',
      surname: 'User',
      userPrincipalName: 'cached@contoso.com',
    } as User;

    mockedReadPersonCache.mockResolvedValue({
      user: cachedUser,
      userCachedAt: now,
      presence: {
        id: 'user-1',
        availability: 'Offline',
      },
      presenceCachedAt: stale,
    });

    const presenceGetMock = vi.fn().mockResolvedValue({
      id: 'user-1',
      availability: 'Available',
    });

    const apiMock = vi.fn((path: string) => {
      if (path === '/users/user-1/presence') {
        return {
          get: presenceGetMock,
        };
      }

      return {
        select: () => ({
          get: vi.fn(),
        }),
      };
    });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: true,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.displayName).toBe('Cached User');
    expect(result.current.presence?.availability).toBe('Available');
    expect(apiMock).toHaveBeenCalledWith('/users/user-1/presence');
    expect(apiMock).not.toHaveBeenCalledWith('/users/user-1');
    expect(mockedWritePersonCache).toHaveBeenCalledTimes(1);
  });

  it('normalizes selectFields by trimming whitespace, filtering empties and invalid characters', async () => {
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: false,
      userTtlMs: 60 * 60 * 1000,
      photoTtlMs: 60 * 60 * 1000,
      presenceTtlMs: 5 * 60 * 1000,
    });

    const selectMock = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({
        id: 'user-1',
        displayName: 'Graph User',
        userPrincipalName: 'graph@contoso.com',
      }),
    });

    const apiMock = vi.fn().mockReturnValue({ select: selectMock });
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: false,
        fetchPhoto: false,
        // '  department  ' -> trimmed (already in defaults), '' -> filtered, 'bad&field' -> filtered, 'mobilePhone' -> valid
        selectFields: ['  department  ', '', 'bad&field', '$inject', 'mobilePhone'],
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const selectArg: string = selectMock.mock.calls[0][0];
    const selectedFields = selectArg.split(',');
    // mobilePhone should be included
    expect(selectedFields).toContain('mobilePhone');
    // bad&field and $inject should be excluded
    expect(selectedFields).not.toContain('bad&field');
    expect(selectedFields).not.toContain('$inject');
    // all defaults should still be present
    expect(selectedFields).toContain('id');
    expect(selectedFields).toContain('displayName');
    expect(selectedFields).toContain('givenName');
    expect(selectedFields).toContain('surname');
    // no empty strings in select
    expect(selectedFields.every((f) => f.length > 0)).toBe(true);
  });

  it('bypasses cache when disabled and fetches from Graph', async () => {
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: false,
      userTtlMs: 60 * 60 * 1000,
      photoTtlMs: 60 * 60 * 1000,
      presenceTtlMs: 5 * 60 * 1000,
    });

    mockedReadPersonCache.mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Should Not Use Cache',
      } as User,
      userCachedAt: Date.now(),
    });

    const userGetMock = vi.fn().mockResolvedValue({
      id: 'user-1',
      displayName: 'Fetched User',
      userPrincipalName: 'fetched@contoso.com',
    });

    const apiMock = vi.fn((path: string) => {
      if (path === '/users/user-1') {
        return {
          select: () => ({
            get: userGetMock,
          }),
        };
      }

      return {
        get: vi.fn().mockResolvedValue(null),
      };
    });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: false,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.displayName).toBe('Fetched User');
    expect(mockedReadPersonCache).not.toHaveBeenCalled();
    expect(mockedWritePersonCache).not.toHaveBeenCalled();
    expect(apiMock).toHaveBeenCalledWith('/users/user-1');
  });

  it('URL-encodes non-id identifiers when fetching a user from Graph', async () => {
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: false,
      userTtlMs: 60 * 60 * 1000,
      photoTtlMs: 60 * 60 * 1000,
      presenceTtlMs: 5 * 60 * 1000,
    });

    const userGetMock = vi.fn().mockResolvedValue({
      id: 'guest-user-id',
      displayName: 'Guest User',
      userPrincipalName: 'guest_user#EXT#@contoso.com',
    });

    const apiMock = vi.fn((path: string) => {
      if (path === '/users/guest_user%23EXT%23%40contoso.com') {
        return {
          select: () => ({
            get: userGetMock,
          }),
        };
      }

      return {
        get: vi.fn().mockResolvedValue(null),
      };
    });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userPrincipalName: 'guest_user#EXT#@contoso.com',
        fetchPresence: false,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(apiMock).toHaveBeenCalledWith('/users/guest_user%23EXT%23%40contoso.com');
  });
});

describe('usePersonData cache accuracy and request volume', () => {
  const mockedUseGraphClient = vi.mocked(useGraphClient);
  const mockedUseProvider = vi.mocked(useProvider);
  const mockedUseProviderState = vi.mocked(useProviderState);
  const mockedUsePersonCacheOptions = vi.mocked(usePersonCacheOptions);
  const mockedUseProviderAccountId = vi.mocked(useProviderAccountId);
  const mockedReadPersonCache = vi.mocked(personCache.readPersonCache);
  const mockedWritePersonCache = vi.mocked(personCache.writePersonCache);
  const mockedGetPersonCacheGeneration = vi.mocked(personCache.getPersonCacheGeneration);

  const HOUR_MS = 60 * 60 * 1000;
  const cachedUser = {
    id: 'user-1',
    displayName: 'Cached User',
    givenName: 'Cached',
    surname: 'User',
  } as User;

  /**
   * Build a Graph client whose requests are answered per path. A handler may return the
   * response or throw to simulate a failed request.
   */
  const createGraphClient = (handlers: Record<string, () => unknown>) => {
    const selectMock = vi.fn();
    const apiMock = vi.fn((path: string) => {
      const get = vi.fn(async () => {
        const handler = handlers[path];
        if (!handler) {
          throw new Error(`Unexpected Graph request: ${path}`);
        }
        return handler();
      });

      return {
        get,
        select: (fields: string) => {
          selectMock(path, fields);
          return { get };
        },
      };
    });

    return { client: { api: apiMock } as never, apiMock, selectMock };
  };

  const graphError = (statusCode: number) => Object.assign(new Error(`HTTP ${statusCode}`), { statusCode });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockedUseProvider.mockReturnValue({} as never);
    mockedUseProviderAccountId.mockReturnValue(null);
    mockedGetPersonCacheGeneration.mockReturnValue(0);
    mockedUseProviderState.mockReturnValue('SignedIn');
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: true,
      userTtlMs: HOUR_MS,
      photoTtlMs: HOUR_MS,
      presenceTtlMs: 5 * 60 * 1000,
    });
    mockedReadPersonCache.mockResolvedValue(null);
    mockedWritePersonCache.mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reloads a cached user that lacks a requested field and keeps the fields it already had', async () => {
    mockedReadPersonCache.mockResolvedValue({
      user: cachedUser,
      userCachedAt: Date.now(),
      userSelectFields: ['id', 'displayName', 'givenName', 'surname', 'jobTitle', 'mail', 'department', 'officeLocation', 'userPrincipalName', 'employeeId'],
    });
    const { client, selectMock } = createGraphClient({
      '/users/user-1': () => ({ ...cachedUser, mobilePhone: '+1 555 0100' }),
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() =>
      usePersonData({ userId: 'user-1', fetchPhoto: false, selectFields: ['mobilePhone'] })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect((result.current.user as User).mobilePhone).toBe('+1 555 0100');
    expect(selectMock).toHaveBeenCalledTimes(1);
    const selectedFields = (selectMock.mock.calls[0][1] as string).split(',');
    expect(selectedFields).toEqual(expect.arrayContaining(['displayName', 'mobilePhone', 'employeeId']));
    expect(mockedWritePersonCache).toHaveBeenCalledWith(
      'person::user-1',
      expect.objectContaining({ userSelectFields: selectedFields }),
      0
    );
  });

  it('serves a cached user that already has every requested field', async () => {
    mockedReadPersonCache.mockResolvedValue({
      user: { ...cachedUser, mobilePhone: '+1 555 0100' } as User,
      userCachedAt: Date.now(),
      userSelectFields: ['id', 'displayName', 'givenName', 'surname', 'jobTitle', 'mail', 'department', 'officeLocation', 'userPrincipalName', 'mobilePhone'],
    });
    const { client, apiMock } = createGraphClient({});
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() =>
      usePersonData({ userId: 'user-1', fetchPhoto: false, selectFields: ['mobilePhone'] })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect((result.current.user as User).mobilePhone).toBe('+1 555 0100');
    expect(apiMock).not.toHaveBeenCalled();
  });

  it('treats a cached user without recorded fields as holding only the default fields', async () => {
    mockedReadPersonCache.mockResolvedValue({ user: cachedUser, userCachedAt: Date.now() });
    const { client, apiMock } = createGraphClient({
      '/users/user-1': () => ({ ...cachedUser, mobilePhone: '+1 555 0100' }),
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result, rerender } = renderHook(
      ({ selectFields }: { selectFields?: string[] }) =>
        usePersonData({ userId: 'user-1', fetchPhoto: false, selectFields }),
      { initialProps: {} }
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(apiMock).not.toHaveBeenCalled();

    rerender({ selectFields: ['mobilePhone'] });

    await waitFor(() => {
      expect((result.current.user as User | null)?.mobilePhone).toBe('+1 555 0100');
    });
  });

  it('caches a missing photo for the full time-to-live', async () => {
    const { client } = createGraphClient({
      '/users/user-1': () => cachedUser,
      '/users/user-1/photo/$value': () => {
        throw graphError(404);
      },
    });
    mockedUseGraphClient.mockReturnValue(client);
    const before = Date.now();

    const { result } = renderHook(() => usePersonData({ userId: 'user-1' }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.photoUrl).toBeNull();
    const entry = mockedWritePersonCache.mock.calls[0][1];
    expect(entry.photoUrl).toBeNull();
    expect(entry.photoCachedAt).toBeGreaterThanOrEqual(before);
  });

  it('retries a photo soon after a throttled request and keeps the last known photo meanwhile', async () => {
    const stale = Date.now() - 2 * HOUR_MS;
    mockedReadPersonCache.mockResolvedValue({
      user: cachedUser,
      userCachedAt: Date.now(),
      photoUrl: 'data:image/png;base64,OLD',
      photoCachedAt: stale,
    });
    const { client } = createGraphClient({
      '/users/user-1/photo/$value': () => {
        throw graphError(429);
      },
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePersonData({ userId: 'user-1' }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.photoUrl).toBe('data:image/png;base64,OLD');

    const entry = mockedWritePersonCache.mock.calls[0][1];
    expect(entry.photoUrl).toBe('data:image/png;base64,OLD');
    // Fresh for about a minute, not for the full hour
    const remainingMs = (entry.photoCachedAt as number) + HOUR_MS - Date.now();
    expect(remainingMs).toBeGreaterThan(0);
    expect(remainingMs).toBeLessThanOrEqual(60_000);
  });

  it('retries presence soon after a network failure instead of caching "no presence"', async () => {
    const presenceTtlMs = 5 * 60 * 1000;
    const { client } = createGraphClient({
      '/users/user-1': () => cachedUser,
      '/users/user-1/presence': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() =>
      usePersonData({ userId: 'user-1', fetchPresence: true, fetchPhoto: false })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user?.displayName).toBe('Cached User');
    expect(result.current.presence).toBeNull();

    const entry = mockedWritePersonCache.mock.calls[0][1];
    const remainingMs = (entry.presenceCachedAt as number) + presenceTtlMs - Date.now();
    expect(remainingMs).toBeGreaterThan(0);
    expect(remainingMs).toBeLessThanOrEqual(60_000);
  });

  it('requests only the photo when fetchUser is false', async () => {
    const { client, apiMock } = createGraphClient({
      '/users/user-1/photo/$value': () => 'data:image/png;base64,NEW',
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePersonData({ userId: 'user-1', fetchUser: false }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.photoUrl).toBe('data:image/png;base64,NEW');
    expect(apiMock.mock.calls.map(([path]) => path)).toEqual(['/users/user-1/photo/$value']);
    expect(mockedWritePersonCache).toHaveBeenCalledWith(
      'person::user-1',
      expect.objectContaining({ photoUrl: 'data:image/png;base64,NEW' }),
      0
    );
  });

  it('makes no requests when disabled', async () => {
    const { client, apiMock } = createGraphClient({});
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePersonData({ userId: 'user-1', enabled: false }));

    expect(result.current).toEqual({
      user: null,
      presence: null,
      photoUrl: null,
      loading: false,
      error: null,
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(apiMock).not.toHaveBeenCalled();
    expect(mockedReadPersonCache).not.toHaveBeenCalled();
  });

  it('shares one set of requests between components that load the same person at once', async () => {
    const provider = {} as never;
    mockedUseProvider.mockReturnValue(provider);
    const { client, apiMock } = createGraphClient({
      '/users/user-1': () => cachedUser,
      '/users/user-1/photo/$value': () => 'data:image/png;base64,NEW',
    });
    mockedUseGraphClient.mockReturnValue(client);

    const first = renderHook(() => usePersonData({ userId: 'user-1' }));
    const second = renderHook(() => usePersonData({ userId: 'USER-1' }));

    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
      expect(second.result.current.loading).toBe(false);
    });

    expect(first.result.current.user?.displayName).toBe('Cached User');
    expect(second.result.current.photoUrl).toBe('data:image/png;base64,NEW');
    expect(apiMock.mock.calls.map(([path]) => path)).toEqual([
      '/users/user-1',
      '/users/user-1/photo/$value',
    ]);
  });

  it('sends no further requests once the component has unmounted', async () => {
    let resolveUser: (user: User) => void = () => undefined;
    const { client, apiMock } = createGraphClient({
      '/users/user-1': () =>
        new Promise<User>((resolve) => {
          resolveUser = resolve;
        }),
      '/users/user-1/presence': () => ({ availability: 'Available', activity: 'Available' }),
      '/users/user-1/photo/$value': () => 'data:image/png;base64,NEW',
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { unmount } = renderHook(() => usePersonData({ userId: 'user-1', fetchPresence: true }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/users/user-1'));

    unmount();
    resolveUser(cachedUser);

    // The profile that was already on its way is still cached for the next component
    await waitFor(() => expect(mockedWritePersonCache).toHaveBeenCalled());
    expect(mockedWritePersonCache.mock.calls[0][1]).toMatchObject({ user: cachedUser });
    expect(apiMock.mock.calls.map(([path]) => path)).toEqual(['/users/user-1']);
  });

  it('keeps loading for a component that still shares the load when another one unmounts', async () => {
    const provider = {} as never;
    mockedUseProvider.mockReturnValue(provider);
    let resolveUser: (user: User) => void = () => undefined;
    const { client, apiMock } = createGraphClient({
      '/users/user-1': () =>
        new Promise<User>((resolve) => {
          resolveUser = resolve;
        }),
      '/users/user-1/photo/$value': () => 'data:image/png;base64,NEW',
    });
    mockedUseGraphClient.mockReturnValue(client);

    const first = renderHook(() => usePersonData({ userId: 'user-1' }));
    const second = renderHook(() => usePersonData({ userId: 'user-1' }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/users/user-1'));

    first.unmount();
    resolveUser(cachedUser);

    await waitFor(() => expect(second.result.current.loading).toBe(false));
    expect(second.result.current.photoUrl).toBe('data:image/png;base64,NEW');
    expect(apiMock.mock.calls.map(([path]) => path)).toEqual([
      '/users/user-1',
      '/users/user-1/photo/$value',
    ]);
  });
});

describe('usePersonData with IPersonDataProvider', () => {
  const mockedUseGraphClient = vi.mocked(useGraphClient);
  const mockedUseProvider = vi.mocked(useProvider);
  const mockedUseProviderState = vi.mocked(useProviderState);
  const mockedUsePersonCacheOptions = vi.mocked(usePersonCacheOptions);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseProviderState.mockReturnValue('SignedIn');
    mockedUsePersonCacheOptions.mockReturnValue({
      enabled: true,
      userTtlMs: 60 * 60 * 1000,
      photoTtlMs: 60 * 60 * 1000,
      presenceTtlMs: 5 * 60 * 1000,
    });
  });

  it('delegates to provider.getPersonData when provider implements IPersonDataProvider', async () => {
    const mockUser: User = {
      id: 'provider-user-1',
      displayName: 'Provider User',
      userPrincipalName: 'provider@contoso.com',
    } as User;

    const mockPresence: Presence = {
      id: 'provider-user-1',
      availability: 'Busy',
      activity: 'InACall',
    } as Presence;

    const getPersonDataMock = vi.fn().mockResolvedValue({
      user: mockUser,
      presence: mockPresence,
      photoUrl: 'data:image/png;base64,MOCK',
    });

    const providerWithData: IProvider & IPersonDataProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
      getPersonData: getPersonDataMock,
    };

    mockedUseProvider.mockReturnValue(providerWithData);
    mockedUseGraphClient.mockReturnValue(null);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'provider-user-1',
        fetchPresence: true,
        fetchPhoto: true,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(getPersonDataMock).toHaveBeenCalledWith({
      identifier: 'provider-user-1',
      fetchPresence: true,
      fetchPhoto: true,
    });
    expect(result.current.user).toEqual(mockUser);
    expect(result.current.presence).toEqual(mockPresence);
    expect(result.current.photoUrl).toBe('data:image/png;base64,MOCK');
    expect(result.current.error).toBeNull();
  });

  it('does not delegate to provider.getPersonData when provider does not implement IPersonDataProvider', async () => {
    const mockedReadPersonCache = vi.mocked(personCache.readPersonCache);
    const mockedWritePersonCache = vi.mocked(personCache.writePersonCache);

    mockedReadPersonCache.mockResolvedValue(null);
    mockedWritePersonCache.mockResolvedValue();

    const provider: IProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
    };

    mockedUseProvider.mockReturnValue(provider);

    const userGetMock = vi.fn().mockResolvedValue({
      id: 'user-1',
      displayName: 'Graph User',
      userPrincipalName: 'graph@contoso.com',
    });

    const apiMock = vi.fn((path: string) => {
      if (path === '/users/user-1') {
        return {
          select: () => ({
            get: userGetMock,
          }),
        };
      }

      return {
        get: vi.fn().mockResolvedValue(null),
      };
    });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: false,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Should fall through to Graph API calls instead of using provider
    expect(apiMock).toHaveBeenCalledWith('/users/user-1');
    expect(result.current.user?.displayName).toBe('Graph User');
  });

  it('uses provider.getPersonData with correct parameters for userPrincipalName', async () => {
    const mockUser: User = {
      id: 'upn-user-1',
      displayName: 'UPN User',
      userPrincipalName: 'upn@contoso.com',
    } as User;

    const getPersonDataMock = vi.fn().mockResolvedValue({
      user: mockUser,
      presence: null,
      photoUrl: null,
    });

    const providerWithData: IProvider & IPersonDataProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
      getPersonData: getPersonDataMock,
    };

    mockedUseProvider.mockReturnValue(providerWithData);
    mockedUseGraphClient.mockReturnValue(null);

    const { result } = renderHook(() =>
      usePersonData({
        userPrincipalName: 'upn@contoso.com',
        fetchPresence: false,
        fetchPhoto: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(getPersonDataMock).toHaveBeenCalledWith({
      identifier: 'upn@contoso.com',
      fetchPresence: false,
      fetchPhoto: false,
    });
    expect(result.current.user).toEqual(mockUser);
  });

  it('forwards normalized selectFields to provider.getPersonData', async () => {
    const mockUser: User = {
      id: 'provider-user-1',
      displayName: 'Provider User',
      userPrincipalName: 'provider@contoso.com',
    } as User;

    const getPersonDataMock = vi.fn().mockResolvedValue({
      user: mockUser,
      presence: null,
      photoUrl: null,
    });

    const providerWithData: IProvider & IPersonDataProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
      getPersonData: getPersonDataMock,
    };

    mockedUseProvider.mockReturnValue(providerWithData);
    mockedUseGraphClient.mockReturnValue(null);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'provider-user-1',
        fetchPresence: false,
        fetchPhoto: false,
        // '  mobilePhone  ' -> trimmed, '' -> filtered, 'bad&field' -> filtered, 'department' -> valid but already in defaults
        selectFields: ['  mobilePhone  ', '', 'bad&field', 'department'],
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(getPersonDataMock).toHaveBeenCalledWith({
      identifier: 'provider-user-1',
      fetchPresence: false,
      fetchPhoto: false,
      // 'department' is in DEFAULT_USER_SELECT_FIELDS so it's not forwarded as a custom field
      selectFields: ['mobilePhone'],
    });
  });

  it('sets error and loading:false when provider.getPersonData rejects', async () => {
    const authError = new Error('Auth error: token expired');

    const getPersonDataMock = vi.fn().mockRejectedValue(authError);

    const providerWithData: IProvider & IPersonDataProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
      getPersonData: getPersonDataMock,
    };

    mockedUseProvider.mockReturnValue(providerWithData);
    mockedUseGraphClient.mockReturnValue(null);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'user-1',
        fetchPresence: true,
        fetchPhoto: true,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.presence).toBeNull();
    expect(result.current.photoUrl).toBeNull();
    expect(result.current.error).toBe(authError);
  });

  it('handles provider.getPersonData returning null values gracefully', async () => {
    const getPersonDataMock = vi.fn().mockResolvedValue({
      user: null,
      presence: null,
      photoUrl: null,
    });

    const providerWithData: IProvider & IPersonDataProvider = {
      getAccessToken: vi.fn().mockResolvedValue('token'),
      login: vi.fn(),
      logout: vi.fn(),
      getState: vi.fn().mockReturnValue('SignedIn'),
      getPersonData: getPersonDataMock,
    };

    mockedUseProvider.mockReturnValue(providerWithData);
    mockedUseGraphClient.mockReturnValue(null);

    const { result } = renderHook(() =>
      usePersonData({
        userId: 'nonexistent',
        fetchPresence: true,
        fetchPhoto: true,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.presence).toBeNull();
    expect(result.current.photoUrl).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
