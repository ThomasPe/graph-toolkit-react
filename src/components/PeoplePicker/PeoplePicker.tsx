/**
 * PeoplePicker component - Select one or more people using Microsoft Graph search
 */

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  Avatar,
  InteractionTag,
  InteractionTagPrimary,
  InteractionTagSecondary,
  TagPicker,
  TagPickerControl,
  TagPickerGroup,
  TagPickerInput,
  TagPickerList,
  TagPickerOption,
  TagPickerOnOptionSelectData,
} from '@fluentui/react-components';
import { SearchRegular } from '@fluentui/react-icons';
import { usePeopleSearch } from '../../hooks/usePeopleSearch';
import { usePersonData } from '../../hooks/usePersonData';
import { isSameRecordList } from '../../utils/equality';
import { getInitials } from '../../utils/graph';
import { PeoplePickerPerson, PeoplePickerProps } from './PeoplePicker.types';

/** Sentinel value used for the "No people found" option */
const NO_RESULTS_OPTION_VALUE = '__no_results__';

/** Hard upper bound for search results requested from the provider */
const MAX_SEARCH_RESULTS_LIMIT = 50;

/** Shared default so an omitted `excludeUserIds` keeps the same identity across renders */
const NO_EXCLUDED_USER_IDS: string[] = [];

/** The search state last passed to `onUpdated`, kept to skip identical reports */
interface ReportedSearchUpdate {
  searchQuery: string;
  selectedPeople: PeoplePickerPerson[];
  searchResults: PeoplePickerPerson[];
}

const getFilteredResults = (
  results: PeoplePickerPerson[],
  selectedIds: string[],
  excludedUserIds: string[],
  maxResults: number
): PeoplePickerPerson[] =>
  results
    .filter((person) => !selectedIds.includes(person.id) && !excludedUserIds.includes(person.id))
    .slice(0, maxResults);

/**
 * Resolve the display label for a person
 */
const getPersonLabel = (person: PeoplePickerPerson): string =>
  person.displayName || person.mail || person.userPrincipalName || person.id;

/**
 * Resolve the secondary label (email / UPN) for a person option
 */
const getPersonSecondary = (person: PeoplePickerPerson): string | undefined =>
  person.mail ?? person.userPrincipalName ?? undefined;

const BasePeoplePickerAvatar: React.FC<{
  person: PeoplePickerPerson;
  size: 16 | 32;
  photoUrl?: string | null;
}> = ({
  person,
  size,
  photoUrl,
}) => (
  <Avatar
    name={getPersonLabel(person)}
    image={photoUrl ? { src: photoUrl } : undefined}
    initials={getInitials(person)}
    size={size}
  />
);

const FetchedPeoplePickerAvatar: React.FC<{ person: PeoplePickerPerson; size: 16 | 32 }> = ({
  person,
  size,
}) => {
  // The search result already carries the profile, so only the photo is requested
  const { photoUrl: loadedPhotoUrl } = usePersonData({
    userId: person.id,
    fetchUser: false,
    fetchPhoto: true,
  });

  return <BasePeoplePickerAvatar person={person} size={size} photoUrl={loadedPhotoUrl} />;
};

const PeoplePickerAvatar: React.FC<{ person: PeoplePickerPerson; size: 16 | 32 }> = ({
  person,
  size,
}) =>
  person.photoUrl
    ? <BasePeoplePickerAvatar person={person} size={size} photoUrl={person.photoUrl} />
    : <FetchedPeoplePickerAvatar person={person} size={size} />;

/**
 * PeoplePicker — a tag-picker backed by Microsoft Graph people search.
 *
 * In controlled mode supply `selectedPeople` + `onSelectionChange`.
 * In uncontrolled mode supply `defaultSelectedPeople` or leave both props unset.
 *
 * The component automatically uses {@link MockProvider} mock data when no real
 * Graph provider is available, making it easy to prototype UIs without auth.
 *
 * @example
 * ```tsx
 * <PeoplePicker
 *   placeholder="Search for people..."
 *   onSelectionChange={(people) => console.log(people)}
 * />
 * ```
 */
