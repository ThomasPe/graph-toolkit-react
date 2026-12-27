/**
 * Loads a person from Microsoft Graph through the persisted person cache.
 *
 * Shared by the person, people-list and people-picker hooks so they reuse each other's
 * cached data and never request the same person twice at the same time.
 */

import type { Client } from '@microsoft/microsoft-graph-client';
import type { Presence, User } from '@microsoft/microsoft-graph-types';
import type { IProvider } from '../providers/IProvider';
import { encodeGraphPathSegment, photoResponseToDataUrl } from './graph';
import {
  getPersonCacheGeneration,
  getPersonCacheKey,
  isTimestampFresh,
  PersonCacheEntry,
  PersonCacheOptions,
  readPersonCache,
  writePersonCache,
} from './personCache';

/**
 * User fields that are always requested, whatever additional fields a caller asks for.
 */
export const DEFAULT_USER_SELECT_FIELDS: readonly string[] = [
  'id',
  'displayName',
  'givenName',
  'surname',
  'jobTitle',
  'mail',
  'department',
  'officeLocation',
  'userPrincipalName',
];

const VALID_SELECT_FIELD_PATTERN = /^[a-zA-Z0-9_./]+$/;

/** How long a failed photo or presence request is remembered before it is retried. */
const TRANSIENT_FAILURE_RETRY_MS = 60_000;

export interface LoadPersonOptions {
  /**
   * Graph client used for the requests.
   */
  graphClient: Client;
  /**
   * Provider the client belongs to. Used to check that the session the data was loaded
   * for is still current before it is persisted.
   */
  provider: IProvider | null;
  /**
   * Account the data is loaded for, as reported by the provider when loading started.
   */
  accountId: string | null;
  /**
   * User ID, UPN, mail address or `me`.
   */
  identifier: string;
  /**
   * Person cache configuration.
   */
  cacheOptions: PersonCacheOptions;
  /**
   * Additional user fields to request beyond {@link DEFAULT_USER_SELECT_FIELDS}.
   */
  selectFields?: string[];
  /**
   * Whether to load the user profile. Set to `false` when the caller already has it and
   * only needs the photo or presence; `identifier` must then be a user ID, UPN or `me`.
   */
  fetchUser?: boolean;
  /**
   * Whether to load presence.
   */
  fetchPresence: boolean;
  /**
   * Whether to load the profile photo.
   */
  fetchPhoto: boolean;
  /**
   * Called once when the cache cannot answer the request and Graph is about to be
   * queried, so the caller can show a loading state only when there is something to wait for.
   */
  onNetworkLoad?: () => void;
  /**
   * Abort this signal when the result is no longer needed, for example when the
   * component unmounts. Requests that have not been sent yet are then skipped, unless
   * another caller sharing the same load still wants the result. A load that was stopped
   * early resolves with what it had loaded so far.
   */
  signal?: AbortSignal;
}

export interface LoadedPerson {
  user: User | null;
  presence: Presence | null;
  photoUrl: string | null;
}

/**
 * Normalize user-supplied select fields: trim, drop empty and unsafe entries, de-duplicate.
 *
 * @param fields - Raw field names
 * @returns Field names that are safe to place in a `$select` query
 */
export const sanitizeSelectFields = (fields?: readonly string[]): string[] => [
  ...new Set(
    (fields ?? [])
      .map((field) => field.trim())
      .filter((field) => field.length > 0 && VALID_SELECT_FIELD_PATTERN.test(field))
  ),
];

const hasNameParts = (user: User): boolean =>
  Object.prototype.hasOwnProperty.call(user, 'givenName') &&
  Object.prototype.hasOwnProperty.call(user, 'surname');

/**
 * Tell a definitive "there is nothing to load" answer from a failure worth retrying.
 *
 * A 404 (no photo, unknown user) or 403 (permission not granted) will not change by
 * retrying soon. Throttling, server and network errors will.
 *
 * @param error - Error thrown by the Graph client
 * @returns True when the miss can be cached for the full time-to-live
 */
const isDefinitiveMiss = (error: unknown): boolean => {
  const statusCode =
    typeof error === 'object' && error !== null
      ? (error as { statusCode?: unknown }).statusCode
      : undefined;

  return statusCode === 403 || statusCode === 404;
};

/**
 * Timestamp for a value that should only be reused until the next retry, whatever the
 * configured time-to-live is.
 */
const retrySoonTimestamp = (now: number, ttlMs: number): number =>
  now - Math.max(0, ttlMs - TRANSIENT_FAILURE_RETRY_MS);

const mergeFieldNames = (...lists: ReadonlyArray<readonly string[]>): string[] => {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const field of lists.flat()) {
    const key = field.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(field);
    }
  }

  return merged;
};

