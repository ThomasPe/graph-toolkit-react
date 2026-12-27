/**
 * Hook to load a list of people from Microsoft Graph or a compatible provider
 */

import { useEffect, useMemo, useState } from 'react';
import type { Presence, User } from '@microsoft/microsoft-graph-types';
import { useGraphClient } from './useGraphClient';
import {
  usePersonCacheOptions,
  useProvider,
  useProviderAccountId,
  useProviderState,
} from '../providers/ProviderContext';
import {
  isPeopleSearchProvider,
  isPersonDataProvider,
} from '../providers/IPersonDataProvider';
import type {
  PeoplePerson,
  PeopleSortDirection,
  PeopleSortField,
} from '../components/People/People.types';
import { encodeGraphPathSegment } from '../utils/graph';
import { loadPerson, mapWithConcurrency } from '../utils/personLoader';

const DEFAULT_PEOPLE_SELECT_FIELDS = [
  'id',
  'displayName',
  'mail',
  'userPrincipalName',
  'jobTitle',
  'department',
] as const;
const DEFAULT_PEOPLE_SELECT_FIELD_SET = new Set<string>(DEFAULT_PEOPLE_SELECT_FIELDS);
const DEFAULT_MAX_PEOPLE = 10;
/** Largest page size Microsoft Graph accepts for `$top` on user collections. */
const MAX_GRAPH_PAGE_SIZE = 999;
/** How many people have their photo or presence loaded at the same time. */
const PERSON_LOAD_CONCURRENCY = 6;
const PLACEHOLDER_ID_PREFIX = 'unknown-user';
const VALID_SELECT_FIELD_PATTERN = /^[a-zA-Z0-9_./]+$/;
const DEFAULT_SORT_DIRECTION: PeopleSortDirection = 'asc';

/**
 * Options for the {@link usePeopleList} hook.
 */
export interface UsePeopleListOptions {
  /**
   * Pre-resolved people to render directly.
   */
  people?: PeoplePerson[];
  /**
   * User identifiers to resolve into person entries.
   */
  userIds?: string[];
  /**
   * Additional Graph user fields to request while resolving people.
   */
  selectFields?: string[];
  /**
   * Field used to sort the resolved people collection.
   */
  sortBy?: PeopleSortField;
  /**
   * Direction used when {@link sortBy} is provided.
   */
  sortDirection?: PeopleSortDirection;
  /**
   * Group ID whose direct members should be loaded.
   */
  groupId?: string;
  /**
   * Maximum number of people to load for Graph-backed list queries.
   *
   * Ignored when {@link userIds} or direct {@link people} are provided.
   */
  maxPeople?: number;
  /**
   * Whether presence information should be loaded when supported.
   */
  showPresence?: boolean;
}

/**
 * Result returned by the {@link usePeopleList} hook.
 */
export interface UsePeopleListResult {
  /**
   * The resolved list of people.
   */
  people: PeoplePerson[];
  /**
   * Whether loading is currently in progress.
   */
  loading: boolean;
  /**
   * The most recent list-loading error, if any.
   */
  error: Error | null;
}

/**
 * Map a Graph user to a person entry.
 *
 * @param user - The Graph user
 * @param index - Position in the list, used to keep placeholder IDs unique when Graph
 * returns no identifier for a user
 * @returns The person entry
 */
const mapGraphUser = (user: User, index = 0): PeoplePerson => ({
  id: user.id ?? user.userPrincipalName ?? user.mail ?? `${PLACEHOLDER_ID_PREFIX}-${index}`,
  givenName: user.givenName ?? null,
  surname: user.surname ?? null,
  displayName: user.displayName ?? null,
  mail: user.mail ?? null,
  userPrincipalName: user.userPrincipalName ?? null,
  jobTitle: user.jobTitle ?? null,
  department: user.department ?? null,
});

const mergePresence = (person: PeoplePerson, presence: Presence | null): PeoplePerson => ({
  ...person,
  presenceActivity: presence?.activity ?? null,
  presenceAvailability: presence?.availability ?? null,
});

