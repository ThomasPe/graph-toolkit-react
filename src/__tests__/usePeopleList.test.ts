import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { usePeopleList } from '../hooks/usePeopleList';
import { useGraphClient } from '../hooks/useGraphClient';
import { useProvider, useProviderState } from '../providers/ProviderContext';
import type { IProvider } from '../providers/IProvider';
import type { IPersonDataProvider } from '../providers/IPersonDataProvider';

type GraphUsersResponse = {
  value: Array<{
    id: string;
    givenName?: string | null;
    surname?: string | null;
    displayName: string;
    mail?: string | null;
    userPrincipalName?: string | null;
    jobTitle?: string | null;
    department?: string | null;
  }>;
};

vi.mock('../hooks/useGraphClient', () => ({
  useGraphClient: vi.fn(),
}));

vi.mock('../providers/ProviderContext', () => ({
  useProvider: vi.fn(),
  useProviderState: vi.fn(),
  useProviderAccountId: vi.fn(() => null),
  // Caching is off so every test starts without data from a previous one
  usePersonCacheOptions: vi.fn(() => DISABLED_PERSON_CACHE_OPTIONS),
}));

const DISABLED_PERSON_CACHE_OPTIONS = vi.hoisted(() => ({
  enabled: false,
  userTtlMs: 0,
  photoTtlMs: 0,
  presenceTtlMs: 0,
}));