const loadPersonFromGraph = async (
  options: LoadPersonOptions,
  notifyNetworkLoad: () => void,
  shouldStop: () => boolean
): Promise<LoadedPerson> => {
  const {
    graphClient,
    provider,
    accountId,
    cacheOptions,
    fetchUser = true,
    fetchPresence,
    fetchPhoto,
  } = options;
  const identifier = options.identifier.trim();
  const isCurrentUserQuery = identifier.toLowerCase() === 'me';
  const requestedFields = mergeFieldNames(
    DEFAULT_USER_SELECT_FIELDS,
    sanitizeSelectFields(options.selectFields)
  );

  const cacheKey = cacheOptions.enabled ? getPersonCacheKey(identifier, accountId) : null;
  const cacheGeneration = getPersonCacheGeneration();
  // The loaded data may only be persisted while the session it was loaded for is still
  // current: no sign-out (which clears the cache) and no account switch in the meantime.
  const isSameSession = (): boolean =>
    getPersonCacheGeneration() === cacheGeneration &&
    (provider?.getState?.() ?? 'SignedIn') === 'SignedIn' &&
    (provider?.getAccountId?.() ?? null) === accountId;
  const cached = cacheKey ? await readPersonCache(cacheKey) : null;

  const cachedUser = cached?.user ?? null;
  const isCachedUserCurrent = Boolean(
    cachedUser &&
      hasNameParts(cachedUser) &&
      isTimestampFresh(cached?.userCachedAt, cacheOptions.userTtlMs)
  );
  // Entries written before fields were recorded hold the default fields
  const cachedFields = cached?.userSelectFields ?? DEFAULT_USER_SELECT_FIELDS;
  const cachedFieldKeys = new Set(cachedFields.map((field) => field.toLowerCase()));
  const hasFreshUser =
    isCachedUserCurrent && requestedFields.every((field) => cachedFieldKeys.has(field.toLowerCase()));
  const hasFreshPresence = Boolean(
    cached?.presenceCachedAt &&
      isTimestampFresh(cached.presenceCachedAt, cacheOptions.presenceTtlMs)
  );
  const hasFreshPhoto = Boolean(
    cached?.photoCachedAt && isTimestampFresh(cached.photoCachedAt, cacheOptions.photoTtlMs)
  );

  if (
    (!fetchUser || hasFreshUser) &&
    (!fetchPresence || hasFreshPresence) &&
    (!fetchPhoto || hasFreshPhoto)
  ) {
    return {
      user: fetchUser ? cachedUser : null,
      presence: fetchPresence ? (cached?.presence ?? null) : null,
      photoUrl: fetchPhoto ? (cached?.photoUrl ?? null) : null,
    };
  }

  // Nobody is waiting for the result any more (the cache read above is asynchronous)
  if (shouldStop()) {
    return { user: null, presence: null, photoUrl: null };
  }

  notifyNetworkLoad();

  const now = Date.now();
  const updatedCache: PersonCacheEntry = { ...(cached ?? {}) };
  let didUpdateCache = false;

  let user: User | null = fetchUser && hasFreshUser ? cachedUser : null;

  if (fetchUser && !user) {
    // When the cached user is only missing fields, keep the fields it already has so
    // callers asking for different fields do not keep replacing each other's entry.
    const fieldsToSelect = isCachedUserCurrent
      ? mergeFieldNames(requestedFields, cachedFields)
      : requestedFields;

    user = (await graphClient
      .api(isCurrentUserQuery ? '/me' : `/users/${encodeGraphPathSegment(identifier)}`)
      .select(fieldsToSelect.join(','))
      .get()) as User;

    if (user) {
      updatedCache.user = user;
      updatedCache.userCachedAt = now;
      updatedCache.userSelectFields = fieldsToSelect;
      didUpdateCache = true;
    }
  }

  // Presence and photo are addressed by the resolved user ID when the profile was loaded
  const resourceId = fetchUser ? user?.id : identifier;
  const resourcePath = isCurrentUserQuery
    ? '/me'
    : resourceId
      ? `/users/${encodeGraphPathSegment(resourceId)}`
      : null;

  let presence: Presence | null = null;
  let photoUrl: string | null = null;

  // Before each further request: stop when every caller has gone away meanwhile. What
  // was loaded up to here is still returned and cached below.
  if (fetchPresence) {
    if (hasFreshPresence) {
      presence = cached?.presence ?? null;
    } else if (resourcePath && !shouldStop()) {
      try {
        presence = (await graphClient.api(`${resourcePath}/presence`).get()) as Presence;
        updatedCache.presenceCachedAt = now;
      } catch (error) {
        console.warn('Failed to fetch presence:', error);
        updatedCache.presenceCachedAt = isDefinitiveMiss(error)
          ? now
          : retrySoonTimestamp(now, cacheOptions.presenceTtlMs);
      }

      updatedCache.presence = presence;
      didUpdateCache = true;
    }
  }

  if (fetchPhoto) {
    if (hasFreshPhoto) {
      photoUrl = cached?.photoUrl ?? null;
    } else if (resourcePath && !shouldStop()) {
      try {
        const photoResponse: unknown = await graphClient.api(`${resourcePath}/photo/$value`).get();
        photoUrl = await photoResponseToDataUrl(photoResponse);
        updatedCache.photoCachedAt = now;
      } catch (error) {
        console.warn('Failed to fetch photo:', error);

        if (isDefinitiveMiss(error)) {
          updatedCache.photoCachedAt = now;
        } else {
          // Keep showing the last known photo and try again soon
          photoUrl = cached?.photoUrl ?? null;
          updatedCache.photoCachedAt = retrySoonTimestamp(now, cacheOptions.photoTtlMs);
        }
      }

      updatedCache.photoUrl = photoUrl;
      didUpdateCache = true;
    }
  }

  if (cacheKey && didUpdateCache && isSameSession()) {
    await writePersonCache(cacheKey, updatedCache, cacheGeneration);
  }

  return { user, presence, photoUrl };
};