export const PeoplePicker: React.FC<PeoplePickerProps> = ({
  selectedPeople,
  defaultSelectedPeople,
  onSelectionChange,
  placeholder = 'Search for people...',
  maxPeople,
  searchMinChars = 1,
  maxSearchResults = 10,
  excludeUserIds = NO_EXCLUDED_USER_IDS,
  appearance,
  size,
  disabled,
  onUpdated,
}) => {
  const isControlled = selectedPeople !== undefined;

  const [internalSelectedPeople, setInternalSelectedPeople] = useState<PeoplePickerPerson[]>(
    defaultSelectedPeople ?? []
  );

  const effectiveSelected = isControlled ? selectedPeople : internalSelectedPeople;

  const [searchQuery, setSearchQuery] = useState('');
  const [isInputFocused, setIsInputFocused] = useState(false);

  // Keyed on the content so an inline `excludeUserIds` array does not produce new
  // suggestions (and a new update) on every render
  const excludeUserIdsKey = JSON.stringify(Array.from(new Set(excludeUserIds)));
  const uniqueExcludeUserIds = useMemo(
    () => JSON.parse(excludeUserIdsKey) as string[],
    [excludeUserIdsKey]
  );

  const effectiveMaxResults = Math.min(
    maxSearchResults + uniqueExcludeUserIds.length,
    MAX_SEARCH_RESULTS_LIMIT
  );

  const { results: searchResults, loading: searchLoading } = usePeopleSearch(searchQuery, {
    minChars: searchMinChars,
    maxResults: effectiveMaxResults,
    loadInitialResults: isInputFocused,
  });

  // Build a lookup map so we can resolve a person object from its ID
  const peopleLookup = useMemo(() => {
    const map = new Map<string, PeoplePickerPerson>();
    for (const p of effectiveSelected) {
      map.set(p.id, p);
    }
    for (const p of searchResults) {
      map.set(p.id, p);
    }
    return map;
  }, [effectiveSelected, searchResults]);

  const selectedIds = useMemo(() => effectiveSelected.map((p) => p.id), [effectiveSelected]);

  // Filter out already-selected options and explicitly excluded IDs from suggestions,
  // then cap back to maxSearchResults
  const filteredResults = useMemo(
    () => getFilteredResults(searchResults, selectedIds, uniqueExcludeUserIds, maxSearchResults),
    [searchResults, selectedIds, uniqueExcludeUserIds, maxSearchResults]
  );

  const handleOptionSelect = useCallback(
    (_e: React.SyntheticEvent | Event, data: TagPickerOnOptionSelectData) => {
      const newPeople = data.selectedOptions
        .filter((id) => id !== NO_RESULTS_OPTION_VALUE)
        .map((id) => peopleLookup.get(id))
        .filter((p): p is PeoplePickerPerson => p !== undefined);
      const nextSelectedIds = newPeople.map((person) => person.id);
      const nextFilteredResults = getFilteredResults(
        searchResults,
        nextSelectedIds,
        uniqueExcludeUserIds,
        maxSearchResults
      );

      if (!isControlled) {
        setInternalSelectedPeople(newPeople);
      }
      onSelectionChange?.(newPeople);
      onUpdated?.({
        trigger: 'selectionChanged',
        searchQuery: '',
        selectedPeople: newPeople,
        searchResults: nextFilteredResults,
        loading: searchLoading,
      });
      // Clear the search query after selection
      setSearchQuery('');
    },
    [
      isControlled,
      maxSearchResults,
      onSelectionChange,
      onUpdated,
      peopleLookup,
      searchLoading,
      searchResults,
      uniqueExcludeUserIds,
    ]
  );

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  }, []);

  const handleInputFocus = useCallback(() => {
    setIsInputFocused(true);
  }, []);

  const handleInputBlur = useCallback(() => {
    setIsInputFocused(false);
  }, []);

  const isAtMax = maxPeople !== undefined && effectiveSelected.length >= maxPeople;
  const isFirstSearchUpdate = useRef(true);

  // The latest handler is kept in a ref, and a search update is only reported when the
  // query, selection or suggestions actually changed. Otherwise an inline handler or
  // `selectedPeople` array, combined with a handler that sets state in the parent, would
  // re-render and report the same update again, forever.
  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => {
    onUpdatedRef.current = onUpdated;
  });
  const lastSearchUpdateRef = useRef<ReportedSearchUpdate | null>(null);
  const hasUpdateHandler = Boolean(onUpdated);

  useEffect(() => {
    // Nothing counts as reported while there is no handler, so a handler that is
    // attached later still receives the current state.
    if (!hasUpdateHandler) {
      lastSearchUpdateRef.current = null;
      return;
    }

    if (searchLoading) {
      return;
    }

    const shouldSkipInitialEmptyUpdate =
      isFirstSearchUpdate.current &&
      searchQuery.length === 0 &&
      filteredResults.length === 0;
    isFirstSearchUpdate.current = false;

    if (shouldSkipInitialEmptyUpdate) {
      return;
    }

    // People are compared by their fields, not only by ID: a selection whose names or
    // photos were refreshed is a change the handler needs to hear about.
    const lastReported = lastSearchUpdateRef.current;
    if (
      lastReported &&
      lastReported.searchQuery === searchQuery &&
      isSameRecordList(lastReported.selectedPeople, effectiveSelected) &&
      isSameRecordList(lastReported.searchResults, filteredResults)
    ) {
      return;
    }

    lastSearchUpdateRef.current = {
      searchQuery,
      selectedPeople: effectiveSelected,
      searchResults: filteredResults,
    };
    onUpdatedRef.current?.({
      trigger: 'searchResultsUpdated',
      searchQuery,
      selectedPeople: effectiveSelected,
      searchResults: filteredResults,
      loading: false,
    });
  }, [effectiveSelected, filteredResults, hasUpdateHandler, searchLoading, searchQuery]);

  return (
    <TagPicker
      onOptionSelect={handleOptionSelect}
      selectedOptions={selectedIds}
      appearance={appearance}
      size={size}
      disabled={disabled}
    >
      <TagPickerControl expandIcon={<SearchRegular />}>
        <TagPickerGroup>
          {effectiveSelected.map((person) => (
            <InteractionTag key={person.id} value={person.id} shape="rounded">
              <InteractionTagPrimary
                hasSecondaryAction
                media={
                  <PeoplePickerAvatar person={person} size={16} />
                }
              >
                {getPersonLabel(person)}
              </InteractionTagPrimary>
              <InteractionTagSecondary
                aria-label={`Remove ${getPersonLabel(person)}`}
              />
            </InteractionTag>
          ))}
        </TagPickerGroup>
        {!isAtMax && (
          <TagPickerInput
            value={searchQuery}
            onChange={handleInputChange}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            placeholder={effectiveSelected.length === 0 ? placeholder : undefined}
            disabled={disabled}
          />
        )}
      </TagPickerControl>
      <TagPickerList>
        {searchQuery.length >= searchMinChars && !searchLoading && filteredResults.length === 0 && (
          <TagPickerOption value={NO_RESULTS_OPTION_VALUE} text="No people found" style={{ pointerEvents: 'none', color: 'var(--colorNeutralForegroundDisabled)' }}>
            No people found
          </TagPickerOption>
        )}
        {filteredResults.map((person) => (
          <TagPickerOption
            key={person.id}
            value={person.id}
            media={
              <PeoplePickerAvatar person={person} size={32} />
            }
            secondaryContent={getPersonSecondary(person)}
          >
            {getPersonLabel(person)}
          </TagPickerOption>
        ))}
      </TagPickerList>
    </TagPicker>
  );
};
