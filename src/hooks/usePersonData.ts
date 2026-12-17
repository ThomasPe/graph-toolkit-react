/**
 * Hook to fetch person data from Microsoft Graph
 */

import { useState, useEffect } from 'react';
import { User, Presence } from '@microsoft/microsoft-graph-types';
import { useGraphClient } from './useGraphClient';
import {
  usePersonCacheOptions,
  useProvider,
  useProviderAccountId,
  useProviderState,
} from '../providers/ProviderContext';
import { isPersonDataProvider } from '../providers/IPersonDataProvider';
import { DEFAULT_USER_SELECT_FIELDS, loadPerson, sanitizeSelectFields } from '../utils/personLoader';

export interface PersonData {
  user: User | null;
  presence: Presence | null;
  photoUrl: string | null;
  loading: boolean;
  error: Error | null;
}

export interface UsePersonDataOptions {
  userId?: string;
  userPrincipalName?: string;
  fetchPresence?: boolean;
  fetchPhoto?: boolean;
  selectFields?: string[];
  /**
   * Whether to load the user profile (default: `true`).
   *
   * Set to `false` when you already have the profile and only need the photo or
   * presence: the profile request is skipped and `user` stays `null`. The identifier
   * must then be a user ID, UPN or `me`. Providers that supply their own person data
   * may ignore this option.
   */
  fetchUser?: boolean;
  /**
   * Whether to load anything at all (default: `true`).
   *
   * Set to `false` when the data is supplied from elsewhere. The hook then returns
   * empty data with `loading: false` and makes no requests.
   */
  enabled?: boolean;
}

const INITIAL_PERSON_DATA: PersonData = {
  user: null,
  presence: null,
  photoUrl: null,
  loading: true,
  error: null,
};

const EMPTY_PERSON_DATA: PersonData = {
  user: null,
  presence: null,
  photoUrl: null,
  loading: false,
  error: null,
};

/**
 * Fetch person data from Microsoft Graph
 */
export const usePersonData = (options: UsePersonDataOptions): PersonData => {
  const graphClient = useGraphClient();
  const provider = useProvider();
  const providerState = useProviderState();
  const accountId = useProviderAccountId();
  const personCacheOptions = usePersonCacheOptions();
  const {
    userId,
    userPrincipalName,
    fetchPresence = false,
    fetchPhoto = true,
    selectFields,
    fetchUser = true,
    enabled = true,
  } = options;
  // Joined into a string so an inline `selectFields` array does not reload on every render
  const customSelectFieldsKey = sanitizeSelectFields(selectFields)
    .filter((field) => !DEFAULT_USER_SELECT_FIELDS.includes(field))
    .join(',');
  const [data, setData] = useState<PersonData>(enabled ? INITIAL_PERSON_DATA : EMPTY_PERSON_DATA);

  // Data loaded for one account must never be shown for another (`me` is a different
  // person per account), so drop it during render as soon as the account changes
  // instead of waiting for the reload below to finish.
  const [dataAccountId, setDataAccountId] = useState(accountId);
  if (dataAccountId !== accountId) {
    setDataAccountId(accountId);
    setData(INITIAL_PERSON_DATA);
  }

  useEffect(() => {
    let cancelled = false;
    // Lets the shared loader skip requests it has not sent yet once nobody needs them
    const abortController = new AbortController();
    const customSelectFields = customSelectFieldsKey ? customSelectFieldsKey.split(',') : [];

    const fetchData = async () => {
      const identifier = userId || userPrincipalName;

      if (!enabled) {
        if (!cancelled) {
          setData(EMPTY_PERSON_DATA);
        }
        return;
      }

      if (isPersonDataProvider(provider)) {
        try {
          const providerData = await provider.getPersonData({
            identifier,
            fetchPresence,
            fetchPhoto,
            selectFields: customSelectFields.length > 0 ? customSelectFields : undefined,
          });

          if (!cancelled) {
            setData({
              user: providerData.user,
              presence: providerData.presence,
              photoUrl: providerData.photoUrl,
              loading: false,
              error: null,
            });
          }
        } catch (error) {
          if (!cancelled) {
            setData({ ...EMPTY_PERSON_DATA, error: error as Error });
          }
        }
        return;
      }

      if (providerState !== 'SignedIn') {
        if (!cancelled) {
          setData({
            ...EMPTY_PERSON_DATA,
            error: providerState === 'SignedOut' ? null : new Error('Provider not signed in'),
          });
        }
        return;
      }

      if (!graphClient) {
        if (!cancelled) {
          setData((prev) => ({ ...prev, loading: true }));
        }
        return;
      }

      if (!identifier) {
        if (!cancelled) {
          setData(EMPTY_PERSON_DATA);
        }
        return;
      }

      try {
        const loaded = await loadPerson({
          graphClient,
          provider,
          accountId,
          identifier,
          cacheOptions: personCacheOptions,
          selectFields: customSelectFields,
          fetchUser,
          fetchPresence,
          fetchPhoto,
          signal: abortController.signal,
          onNetworkLoad: () => {
            if (!cancelled) {
              setData((prev) => ({ ...prev, loading: true, error: null }));
            }
          },
        });

        if (!cancelled) {
          setData({ ...loaded, loading: false, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setData({ ...EMPTY_PERSON_DATA, error: error as Error });
        }
      }
    };

    void fetchData();

    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [
    graphClient,
    provider,
    providerState,
    accountId,
    userId,
    userPrincipalName,
    fetchUser,
    fetchPresence,
    fetchPhoto,
    enabled,
    personCacheOptions,
    customSelectFieldsKey,
  ]);

  return data;
};