/**
 * Resolve the best identifier for Graph-backed people where a stable Graph `id` is preferred.
 *
 * @param person - Person data originating from Graph or already enriched with a Graph ID
 * @returns A Graph identifier, preferring `id` over UPN/mail
 */
const resolveIdentifier = (person: Pick<PeoplePerson, 'id' | 'userPrincipalName' | 'mail'>): string | undefined => {
  const identifier = person.id ?? person.userPrincipalName ?? person.mail ?? undefined;

  // A placeholder ID does not exist in Graph, so there is nothing to look up for it
  return identifier?.startsWith(PLACEHOLDER_ID_PREFIX) ? undefined : identifier;
};

/**
 * Turn the requested list size into a value Graph accepts for `$top`.
 *
 * @param maxPeople - Requested maximum, which may be missing, fractional or out of range
 * @returns A whole number between 1 and the Graph page-size limit
 */
const resolveMaxPeople = (maxPeople?: number): number => {
  if (typeof maxPeople !== 'number' || !Number.isFinite(maxPeople)) {
    return DEFAULT_MAX_PEOPLE;
  }

  return Math.min(MAX_GRAPH_PAGE_SIZE, Math.max(1, Math.floor(maxPeople)));
};

const uniqueNonEmpty = (values?: string[]): string[] =>
  Array.from(new Set((values ?? []).map(value => value.trim()).filter(Boolean)));

const toSelectableFields = (fields?: string[]): string[] =>
  Array.from(
    new Set(
      (fields ?? [])
        .map(field => field.trim())
        .filter(field => field.length > 0 && VALID_SELECT_FIELD_PATTERN.test(field))
    )
  );

const buildSelectFields = (selectFields?: string[], sortBy?: PeopleSortField): string[] => {
  const resolvedFields = [...DEFAULT_PEOPLE_SELECT_FIELDS, ...toSelectableFields(selectFields)];

  if (sortBy === 'givenName' || sortBy === 'surname') {
    resolvedFields.push(sortBy);
  }

  return Array.from(new Set(resolvedFields));
};

const getProviderSelectFields = (selectFields: string[]): string[] | undefined => {
  const customFields = selectFields.filter(field => !DEFAULT_PEOPLE_SELECT_FIELD_SET.has(field));

  return customFields.length > 0 ? customFields : undefined;
};

const getSortValue = (person: PeoplePerson, sortBy: PeopleSortField): string => {
  const primary = person[sortBy];

  if (typeof primary === 'string' && primary.trim().length > 0) {
    return primary;
  }

  return person.displayName ?? person.mail ?? person.userPrincipalName ?? person.id;
};

const sortPeople = (
  people: PeoplePerson[],
  sortBy?: PeopleSortField,
  sortDirection: PeopleSortDirection = DEFAULT_SORT_DIRECTION,
): PeoplePerson[] => {
  if (!sortBy) {
    return people;
  }

  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const direction = sortDirection === 'desc' ? -1 : 1;

  return people
    .map((person, index) => ({ person, index }))
    .sort((left, right) => {
      const comparison = collator.compare(
        getSortValue(left.person, sortBy),
        getSortValue(right.person, sortBy)
      );

      if (comparison !== 0) {
        return comparison * direction;
      }

      return left.index - right.index;
    })
    .map(entry => entry.person);
};

/**
 * Hook to load a compact people list for the {@link People} component.
 *
 * Resolution order matches the component inputs:
 * 1. `people` (render directly)
 * 2. `userIds` (resolve each identifier)
 * 3. `groupId` (load direct group members)
 * 4. default tenant directory users (`/users`)
 *
 * @param options - Configuration for how people should be resolved
 * @returns The resolved people, loading state, and any list-level error
 */
