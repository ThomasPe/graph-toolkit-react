/**
 * People component - Display a compact group of people as overlapping avatars
 */

import React, { useEffect, useRef } from 'react';
import {
  AvatarGroup,
  AvatarGroupItem,
  AvatarGroupPopover,
  Spinner,
} from '@fluentui/react-components';
import { usePeopleList } from '../../hooks/usePeopleList';
import { getInitials } from '../../utils/graph';
import { mapPresenceAvailability } from '../../utils/presence';
import { PeoplePerson, PeopleProps } from './People.types';

const DEFAULT_SHOW_MAX = 3;
const DEFAULT_FETCH_COUNT = 10;

const getPersonLabel = (person: PeoplePerson): string =>
  person.displayName ?? person.mail ?? person.userPrincipalName ?? person.id;

const renderAvatarGroupItem = (person: PeoplePerson) => {
  const label = getPersonLabel(person);
  const presence = mapPresenceAvailability(person.presenceAvailability);

  return (
    <AvatarGroupItem
      key={person.id}
      name={label}
      avatar={{
        name: label,
        image: person.photoUrl ? { src: person.photoUrl } : undefined,
        initials: getInitials(person),
        badge: presence ? { status: presence } : undefined,
        color: 'colorful',
      }}
    />
  );
};

/**
 * `People` renders a compact avatar strip similar to the MGT `mgt-people` control.
 *
 * The component can render a supplied list of people, resolve a list of `userIds`, load
 * group members, or default to tenant directory users from `/users`.
 *
 * @param props - Avatar group configuration and people-loading options
 * @returns A compact avatar group, a loading spinner, or `null` when no people are available
 */
export const People: React.FC<PeopleProps> = ({
  people,
  userIds,
  selectFields,
  sortBy,
  sortDirection,
  groupId,
  showMax = DEFAULT_SHOW_MAX,
  showPresence = false,
  layout = 'stack',
  size = 32,
  onUpdated,
  ...avatarGroupProps
}) => {
  const { people: resolvedPeople, loading, error } = usePeopleList({
    people,
    userIds,
    selectFields,
    sortBy,
    sortDirection,
    groupId,
    maxPeople: Math.max(DEFAULT_FETCH_COUNT, showMax + 5),
    showPresence,
  });

  // The latest handler is kept in a ref so the update below is reported when the data
  // changes, not whenever the parent passes a new handler or `people` array. Otherwise a
  // handler that sets state in the parent would re-render and be called again, forever.
  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => {
    onUpdatedRef.current = onUpdated;
  });

  const hasDirectPeople = Boolean(people);
  const hasUpdateHandler = Boolean(onUpdated);

  useEffect(() => {
    // Depending on whether a handler exists (not on which one) reports the current
    // people to a handler that is attached after they loaded.
    if (!hasUpdateHandler || loading) {
      return;
    }

    let trigger: 'peopleChanged' | 'peopleLoaded' | 'peopleLoadFailed' = 'peopleLoaded';

    if (error) {
      trigger = 'peopleLoadFailed';
    } else if (hasDirectPeople) {
      trigger = 'peopleChanged';
    }

    onUpdatedRef.current?.({
      trigger,
      people: resolvedPeople,
      loading: false,
      error,
    });
  }, [error, hasDirectPeople, hasUpdateHandler, loading, resolvedPeople]);

  if (loading) {
    return <Spinner size="tiny" />;
  }

  if (resolvedPeople.length === 0) {
    return null;
  }

  const clampedShowMax = Math.max(0, showMax);
  const visiblePeople = resolvedPeople.slice(0, clampedShowMax);
  const overflowPeople = resolvedPeople.slice(clampedShowMax);

  return (
    <AvatarGroup layout={layout} size={size} {...avatarGroupProps}>
      {visiblePeople.map(renderAvatarGroupItem)}
      {overflowPeople.length > 0 && (
        <AvatarGroupPopover count={overflowPeople.length}>
          {overflowPeople.map(renderAvatarGroupItem)}
        </AvatarGroupPopover>
      )}
    </AvatarGroup>
  );
};