describe('usePeopleList', () => {
  const mockedUseGraphClient = vi.mocked(useGraphClient);
  const mockedUseProvider = vi.mocked(useProvider);
  const mockedUseProviderState = vi.mocked(useProviderState);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseGraphClient.mockReturnValue(null);
    mockedUseProvider.mockReturnValue(null);
    mockedUseProviderState.mockReturnValue('SignedIn');
  });

  it('renders supplied people directly without resolving missing photos from Graph', async () => {
    const getPersonData = vi.fn().mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Adele Vance',
        mail: 'adelev@contoso.com',
        userPrincipalName: 'adelev@contoso.com',
        jobTitle: 'Product Manager',
        department: 'Marketing',
      },
      presence: null,
      photoUrl: 'data:image/png;base64,AAAA',
    });

    mockedUseProvider.mockReturnValue({
      getPersonData,
    } as IProvider & IPersonDataProvider as never);

    const { result } = renderHook(() =>
      usePeopleList({
        people: [
          {
            id: 'user-1',
            displayName: 'Adele Vance',
          },
        ],
        showPresence: false,
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(getPersonData).not.toHaveBeenCalled();
    expect(result.current.people).toEqual([
      {
        id: 'user-1',
        displayName: 'Adele Vance',
      },
    ]);
  });

  it('returns loading=true when a new fetch starts after provider state changes', async () => {
    let providerState: 'SignedOut' | 'SignedIn' = 'SignedOut';
    mockedUseProviderState.mockImplementation(() => providerState);
    mockedUseProvider.mockReturnValue({
      getPersonData: vi.fn().mockResolvedValue({
        user: null,
        presence: null,
        photoUrl: null,
      }),
    } as IProvider & IPersonDataProvider as never);

    let resolveGraphResponse: ((value: GraphUsersResponse) => void) | undefined;
    const getMock = vi.fn().mockImplementation(
      () =>
        new Promise<GraphUsersResponse>(resolve => {
          resolveGraphResponse = resolve;
        })
    );
    const topMock = vi.fn().mockReturnValue({ get: getMock });
    const selectMock = vi.fn().mockReturnValue({ top: topMock });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result, rerender } = renderHook(() => usePeopleList());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    providerState = 'SignedIn';
    rerender();
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.loading).toBe(true);
    expect(apiMock).toHaveBeenCalledWith('/users');

    resolveGraphResponse?.({
      value: [
        {
          id: 'user-1',
          displayName: 'Test User',
          mail: 'test.user@contoso.com',
        },
      ],
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
  });

  it('does not refetch userIds when rerendered with the same userIds array reference', async () => {
    const getPersonData = vi.fn().mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Adele Vance',
        mail: 'adelev@contoso.com',
        userPrincipalName: 'adelev@contoso.com',
      },
      presence: null,
      photoUrl: null,
    });

    mockedUseProvider.mockReturnValue({
      getPersonData,
    } as IProvider & IPersonDataProvider as never);

    const userIds = ['user-1'];
    const { result, rerender } = renderHook(
      ({ ids }) => usePeopleList({ userIds: ids }),
      {
        initialProps: { ids: userIds },
      }
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    rerender({ ids: userIds });

    await act(async () => {
      await Promise.resolve();
    });

    expect(getPersonData).toHaveBeenCalledTimes(1);
  });

  it('does not refetch when rerendered with equivalent selectFields values', async () => {
    const getPersonData = vi.fn().mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Adele Vance',
        givenName: 'Adele',
        surname: 'Vance',
        mail: 'adelev@contoso.com',
        userPrincipalName: 'adelev@contoso.com',
      },
      presence: null,
      photoUrl: null,
    });

    mockedUseProvider.mockReturnValue({
      getPersonData,
    } as IProvider & IPersonDataProvider as never);

    const { result, rerender } = renderHook(
      ({ fields }) => usePeopleList({ userIds: ['user-1'], sortBy: 'surname', selectFields: fields }),
      {
        initialProps: { fields: ['givenName', 'surname'] },
      }
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    rerender({ fields: ['givenName', 'surname'] });

    await act(async () => {
      await Promise.resolve();
    });

    expect(getPersonData).toHaveBeenCalledTimes(1);
  });

  it('does not refetch when selectFields contains only default fields', async () => {
    const getPersonData = vi.fn().mockResolvedValue({
      user: {
        id: 'user-1',
        displayName: 'Adele Vance',
        givenName: 'Adele',
        surname: 'Vance',
        mail: 'adelev@contoso.com',
        userPrincipalName: 'adelev@contoso.com',
      },
      presence: null,
      photoUrl: null,
    });

    mockedUseProvider.mockReturnValue({
      getPersonData,
    } as IProvider & IPersonDataProvider as never);

    const { result, rerender } = renderHook(
      ({ fields }: { fields?: string[] }) => usePeopleList({ userIds: ['user-1'], selectFields: fields }),
      { initialProps: { fields: undefined } }
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    // Re-render with default fields explicitly listed — should not trigger a new fetch
    rerender({ fields: ['displayName', 'mail', 'id'] });

    await act(async () => {
      await Promise.resolve();
    });

    expect(getPersonData).toHaveBeenCalledTimes(1);
  });

  it('sorts resolved userIds by surname and forwards normalized custom fields to the provider', async () => {
    const directory = new Map([
      ['user-3', { id: 'user-3', displayName: 'Charlie Adams', givenName: 'Charlie', surname: 'Adams' }],
      ['user-1', { id: 'user-1', displayName: 'Adele Zane', givenName: 'Adele', surname: 'Zane' }],
      ['user-2', { id: 'user-2', displayName: 'Ben Cooper', givenName: 'Ben', surname: 'Cooper' }],
    ]);

    const getPersonData = vi.fn().mockImplementation(async ({ identifier }) => ({
      user: directory.get(identifier),
      presence: null,
      photoUrl: null,
    }));

    mockedUseProvider.mockReturnValue({
      getPersonData,
    } as IProvider & IPersonDataProvider as never);

    const { result } = renderHook(() =>
      usePeopleList({
        userIds: ['user-3', 'user-1', 'user-2'],
        sortBy: 'surname',
        selectFields: ['  givenName  ', '', 'bad&field', 'surname'],
      })
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.people.map(person => person.id)).toEqual(['user-3', 'user-2', 'user-1']);
    expect(getPersonData).toHaveBeenNthCalledWith(1, {
      identifier: 'user-3',
      fetchPresence: false,
      fetchPhoto: true,
      selectFields: ['givenName', 'surname'],
    });
  });

  it('loads group members from Graph when groupId is provided', async () => {
    mockedUseProvider.mockReturnValue({
      getPersonData: vi.fn().mockResolvedValue({
        user: null,
        presence: null,
        photoUrl: null,
      }),
    } as IProvider & IPersonDataProvider as never);

    const getMock = vi.fn().mockResolvedValue({
      value: [
        {
          id: 'user-1',
          displayName: 'Adele Vance',
          mail: 'adelev@contoso.com',
          userPrincipalName: 'adelev@contoso.com',
          jobTitle: 'Product Manager',
          department: 'Marketing',
        },
      ],
    });
    const topMock = vi.fn().mockReturnValue({ get: getMock });
    const selectMock = vi.fn().mockReturnValue({ top: topMock });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() => usePeopleList({ groupId: 'group#1', maxPeople: 4 }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(apiMock).toHaveBeenCalledWith('/groups/group%231/members/microsoft.graph.user');
    expect(topMock).toHaveBeenCalledWith(4);
    expect(result.current.people).toEqual([
      {
        id: 'user-1',
        givenName: null,
        surname: null,
        displayName: 'Adele Vance',
        mail: 'adelev@contoso.com',
        userPrincipalName: 'adelev@contoso.com',
        jobTitle: 'Product Manager',
        department: 'Marketing',
      },
    ]);
  });

  it('adds the requested sort field to Graph select queries and sorts the result', async () => {
    mockedUseProvider.mockReturnValue({
      getPersonData: vi.fn().mockResolvedValue({
        user: null,
        presence: null,
        photoUrl: null,
      }),
    } as IProvider & IPersonDataProvider as never);

    const getMock = vi.fn().mockResolvedValue({
      value: [
        {
          id: 'user-2',
          givenName: 'Zoe',
          displayName: 'Zoe Hall',
          mail: 'zoe.hall@contoso.com',
        },
        {
          id: 'user-1',
          givenName: 'Adele',
          displayName: 'Adele Vance',
          mail: 'adele.vance@contoso.com',
        },
      ],
    });
    const topMock = vi.fn().mockReturnValue({ get: getMock });
    const selectMock = vi.fn().mockReturnValue({ top: topMock });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() => usePeopleList({ maxPeople: 2, sortBy: 'givenName' }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(selectMock).toHaveBeenCalledWith('id,displayName,mail,userPrincipalName,jobTitle,department,givenName');
    expect(result.current.people.map(person => person.id)).toEqual(['user-1', 'user-2']);
  });

  it('loads default tenant users from Graph when no explicit source is provided', async () => {
    mockedUseProvider.mockReturnValue({
      getPersonData: vi.fn().mockResolvedValue({
        user: null,
        presence: null,
        photoUrl: null,
      }),
    } as IProvider & IPersonDataProvider as never);

    const getMock = vi.fn().mockResolvedValue({
      value: [
        {
          id: 'user-1',
          displayName: 'Unknown Person',
          mail: 'unknown.person@contoso.com',
          userPrincipalName: 'unknown.person@contoso.com',
          jobTitle: 'Designer',
          department: 'Marketing',
        },
      ],
    });
    const topMock = vi.fn().mockReturnValue({ get: getMock });
    const selectMock = vi.fn().mockReturnValue({ top: topMock });
    const apiMock = vi.fn().mockReturnValue({ select: selectMock });

    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() => usePeopleList({ maxPeople: 2 }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(apiMock).toHaveBeenCalledWith('/users');
    expect(result.current.people).toEqual([
      {
        id: 'user-1',
        givenName: null,
        surname: null,
        displayName: 'Unknown Person',
        mail: 'unknown.person@contoso.com',
        userPrincipalName: 'unknown.person@contoso.com',
        jobTitle: 'Designer',
        department: 'Marketing',
      },
    ]);
  });

  /**
   * Build a Graph client whose requests are answered per path. A handler may return the
   * response or throw to simulate a failed request.
   */
  const createGraphClient = (handlers: Record<string, () => unknown>) => {
    const topMock = vi.fn();
    const apiMock = vi.fn((path: string) => {
      const get = vi.fn(async () => {
        const handler = handlers[path];
        if (!handler) {
          throw new Error(`Unexpected Graph request: ${path}`);
        }
        return handler();
      });
      const request = {
        get,
        select: () => request,
        top: (count: number) => {
          topMock(count);
          return request;
        },
      };

      return request;
    });

    return { client: { api: apiMock } as never, apiMock, topMock };
  };

  it('loads only the missing photo and presence for people returned by a list request', async () => {
    mockedUseProvider.mockReturnValue({} as never);
    const { client, apiMock } = createGraphClient({
      '/users': () => ({
        value: [
          { id: 'user-1', displayName: 'Adele Vance' },
          { id: 'user-2', displayName: 'Alex Wilber' },
        ],
      }),
      '/users/user-1/photo/$value': () => 'data:image/png;base64,ONE',
      '/users/user-2/photo/$value': () => 'data:image/png;base64,TWO',
      '/users/user-1/presence': () => ({ availability: 'Available', activity: 'Available' }),
      '/users/user-2/presence': () => ({ availability: 'Busy', activity: 'InACall' }),
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePeopleList({ showPresence: true }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.people).toEqual([
      expect.objectContaining({
        id: 'user-1',
        photoUrl: 'data:image/png;base64,ONE',
        presenceAvailability: 'Available',
      }),
      expect.objectContaining({
        id: 'user-2',
        photoUrl: 'data:image/png;base64,TWO',
        presenceAvailability: 'Busy',
      }),
    ]);

    // The profiles came with the list: they are not requested again one by one
    const requestedPaths = apiMock.mock.calls.map(([path]) => path);
    expect(requestedPaths).not.toContain('/users/user-1');
    expect(requestedPaths).not.toContain('/users/user-2');
    expect(requestedPaths).toHaveLength(5);
  });

  it('limits how many people are loaded at the same time', async () => {
    mockedUseProvider.mockReturnValue({} as never);
    const userIds = Array.from({ length: 20 }, (_, index) => `user-${index}`);
    let activeRequests = 0;
    let maxActiveRequests = 0;

    const apiMock = vi.fn((path: string) => {
      const get = async () => {
        activeRequests += 1;
        maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
        await new Promise(resolve => setTimeout(resolve, 1));
        activeRequests -= 1;

        if (path.endsWith('/photo/$value')) {
          return null;
        }
        return { id: path.replace('/users/', ''), displayName: path };
      };

      return { get, select: () => ({ get }) };
    });
    mockedUseGraphClient.mockReturnValue({ api: apiMock } as never);

    const { result } = renderHook(() => usePeopleList({ userIds }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.people).toHaveLength(20);
    expect(maxActiveRequests).toBeGreaterThan(1);
    expect(maxActiveRequests).toBeLessThanOrEqual(6);
  });

  it('reports an error when none of the requested userIds can be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockedUseProvider.mockReturnValue({} as never);
    const { client } = createGraphClient({
      '/users/user-1': () => {
        throw new Error('Insufficient privileges');
      },
      '/users/user-2': () => {
        throw new Error('Insufficient privileges');
      },
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePeopleList({ userIds: ['user-1', 'user-2'] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.people).toEqual([]);
    expect(result.current.error?.message).toBe('Insufficient privileges');
    warn.mockRestore();
  });

  it('keeps the people that loaded when only some userIds fail', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockedUseProvider.mockReturnValue({} as never);
    const { client } = createGraphClient({
      '/users/user-1': () => ({ id: 'user-1', displayName: 'Adele Vance' }),
      '/users/user-1/photo/$value': () => null,
      '/users/missing': () => {
        throw new Error('Not found');
      },
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePeopleList({ userIds: ['user-1', 'missing'] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.people.map(person => person.id)).toEqual(['user-1']);
    expect(result.current.error).toBeNull();
    warn.mockRestore();
  });

  it.each([
    [5000, 999],
    [-3, 1],
    [2.9, 2],
    [Number.NaN, 10],
  ])('turns maxPeople %s into a valid $top of %s', async (maxPeople, expectedTop) => {
    mockedUseProvider.mockReturnValue({} as never);
    const { client, topMock } = createGraphClient({ '/users': () => ({ value: [] }) });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePeopleList({ maxPeople }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(topMock).toHaveBeenCalledWith(expectedTop);
  });

  it('gives people without any identifier distinct placeholder IDs and does not look them up', async () => {
    mockedUseProvider.mockReturnValue({} as never);
    const { client, apiMock } = createGraphClient({
      '/users': () => ({
        value: [{ displayName: 'First Unknown' }, { displayName: 'Second Unknown' }],
      }),
    });
    mockedUseGraphClient.mockReturnValue(client);

    const { result } = renderHook(() => usePeopleList());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    const ids = result.current.people.map(person => person.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(apiMock.mock.calls.map(([path]) => path)).toEqual(['/users']);
  });
});