export const usePeopleList = (options?: UsePeopleListOptions): UsePeopleListResult => {
  const graphClient = useGraphClient();
  const provider = useProvider();
  const providerState = useProviderState();
  const accountId = useProviderAccountId();
  const personCacheOptions = usePersonCacheOptions();
  const directPeopleKey = JSON.stringify(options?.people ?? null);
  const userIdsKey = JSON.stringify(uniqueNonEmpty(options?.userIds));
  const customSelectFieldsKey = JSON.stringify(
    toSelectableFields(options?.selectFields).filter(f => !DEFAULT_PEOPLE_SELECT_FIELD_SET.has(f))
  );
  const directPeople = useMemo<PeoplePerson[] | undefined>(() => {
    if (directPeopleKey === 'null') {
      return undefined;
    }

    return JSON.parse(directPeopleKey) as PeoplePerson[];
  }, [directPeopleKey]);
  const userIds = useMemo<string[]>(() => JSON.parse(userIdsKey) as string[], [userIdsKey]);
  const customSelectFields = useMemo<string[]>(
    () => JSON.parse(customSelectFieldsKey) as string[],
    [customSelectFieldsKey]
  );
  const selectFields = useMemo(
    () => buildSelectFields(customSelectFields, options?.sortBy),
    [customSelectFields, options?.sortBy]
  );
  const providerSelectFields = useMemo(() => getProviderSelectFields(selectFields), [selectFields]);
  const groupId = useMemo(() => options?.groupId?.trim(), [options?.groupId]);
  const maxPeople = resolveMaxPeople(options?.maxPeople);
  const showPresence = options?.showPresence ?? false;
  const sortBy = options?.sortBy;
  const sortDirection = options?.sortDirection ?? DEFAULT_SORT_DIRECTION;

  const [state, setState] = useState<UsePeopleListResult>({
    people: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    // Lets the shared loader skip requests it has not sent yet once this list is gone
    const abortController = new AbortController();

    const loadPersonByIdentifier = async (identifier: string): Promise<PeoplePerson | null> => {
      if (isPersonDataProvider(provider)) {
        const response = await provider.getPersonData({
          identifier,
          fetchPresence: showPresence,
          fetchPhoto: true,
          selectFields: providerSelectFields,
        });

        if (!response.user) {
          return null;
        }

        return {
          ...mapGraphUser(response.user),
          photoUrl: response.photoUrl,
          presenceActivity: response.presence?.activity ?? null,
          presenceAvailability: response.presence?.availability ?? null,
        };
      }

      if (providerState !== 'SignedIn' || !graphClient) {
        return null;
      }

      const loaded = await loadPerson({
        graphClient,
        provider,
        accountId,
        identifier,
        cacheOptions: personCacheOptions,
        selectFields,
        fetchPresence: showPresence,
        fetchPhoto: true,
        signal: abortController.signal,
      });

      if (!loaded.user) {
        return null;
      }

      return {
        ...mapGraphUser(loaded.user),
        photoUrl: loaded.photoUrl,
        presenceActivity: loaded.presence?.activity ?? null,
        presenceAvailability: loaded.presence?.availability ?? null,
      };
    };

    /**
     * Load only what a person from a list response is still missing. The profile came
     * with the list, so it is not requested again.
     */
    const loadMissingDetails = async (
      identifier: string,
      fetchPresence: boolean,
      fetchPhoto: boolean
    ): Promise<Pick<PeoplePerson, 'photoUrl' | 'presenceActivity' | 'presenceAvailability'> | null> => {
      if (isPersonDataProvider(provider)) {
        return loadPersonByIdentifier(identifier);
      }

      if (providerState !== 'SignedIn' || !graphClient) {
        return null;
      }

      const loaded = await loadPerson({
        graphClient,
        provider,
        accountId,
        identifier,
        cacheOptions: personCacheOptions,
        fetchUser: false,
        fetchPresence,
        fetchPhoto,
        signal: abortController.signal,
      });

      return {
        photoUrl: loaded.photoUrl,
        presenceActivity: loaded.presence?.activity ?? null,
        presenceAvailability: loaded.presence?.availability ?? null,
      };
    };

    const enrichResolvedPeople = async (people: PeoplePerson[]): Promise<PeoplePerson[]> => {
      const enriched = await mapWithConcurrency(people, PERSON_LOAD_CONCURRENCY, async person => {
        const identifier = resolveIdentifier(person);

        // People still queued when the list goes away are not looked up any more
        if (!identifier || cancelled) {
          return showPresence ? mergePresence(person, null) : person;
        }

        const shouldFetchPresence = showPresence && !person.presenceAvailability && !person.presenceActivity;
        const shouldFetchPhoto = !person.photoUrl;

        if (!shouldFetchPresence && !shouldFetchPhoto) {
          return person;
        }

        try {
          const loaded = await loadMissingDetails(identifier, shouldFetchPresence, shouldFetchPhoto);
          if (!loaded) {
            return person;
          }

          return {
            ...person,
            photoUrl: person.photoUrl ?? loaded.photoUrl,
            presenceActivity: person.presenceActivity ?? loaded.presenceActivity,
            presenceAvailability: person.presenceAvailability ?? loaded.presenceAvailability,
          };
        } catch {
          return person;
        }
      });

      return enriched.filter((person): person is PeoplePerson => Boolean(person.id));
    };

    const load = async () => {
      if (!cancelled) {
        setState(previous => ({ ...previous, loading: true, error: null }));
      }

      if (directPeople) {
        if (!cancelled) {
          setState({ people: sortPeople(directPeople, sortBy, sortDirection), loading: false, error: null });
        }
        return;
      }

      if (userIds.length > 0) {
        const results = await mapWithConcurrency(
          userIds,
          PERSON_LOAD_CONCURRENCY,
          async (identifier): Promise<{ person: PeoplePerson | null; error?: unknown }> => {
            // People still queued when the list goes away are not loaded any more
            if (cancelled) {
              return { person: null };
            }

            try {
              return { person: await loadPersonByIdentifier(identifier) };
            } catch (error) {
              return { person: null, error };
            }
          }
        );
        const nextPeople = results.flatMap(result => (result.person ? [result.person] : []));
        const failures = results.filter(result => result.error !== undefined);

        for (const failure of failures) {
          console.warn('Failed to load person:', failure.error);
        }

        // People that could be loaded are still shown. The error is only reported when
        // nobody could be loaded, so a total failure is not mistaken for an empty list.
        const error =
          nextPeople.length === 0 && failures.length > 0
            ? failures[0].error instanceof Error
              ? failures[0].error
              : new Error('Failed to load people.')
            : null;

        if (!cancelled) {
          setState({ people: sortPeople(nextPeople, sortBy, sortDirection), loading: false, error });
        }
        return;
      }

      if (!isPeopleSearchProvider(provider) && providerState !== 'SignedIn') {
        if (!cancelled) {
          setState({ people: [], loading: false, error: null });
        }
        return;
      }

      try {
        let nextPeople: PeoplePerson[] = [];

        if (groupId) {
          if (graphClient && providerState === 'SignedIn') {
            const response = (await graphClient
              .api(`/groups/${encodeGraphPathSegment(groupId)}/members/microsoft.graph.user`)
              .select(selectFields.join(','))
              .top(maxPeople)
              .get()) as { value?: User[] };
            nextPeople = (response.value ?? []).map((user, index) => mapGraphUser(user, index));
          }
        } else if (isPeopleSearchProvider(provider)) {
          nextPeople = (await provider.searchPeople('', maxPeople)).map(person => ({
            ...person,
            presenceActivity: null,
            presenceAvailability: null,
          }));
        } else if (graphClient && providerState === 'SignedIn') {
          const response = (await graphClient
            .api('/users')
            .select(selectFields.join(','))
            .top(maxPeople)
            .get()) as { value?: User[] };
          nextPeople = (response.value ?? []).map((user, index) => mapGraphUser(user, index));
        }

        if (showPresence || nextPeople.some(person => !person.photoUrl)) {
          nextPeople = await enrichResolvedPeople(nextPeople);
        }

        if (!cancelled) {
          setState({ people: sortPeople(nextPeople, sortBy, sortDirection), loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setState({ people: [], loading: false, error: error as Error });
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [
    accountId,
    directPeople,
    directPeopleKey,
    graphClient,
    groupId,
    maxPeople,
    personCacheOptions,
    provider,
    providerSelectFields,
    providerState,
    selectFields,
    showPresence,
    sortBy,
    sortDirection,
    userIds,
  ]);

  return state;
};
