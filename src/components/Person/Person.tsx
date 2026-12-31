/**
 * Person component - Display a person using Fluent UI Persona
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Persona,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  Skeleton,
  SkeletonItem,
} from '@fluentui/react-components';
import { usePersonData } from '../../hooks/usePersonData';
import { isSameRecord } from '../../utils/equality';
import { getInitials } from '../../utils/graph';
import { mapPresenceAvailability } from '../../utils/presence';
import { PersonCard } from './PersonCard';
import { DEFAULT_PERSON_CARD_STRINGS } from './personCardStrings';
import {
  PersonDetails,
  PersonLineRenderContext,
  PersonLineRenderer,
  PersonProps,
  PersonUpdateTrigger,
  PersonView,
} from './Person.types';

const DEFAULT_LINE_PROPERTIES: Record<PersonView, [string | undefined, string | undefined, string | undefined, string | undefined]> = {
  avatar: [undefined, undefined, undefined, undefined],
  oneline: ['displayName', undefined, undefined, undefined],
  twolines: ['displayName', 'jobTitle', undefined, undefined],
  threelines: ['displayName', 'jobTitle', 'department', undefined],
  fourlines: ['displayName', 'jobTitle', 'department', 'officeLocation,mail'],
};

const PRESENCE_PROPERTIES = new Set(['presenceActivity', 'presenceAvailability']);
const USER_SELECT_EXCLUSIONS = new Set(['email', ...PRESENCE_PROPERTIES]);
const PRIMARY_LOADING_LINE_SIZE = 16;
const SECONDARY_LOADING_LINE_SIZE = 12;
const PERSON_CARD_HOVER_OPEN_DELAY_MS = 500;
const PERSON_CARD_HOVER_CLOSE_DELAY_MS = 500;
const PERSON_CARD_SELECT_FIELDS = [
  'mail',
  'userPrincipalName',
  'jobTitle',
  'department',
  'officeLocation',
  'mobilePhone',
  'businessPhones',
];
type PersonCardOpenReason = 'hover' | 'keyboard' | 'click' | null;
/**
 * Widths are intentionally staggered to resemble typical person metadata lengths instead of
 * rendering every placeholder line at the same width. The numeric keys map directly to the
 * Persona text line numbers: 1 = primary, 2 = secondary, 3 = tertiary, 4 = quaternary.
 */
const LOADING_LINE_WIDTHS: Record<1 | 2 | 3 | 4, string> = {
  1: '8rem',
  2: '6rem',
  3: '5rem',
  4: '7rem',
};

const parsePropertyList = (value?: string): string[] =>
  value
    ?.split(',')
    .map(property => property.trim())
    .filter(Boolean) ?? [];