interface PendingLoad {
  promise: Promise<LoadedPerson>;
  isLoadingFromNetwork: boolean;
  networkLoadListeners: Array<() => void>;
  /** One entry per caller; `undefined` for a caller that cannot cancel. */
  callerSignals: Array<AbortSignal | undefined>;
}

const isStillWanted = (entry: PendingLoad): boolean =>
  entry.callerSignals.some((signal) => !signal?.aborted);

const pendingLoads = new WeakMap<object, Map<string, PendingLoad>>();
const NO_PROVIDER_KEY = {};

/**
 * Load a person's profile, presence and photo from Microsoft Graph.
 *
 * Fresh cached values are reused and only the missing or stale parts are requested.
 * Identical loads that overlap in time share one set of requests. When every caller of a
 * load has aborted its `signal`, the requests that were not sent yet are skipped.
 *
 * @param options - What to load and for which account
 * @returns The loaded data; parts that were not requested are `null`
 * @throws When the user profile cannot be loaded. Photo and presence failures are not
 * thrown: they resolve to `null` (or the last known photo).
 */
export const loadPerson = (options: LoadPersonOptions): Promise<LoadedPerson> => {
  const providerKey = options.provider ?? NO_PROVIDER_KEY;
  let providerLoads = pendingLoads.get(providerKey);

  if (!providerLoads) {
    providerLoads = new Map();
    pendingLoads.set(providerKey, providerLoads);
  }

  const { cacheOptions } = options;
  const loadKey = JSON.stringify([
    getPersonCacheGeneration(),
    options.accountId,
    options.identifier.trim().toLowerCase(),
    sanitizeSelectFields(options.selectFields)
      .map((field) => field.toLowerCase())
      .sort(),
    options.fetchUser ?? true,
    options.fetchPresence,
    options.fetchPhoto,
    [cacheOptions.enabled, cacheOptions.userTtlMs, cacheOptions.photoTtlMs, cacheOptions.presenceTtlMs],
  ]);

  const pending = providerLoads.get(loadKey);
  if (pending) {
    pending.callerSignals.push(options.signal);

    if (options.onNetworkLoad) {
      if (pending.isLoadingFromNetwork) {
        options.onNetworkLoad();
      } else {
        pending.networkLoadListeners.push(options.onNetworkLoad);
      }
    }

    return pending.promise;
  }

  const loads = providerLoads;
  const entry: PendingLoad = {
    // Replaced below; the load cannot notify before its first await has completed
    promise: undefined as unknown as Promise<LoadedPerson>,
    isLoadingFromNetwork: false,
    networkLoadListeners: options.onNetworkLoad ? [options.onNetworkLoad] : [],
    callerSignals: [options.signal],
  };

  const forget = () => {
    if (loads.get(loadKey) === entry) {
      loads.delete(loadKey);
    }
  };

  entry.promise = loadPersonFromGraph(
    options,
    () => {
      entry.isLoadingFromNetwork = true;
      for (const listener of entry.networkLoadListeners.splice(0)) {
        listener();
      }
    },
    () => {
      if (isStillWanted(entry)) {
        return false;
      }

      // The load ends incomplete, so a caller arriving from now on must start its own
      forget();
      return true;
    }
  );

  // A load that stopped before its first request has already been forgotten above
  if (isStillWanted(entry)) {
    loads.set(loadKey, entry);
  }

  entry.promise.then(forget, forget);

  return entry.promise;
};

/**
 * Run an asynchronous task for every item with a limit on how many run at once, so a
 * long list does not send all of its Graph requests in the same instant.
 *
 * @param items - Items to process
 * @param limit - Maximum number of tasks running at the same time
 * @param task - Task to run per item; a rejection rejects the returned promise
 * @returns The task results in the order of `items`
 */
export const mapWithConcurrency = async <T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>
): Promise<R[]> => {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await task(items[index], index);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));

  return results;
};
