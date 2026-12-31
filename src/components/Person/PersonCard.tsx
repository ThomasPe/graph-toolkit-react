import React from 'react';
import {
  Avatar,
  Button,
  Card,
  Divider,
  Text,
  tokens,
} from '@fluentui/react-components';
import {
  Chat24Regular,
  Location24Regular,
  Mail24Regular,
  Phone24Regular,
} from '@fluentui/react-icons';
import {
  PersonCardAction,
  PersonCardActionHandler,
  PersonCardLinkTarget,
  PersonCardStrings,
  PersonDetails,
} from './Person.types';
import { DEFAULT_PERSON_CARD_STRINGS } from './personCardStrings';
import { getInitials } from '../../utils/graph';
import { mapPresenceAvailability } from '../../utils/presence';

/**
 * Props for the {@link PersonCard} component.
 */
export interface PersonCardProps {
  /**
   * Resolved person details displayed by the card.
   */
  person: PersonDetails;
  /**
   * Display name shown in the card header.
   */
  displayName: string;
  /**
   * Invoked when users press Escape while focused in the card.
   */
  onEscape?: () => void;
  /**
   * Translated texts for the card. Entries that are left out stay in English.
   */
  strings?: Partial<PersonCardStrings>;
  /**
   * Where the email and phone links open (default: `_blank`). Set `_self` to open them in
   * the current frame. The Teams chat link always opens in a new window.
   */
  linkTarget?: PersonCardLinkTarget;
  /**
   * Called when users select chat, call or email. Call `event.preventDefault()` to handle
   * the action yourself instead of opening its link.
   */
  onAction?: PersonCardActionHandler;
}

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

const getFirstBusinessPhone = (person: PersonDetails): string | undefined => {
  const businessPhones = person.businessPhones;

  if (!businessPhones || businessPhones.length === 0) {
    return undefined;
  }

  return toDisplayText(businessPhones[0]);
};

const getContactHref = (action: PersonCardAction, value: string): string => {
  switch (action) {
    case 'chat':
      return `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(value)}`;
    case 'call':
      return `tel:${value.replace(/\s+/g, '')}`;
    case 'email':
      return `mailto:${value}`;
  }
};

/**
 * By default contact links open outside the current frame: a Teams tab runs in an iframe,
 * which can neither show Teams itself nor hand over `mailto:` and `tel:` links.
 */
const DEFAULT_LINK_TARGET: PersonCardLinkTarget = '_blank';

/**
 * Standalone contact details card for a Microsoft Graph person.
 *
 * Renders profile information (name, title, department, office location) alongside quick
 * contact actions (email, Teams chat, call) derived from the supplied {@link PersonDetails}.
 * `Person` renders this card automatically when `personCardInteraction` is enabled, and it can
 * also be used directly with pre-resolved person data.
 *
 * Contact links open in a new window; `linkTarget` keeps the email and phone links in the
 * current frame. Use `onAction` to handle them yourself and `strings` to translate the card.
 *
 * @param props - The {@link PersonCardProps} describing the person and card behavior.
 * @returns The rendered person card element.
 */
export const PersonCard: React.FC<PersonCardProps> = ({
  person,
  displayName,
  onEscape,
  strings,
  linkTarget = DEFAULT_LINK_TARGET,
  onAction,
}) => {
  const resolvedPersonEmail = getEmailFromPerson(person);
  const resolvedMobilePhone = toDisplayText(person.mobilePhone);
  const resolvedBusinessPhone = getFirstBusinessPhone(person);
  const officeLocation = toDisplayText(person.officeLocation);
  const personCardSubtitle = [toDisplayText(person.jobTitle), toDisplayText(person.department)]
    .filter((item): item is string => Boolean(item))
    .join(' · ');
  const resolvedPhone = resolvedMobilePhone ?? resolvedBusinessPhone;
  const presenceStatus = mapPresenceAvailability(toDisplayText(person.presenceAvailability));
  const formatOfficeLocation = strings?.officeLocation ?? DEFAULT_PERSON_CARD_STRINGS.officeLocation;

  const getContactLinkProps = (action: PersonCardAction, value: string) => {
    const href = getContactHref(action, value);

    return {
      // The chat link is a web page, which would replace the app in the current frame
      target: action === 'chat' ? '_blank' : linkTarget,
      rel: 'noreferrer',
      href,
      onClick: (event: React.MouseEvent<HTMLElement>) =>
        onAction?.(event, { action, value, href, person }),
    };
  };

  const renderActionButton = (
    action: PersonCardAction,
    icon: React.ReactElement,
    value: string,
  ): React.ReactElement => (
    <Button
      {...getContactLinkProps(action, value)}
      as="a"
      appearance="subtle"
      icon={icon}
      aria-label={strings?.[action] ?? DEFAULT_PERSON_CARD_STRINGS[action]}
    />
  );

  return (
    <Card
      appearance="filled-alternative"
      style={{
        width: '24rem',
        maxWidth: 'calc(100vw - 2rem)',
        padding: 0,
        gap: 0,
        overflow: 'hidden',
        boxShadow: tokens.shadow16,
      }}
      tabIndex={0}
      onKeyDown={(event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Escape') {
          onEscape?.();
        }
      }}
    >
      <div style={{ padding: '24px 28px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
          <div style={{ flex: '0 0 auto' }}>
            <Avatar
              image={person.photoUrl ? { src: person.photoUrl } : undefined}
              initials={getInitials({ ...person, displayName }) || undefined}
              name={displayName}
              size={72}
              color="colorful"
              badge={presenceStatus ? { status: presenceStatus } : undefined}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <Text weight="semibold" size={400} title={displayName}>
                {displayName}
              </Text>
            </div>
            {personCardSubtitle
              ? (
                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <Text size={300} title={personCardSubtitle} style={{ color: tokens.colorNeutralForeground3 }}>
                    {personCardSubtitle}
                  </Text>
                </div>
              )
              : null}
          </div>
        </div>
        {resolvedPersonEmail || resolvedPhone
          ? (
            <div style={{ display: 'flex', gap: 16, marginTop: 18 }}>
              {resolvedPersonEmail ? renderActionButton('chat', <Chat24Regular />, resolvedPersonEmail) : null}
              {resolvedPhone ? renderActionButton('call', <Phone24Regular />, resolvedPhone) : null}
              {resolvedPersonEmail ? renderActionButton('email', <Mail24Regular />, resolvedPersonEmail) : null}
            </div>
          )
          : null}
      </div>
      <Divider />
      <div style={{ display: 'grid', gap: 14, padding: '18px 28px 24px' }}>
        {resolvedPersonEmail
          ? (
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Mail24Regular style={{ color: tokens.colorNeutralForeground3 }} />
              <a {...getContactLinkProps('email', resolvedPersonEmail)}>
                {resolvedPersonEmail}
              </a>
            </div>
          )
          : null}
        {resolvedPhone
          ? (
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Phone24Regular style={{ color: tokens.colorNeutralForeground3 }} />
              <a {...getContactLinkProps('call', resolvedPhone)}>
                {resolvedPhone}
              </a>
            </div>
          )
          : null}
        {officeLocation
          ? (
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Location24Regular style={{ color: tokens.colorNeutralForeground3 }} />
              <Text style={{ color: tokens.colorNeutralForeground3 }}>{formatOfficeLocation(officeLocation)}</Text>
            </div>
          )
          : null}
      </div>
    </Card>
  );
};