const toDisplayText = (value: unknown): string | undefined => {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (typeof value === 'string') {
    return value || undefined;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  if (Array.isArray(value)) {
    const items = value.map(item => toDisplayText(item)).filter((item): item is string => Boolean(item));
    return items.length > 0 ? items.join(', ') : undefined;
  }

  return undefined;
};

const getEmailFromPerson = (person: PersonDetails): string | undefined =>
  toDisplayText(person.mail) ?? toDisplayText(person.email) ?? toDisplayText(person.userPrincipalName);

const getTextFromProperty = (person: PersonDetails, property?: string): string | undefined => {
  const properties = parsePropertyList(property);

  for (const currentProperty of properties) {
    switch (currentProperty) {
      case 'mail':
      case 'email': {
        const email = getEmailFromPerson(person);
        if (email) {
          return email;
        }
        break;
      }
      default: {
        const text = toDisplayText(person[currentProperty]);
        if (text) {
          return text;
        }
      }
    }
  }

  return undefined;
};

const buildLineContext = (
  line: 1 | 2 | 3 | 4,
  person: PersonDetails,
  text?: string,
): PersonLineRenderContext => ({ line, person, text });

type PersonLineSlotValue = ReturnType<PersonLineRenderer> | string | undefined;

const renderLine = (
  line: 1 | 2 | 3 | 4,
  person: PersonDetails,
  text: string | undefined,
  renderer?: PersonLineRenderer,
): PersonLineSlotValue => {
  if (!renderer) {
    return text;
  }

  return renderer(buildLineContext(line, person, text));
};

/**
 * Render a single loading placeholder line for the Fluent UI Persona text slots.
 *
 * @param line - The logical Persona text line (1-4) being rendered.
 * @returns A Fluent UI skeleton sized to match the line's visual prominence.
 */
const renderLoadingLine = (line: 1 | 2 | 3 | 4): React.ReactElement => (
  <Skeleton>
    <SkeletonItem
      size={line === 1 ? PRIMARY_LOADING_LINE_SIZE : SECONDARY_LOADING_LINE_SIZE}
      style={{ width: LOADING_LINE_WIDTHS[line], maxWidth: '100%' }}
    />
  </Skeleton>
);

const getLineProperty = (view: PersonView, line: 1 | 2 | 3 | 4, override?: string): string | undefined =>
  override ?? DEFAULT_LINE_PROPERTIES[view][line - 1];

const getVisibleLineCount = (view: PersonView): 0 | 1 | 2 | 3 | 4 => {
  switch (view) {
    case 'avatar':
      return 0;
    case 'oneline':
      return 1;
    case 'twolines':
      return 2;
    case 'threelines':
      return 3;
    case 'fourlines':
    default:
      return 4;
  }
};

const isLineVisible = (view: PersonView, line: 1 | 2 | 3 | 4): boolean =>
  line <= getVisibleLineCount(view);

interface ReportedPersonUpdate {
  trigger: PersonUpdateTrigger;
  person: PersonDetails | null;
  error: Error | null;
}

const getSelectFields = (properties: Array<string | undefined>): string[] =>
  [...new Set(properties.flatMap(property => parsePropertyList(property)))]
    .filter(property => !USER_SELECT_EXCLUSIONS.has(property));

export const Person: React.FC<PersonProps> = ({
  userId,
  userPrincipalName,
  email,
  personDetails,
  view = 'oneline',
  showPresence = false,
  personCardInteraction = 'none',
  personCardStrings,
  personCardLinkTarget,
  onPersonCardAction,
  line1Property,
  line2Property,
  line3Property,
  line4Property,
  renderLine1,
  renderLine2,
  renderLine3,
  renderLine4,
  fetchImage = true,
  onUpdated,
  ...personaProps
}) => {
  const isAvatarOnlyView = view === 'avatar';
  const resolvedLine1Property = isLineVisible(view, 1) ? getLineProperty(view, 1, line1Property) : undefined;
  const resolvedLine2Property = isLineVisible(view, 2) ? getLineProperty(view, 2, line2Property) : undefined;
  const resolvedLine3Property = isLineVisible(view, 3) ? getLineProperty(view, 3, line3Property) : undefined;
  const resolvedLine4Property = isLineVisible(view, 4) ? getLineProperty(view, 4, line4Property) : undefined;

  const usesPresenceLine = [resolvedLine1Property, resolvedLine2Property, resolvedLine3Property, resolvedLine4Property]
    .some(property => parsePropertyList(property).some(item => PRESENCE_PROPERTIES.has(item)));

  const isPersonCardEnabled = personCardInteraction !== 'none';
  const hoverOpenTimeoutRef = useRef<number | null>(null);
  const hoverCloseTimeoutRef = useRef<number | null>(null);
  const [isPersonCardOpen, setIsPersonCardOpen] = useState(false);
  const [personCardOpenReason, setPersonCardOpenReason] = useState<PersonCardOpenReason>(null);

  const isHoverInteraction = personCardInteraction === 'hover';

  const clearPersonCardTimers = () => {
    if (hoverOpenTimeoutRef.current !== null) {
      window.clearTimeout(hoverOpenTimeoutRef.current);
      hoverOpenTimeoutRef.current = null;
    }

    if (hoverCloseTimeoutRef.current !== null) {
      window.clearTimeout(hoverCloseTimeoutRef.current);
      hoverCloseTimeoutRef.current = null;
    }
  };

  const closePersonCard = () => {
    clearPersonCardTimers();
    setPersonCardOpenReason(null);
    setIsPersonCardOpen(false);
  };

  const scheduleOpenPersonCard = () => {
    if (!isHoverInteraction) {
      return;
    }

    // Always cancel a pending close first so moving the pointer from the trigger
    // onto the open card (or back) keeps it open.
    if (hoverCloseTimeoutRef.current !== null) {
      window.clearTimeout(hoverCloseTimeoutRef.current);
      hoverCloseTimeoutRef.current = null;
    }

    if (isPersonCardOpen) {
      return;
    }

    if (hoverOpenTimeoutRef.current === null) {
      hoverOpenTimeoutRef.current = window.setTimeout(() => {
        hoverOpenTimeoutRef.current = null;
        setPersonCardOpenReason('hover');
        setIsPersonCardOpen(true);
      }, PERSON_CARD_HOVER_OPEN_DELAY_MS);
    }
  };

  const scheduleClosePersonCard = () => {
    if (!isHoverInteraction) {
      return;
    }

    // Cancel a pending open even though the card is still closed, so passing over the
    // trigger does not open a card the pointer has already left.
    if (hoverOpenTimeoutRef.current !== null) {
      window.clearTimeout(hoverOpenTimeoutRef.current);
      hoverOpenTimeoutRef.current = null;
    }

    if (!isPersonCardOpen) {
      return;
    }

    if (hoverCloseTimeoutRef.current === null) {
      hoverCloseTimeoutRef.current = window.setTimeout(() => {
        hoverCloseTimeoutRef.current = null;
        setIsPersonCardOpen(false);
      }, PERSON_CARD_HOVER_CLOSE_DELAY_MS);
    }
  };

  useEffect(
    () => () => {
      clearPersonCardTimers();
    },
    []
  );

  // Fetch data if not provided directly
  const { user, presence: graphPresence, photoUrl, loading, error } = usePersonData({
    // Nothing is loaded when the person is supplied directly
    enabled: !personDetails,
    userId: personDetails
      ? undefined
      : userId || userPrincipalName || email,
    fetchPresence: showPresence || usesPresenceLine,
    fetchPhoto: fetchImage,
    selectFields: getSelectFields([
      resolvedLine1Property,
      resolvedLine2Property,
      resolvedLine3Property,
      resolvedLine4Property,
      ...(isPersonCardEnabled ? PERSON_CARD_SELECT_FIELDS : []),
    ]),
  });

  // Use provided details or fetched user
  const person = personDetails || user;
  const personRecord = person ? person as PersonDetails : null;
  const personWithPresence = useMemo<PersonDetails | null>(
    () => personRecord
      ? {
        ...personRecord,
        email: email ?? toDisplayText(personRecord.email),
        presenceActivity: graphPresence?.activity ?? toDisplayText(personRecord.presenceActivity),
        presenceAvailability:
          graphPresence?.availability ?? toDisplayText(personRecord.presenceAvailability),
      }
      : null,
    [email, graphPresence?.activity, graphPresence?.availability, personRecord]
  );

  // The latest handler is kept in a ref, and an update is only reported when the person,
  // trigger or error actually changed. Otherwise an inline `personDetails` object or
  // handler, combined with a handler that sets state in the parent, would re-render and
  // report the same update again, forever.
  const onUpdatedRef = useRef(onUpdated);
  useEffect(() => {
    onUpdatedRef.current = onUpdated;
  });
  const lastReportedUpdateRef = useRef<ReportedPersonUpdate | null>(null);
  const hasUpdateHandler = Boolean(onUpdated);

  useEffect(() => {
    // Nothing counts as reported while there is no handler, so a handler that is
    // attached later still receives the current state.
    if (!hasUpdateHandler) {
      lastReportedUpdateRef.current = null;
      return;
    }

    if (loading) {
      return;
    }

    let update: ReportedPersonUpdate | null = null;

    if (personDetails && personWithPresence) {
      update = { trigger: 'personDetailsChanged', person: personWithPresence, error };
    } else if (error) {
      update = { trigger: 'personLoadFailed', person: null, error };
    } else if (personWithPresence) {
      update = { trigger: 'personLoaded', person: personWithPresence, error: null };
    }

    if (!update) {
      return;
    }

    const lastReported = lastReportedUpdateRef.current;
    if (
      lastReported &&
      lastReported.trigger === update.trigger &&
      lastReported.error === update.error &&
      isSameRecord(lastReported.person, update.person)
    ) {
      return;
    }

    lastReportedUpdateRef.current = update;
    onUpdatedRef.current?.({ ...update, loading: false });
  }, [error, hasUpdateHandler, loading, personDetails, personWithPresence]);

  if (loading) {
    return (
      <Persona
        {...personaProps}
        name={isAvatarOnlyView ? undefined : personaProps.name}
        primaryText={
          isAvatarOnlyView || !isLineVisible(view, 1)
            ? undefined
            : personaProps.primaryText === undefined
              ? renderLoadingLine(1)
              : personaProps.primaryText
        }
        secondaryText={
          isAvatarOnlyView || !isLineVisible(view, 2)
            ? undefined
            : personaProps.secondaryText === undefined
              ? renderLoadingLine(2)
              : personaProps.secondaryText
        }
        tertiaryText={
          isAvatarOnlyView || !isLineVisible(view, 3)
            ? undefined
            : personaProps.tertiaryText === undefined
              ? renderLoadingLine(3)
              : personaProps.tertiaryText
        }
        quaternaryText={
          isAvatarOnlyView || !isLineVisible(view, 4)
            ? undefined
            : personaProps.quaternaryText === undefined
              ? renderLoadingLine(4)
              : personaProps.quaternaryText
        }
      />
    );
  }

  if (!person) {
    return null;
  }

  const resolvedPerson: PersonDetails = personWithPresence ?? personRecord!;
  const displayName = person.displayName || 'Unknown User';
  const initials = getInitials({ ...person, displayName }) || undefined;

  const resolvedLine1Text = getTextFromProperty(resolvedPerson, resolvedLine1Property);
  const resolvedLine2Text = getTextFromProperty(resolvedPerson, resolvedLine2Property);
  const resolvedLine3Text = getTextFromProperty(resolvedPerson, resolvedLine3Property);
  const resolvedLine4Text = getTextFromProperty(resolvedPerson, resolvedLine4Property);

  const defaultPrimaryText =
    !isLineVisible(view, 1)
      ? undefined
      : resolvedLine1Property && resolvedLine1Text !== displayName
        ? renderLine(1, resolvedPerson, resolvedLine1Text, renderLine1)
        : renderLine1
          ? renderLine(1, resolvedPerson, resolvedLine1Text, renderLine1)
          : personaProps.primaryText;
  const defaultSecondaryText = isLineVisible(view, 2)
    ? renderLine(2, resolvedPerson, resolvedLine2Text, renderLine2)
    : undefined;
  const defaultTertiaryText = isLineVisible(view, 3)
    ? renderLine(3, resolvedPerson, resolvedLine3Text, renderLine3)
    : undefined;
  const defaultQuaternaryText = isLineVisible(view, 4)
    ? renderLine(4, resolvedPerson, resolvedLine4Text, renderLine4)
    : undefined;

  // The badge reflects loaded presence, or presence supplied through `personDetails`
  const presenceAvailability = toDisplayText(resolvedPerson.presenceAvailability);
  const defaultPresence = showPresence && (graphPresence || presenceAvailability)
    ? {
      status: mapPresenceAvailability(presenceAvailability) ?? 'offline',
    }
    : undefined;

  const resolvedPresence = personaProps.presence ?? defaultPresence;
  const providedPhotoUrl = typeof resolvedPerson.photoUrl === 'string' && resolvedPerson.photoUrl.length > 0
    ? resolvedPerson.photoUrl
    : undefined;
  const resolvedPhotoUrl = providedPhotoUrl ?? photoUrl ?? undefined;

  const resolvedAvatar = personaProps.avatar ?? {
    image: resolvedPhotoUrl ? { src: resolvedPhotoUrl } : undefined,
    initials,
    name: displayName,
  };

  const resolvedName = isAvatarOnlyView ? undefined : personaProps.name ?? displayName;
  const resolvedPrimaryText = isAvatarOnlyView
    ? undefined
    : personaProps.primaryText ?? defaultPrimaryText;

  const resolvedSecondaryText =
    isAvatarOnlyView ? undefined : personaProps.secondaryText ?? defaultSecondaryText;
  const resolvedTertiaryText =
    isAvatarOnlyView ? undefined : personaProps.tertiaryText ?? defaultTertiaryText;
  const resolvedQuaternaryText =
    isAvatarOnlyView ? undefined : personaProps.quaternaryText ?? defaultQuaternaryText;
  const resolvedPersonForCard: PersonDetails = resolvedPhotoUrl
    ? { ...resolvedPerson, photoUrl: resolvedPhotoUrl }
    : resolvedPerson;

  const personaElement = (
    <Persona
      {...personaProps}
      name={resolvedName}
      primaryText={resolvedPrimaryText}
      avatar={resolvedAvatar}
      presence={resolvedPresence}
      secondaryText={resolvedSecondaryText}
      tertiaryText={resolvedTertiaryText}
      quaternaryText={resolvedQuaternaryText}
    />
  );

  if (!isPersonCardEnabled) {
    return personaElement;
  }

  const handleTriggerClick = () => {
    // A hover that is still waiting to open must not reopen or take over the card
    clearPersonCardTimers();
    setPersonCardOpenReason('click');
    setIsPersonCardOpen(previous => !previous);
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === 'Escape') {
      closePersonCard();
      return;
    }

    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();

    clearPersonCardTimers();
    setPersonCardOpenReason('keyboard');
    setIsPersonCardOpen(previous => !previous);
  };

  const formatShowDetails = personCardStrings?.showDetails ?? DEFAULT_PERSON_CARD_STRINGS.showDetails;

  return (
    <Popover
      open={isPersonCardOpen}
      onOpenChange={(_, data) => {
        // Keep controlled state aligned when Popover requests a close (light dismiss/Escape)
        if (!data.open) {
          closePersonCard();
          return;
        }
      }}
      positioning="below-start"
      trapFocus={personCardOpenReason !== 'hover'}
    >
      <PopoverTrigger disableButtonEnhancement>
        <span
          style={{ display: 'inline-flex', cursor: 'pointer' }}
          tabIndex={0}
          role="button"
          aria-label={formatShowDetails(displayName)}
          aria-haspopup="dialog"
          aria-expanded={isPersonCardOpen}
          onClick={handleTriggerClick}
          onKeyDown={handleTriggerKeyDown}
          onMouseEnter={scheduleOpenPersonCard}
          onMouseLeave={scheduleClosePersonCard}
        >
          {personaElement}
        </span>
      </PopoverTrigger>
      <PopoverSurface
        style={{ padding: 0, backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
        onMouseEnter={scheduleOpenPersonCard}
        onMouseLeave={scheduleClosePersonCard}
      >
        <PersonCard
          person={resolvedPersonForCard}
          displayName={displayName}
          onEscape={closePersonCard}
          strings={personCardStrings}
          linkTarget={personCardLinkTarget}
          onAction={onPersonCardAction}
        />
      </PopoverSurface>
    </Popover>
  );
};
