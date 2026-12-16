/**
 * Hook to search for people using Microsoft Graph or a mock provider
 */

import { useState, useEffect } from 'react';
import { useGraphClient } from './useGraphClient';
import { useProvider, useProviderState } from '../providers/ProviderContext';
import { isPeopleSearchProvider, PeopleSearchResult } from '../providers/IPersonDataProvider';

export interface UsePeopleSearchOptions {
  /**
   * Minimum number of characters required before searching (default: 1)
   */
  minChars?: number;
  /**
   * Maximum number of results to return (default: 10)
   */
  maxResults?: number;
  /**
   * Whether an empty query should load initial suggestions (default: false)
   */
  loadInitialResults?: boolean;
}

export interface UsePeopleSearchResult {
  /**
   * The list of matching people
   */
  results: PeopleSearchResult[];
  /**
   * Whether a search is in progress
   */
  loading: boolean;
}

const PEOPLE_SEARCH_SELECT_FIELDS =
  'id,displayName,mail,userPrincipalName,jobTitle,department';
const EMPTY_RESULTS: PeopleSearchResult[] = [];
const DEFAULT_MAX_RESULTS = 10;
/** Largest page size Microsoft Graph accepts for `$top` on user collections. */
const MAX_GRAPH_PAGE_SIZE = 999;

/**
 * Turn the requested result count into a value Graph accepts for `$top`.
 *
 * @param maxResults - Requested maximum, which may be missing, fractional or out of range
 * @returns A whole number between 1 and the Graph page-size limit
 */
const resolveMaxResults = (maxResults?: number): number => {
  if (typeof maxResults !== 'number' || !Number.isFinite(maxResults)) {
    return DEFAULT_MAX_RESULTS;
  }

  return Math.min(MAX_GRAPH_PAGE_SIZE, Math.max(1, Math.floor(maxResults)));
};

interface SettledSearch {
  /** Identifies the search the results belong to */
  key: string;
  /** The normalized query that was searched (empty for initial suggestions) */
  query: string;
  results: PeopleSearchResult[];
}

/**
 * Whether one query narrows or widens the other, as happens while typing or deleting.
 */
const isRefinementOf = (currentQuery: string, previousQuery: string): boolean => {
  const current = currentQuery.toLowerCase();
  const previous = previousQuery.toLowerCase();

  return current.startsWith(previous) || previous.startsWith(current);
};

/**
 * Normalize a people search query before it is sent to a provider or Graph.
 *
 * The hook strips quotes used to protect the Graph `$search` expression and trims
 * surrounding whitespace so provider-backed and Graph-backed searches behave the same way.
 *
 * @param query - Raw query from the picker input
 * @returns A sanitized query suitable for search requests
 */
const normalizePeopleSearchQuery = (query: string): string => {
  return query.trim().replace(/"/g, '').trim();
};

/**
 * Build the `$search` query value for a people search.
 *
 * Backslashes are escaped so they cannot break out of the quoted search terms, and the
 * whole expression is URL-encoded because the Graph client appends query values to the
 * request URL as-is (an unencoded `&` or `#` would otherwise split or truncate the query).
 *
 * @param normalizedQuery - Query already processed by {@link normalizePeopleSearchQuery}
 * @returns The encoded `$search` expression
 */
const buildPeopleSearchExpression = (normalizedQuery: string): string => {
  const term = normalizedQuery.replace(/\\/g, '\\\\');

  return encodeURIComponent(
    `"displayName:${term}" OR "mail:${term}" OR "userPrincipalName:${term}"`
  );
};

/**
 * Hook to search for people by name, email, or UPN.
 *
 * When used with a {@link MockProvider} the search is performed locally against mock data.
 * With a real provider the hook queries the Microsoft Graph `/users` endpoint using
 * `$search` with `ConsistencyLevel: eventual`. When `loadInitialResults` is enabled and
 * the query is empty, it instead loads the first tenant directory users from `/users`.
 *
 * @param query - The search query string
 * @param options - Optional configuration
 * @returns An object with the search results and a loading flag
 */
export const usePeopleSearch = (
  query: string,
  options?: UsePeopleSearchOptions
): UsePeopleSearchResult => {
  const graphClient = useGraphClient();
  const provider = useProvider();
  const providerState = useProviderState();
  const minChars = options?.minChars ?? 1;
  const maxResults = resolveMaxResults(options?.maxResults);
  const loadInitialResults = options?.loadInitialResults ?? false;

  const [settled, setSettled] = useState<SettledSearch | null>(null);
  const normalizedQuery = normalizePeopleSearchQuery(query);
  const shouldLoadInitialResults = loadInitialResults && query.length === 0;
  const shouldSkipSearch =
    !shouldLoadInitialResults && (!normalizedQuery || normalizedQuery.length < minChars);
  const searchedQuery = shouldLoadInitialResults ? '' : normalizedQuery;
  const searchKey = JSON.stringify([
    shouldLoadInitialResults,
    searchedQuery,
    maxResults,
    providerState,
  ]);

  useEffect(() => {
    if (shouldSkipSearch) {
      return;
    }

    let cancelled = false;

    const search = async () => {
      let nextResults: PeopleSearchResult[] = [];

      try {
        if (isPeopleSearchProvider(provider)) {
          nextResults = await provider.searchPeople(searchedQuery, maxResults);
        } else if (providerState === 'SignedIn' && graphClient) {
          if (shouldLoadInitialResults) {
            const response = (await graphClient
              .api('/users')
              .select(PEOPLE_SEARCH_SELECT_FIELDS)
              .top(maxResults)
              .get()) as { value?: PeopleSearchResult[] };

            nextResults = response.value ?? [];
          } else {
            const response = (await graphClient
              .api('/users')
              .header('ConsistencyLevel', 'eventual')
              .search(buildPeopleSearchExpression(normalizedQuery))
              .select(PEOPLE_SEARCH_SELECT_FIELDS)
              .top(maxResults)
              .get()) as { value?: PeopleSearchResult[] };

            nextResults = response.value ?? [];
          }
        }
      } catch {
        nextResults = [];
      }

      if (!cancelled) {
        setSettled({ key: searchKey, query: searchedQuery, results: nextResults });
      }
    };

    if (shouldLoadInitialResults) {
      void search();

      return () => {
        cancelled = true;
      };
    }

    const debounceHandle = setTimeout(() => {
      void search();
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(debounceHandle);
    };
  }, [
    query,
    searchKey,
    graphClient,
    provider,
    providerState,
    minChars,
    maxResults,
    loadInitialResults,
    normalizedQuery,
    searchedQuery,
    shouldLoadInitialResults,
    shouldSkipSearch,
  ]);

  if (shouldSkipSearch) {
    return { results: EMPTY_RESULTS, loading: false };
  }

  // Results belong to the search they were loaded for. Until the current search has
  // settled (including while it is still debounced) the hook reports `loading`, so callers
  // do not show "no results" too early. The previous results stay visible meanwhile only
  // when the user is refining that same query; results of an unrelated query are dropped.
  if (settled?.key === searchKey) {
    return { results: settled.results, loading: false };
  }

  return {
    results: settled && isRefinementOf(searchedQuery, settled.query) ? settled.results : EMPTY_RESULTS,
    loading: true,
  };
};
