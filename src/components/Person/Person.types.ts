/**
 * Person component types
 */

import type { PersonaProps } from '@fluentui/react-components';
import type { MouseEvent, ReactElement } from 'react';

export type PersonView = 'avatar' | 'oneline' | 'twolines' | 'threelines' | 'fourlines';

/**
 * Interaction mode used to open a person details card.
 */
export type PersonCardInteraction = 'none' | 'hover' | 'click';

/**
 * Triggers reported by the {@link PersonProps.onUpdated} callback.
 */
export type PersonUpdateTrigger = 'personDetailsChanged' | 'personLoaded' | 'personLoadFailed';

/**
 * Normalized details about a person used by the {@link Person} component.
 *
 * This interface typically comes from Microsoft Graph or an application-specific user store
 * and is used as the backing data for line mappings and custom renderers.
 */
export interface PersonDetails {
  /**
   * A pre-resolved profile photo URL.
   *
   * When supplied, the {@link Person} component can render the avatar image without fetching it
   * again.
   */
  photoUrl?: string | null;
  /**
   * The person's first name.
   */
  givenName?: string | null;
  /**
   * The person's last name.
   */
  surname?: string | null;
  /**
   * The person's display name.
   */
  displayName?: string | null;
  /**
   * The person's primary mail address (as returned by some Microsoft Graph shapes).
   */
  mail?: string | null;
  /**
   * The person's job title.
   */
  jobTitle?: string | null;
  /**
   * The department the person belongs to.
   */
  department?: string | null;
  /**
   * The person's office location.
   */
  officeLocation?: string | null;
  /**
   * The unique identifier for the person.
   */
  id?: string | null;
  /**
   * The person's user principal name (UPN).
   */
  userPrincipalName?: string | null;
  /**
   * The person's email address (alias for some data sources).
   */
  email?: string | null;
  /**
   * The person's mobile phone number.
   */
  mobilePhone?: string | null;
  /**
   * The person's business phone numbers.
   */
  businessPhones?: string[] | null;
  /**
   * Current presence activity (for example, "InAMeeting" or "Presenting"), when available.
   */
  presenceActivity?: string | null;
  /**
   * Current presence availability (for example, "Available", "Busy", "Away"), when available.
   */
  presenceAvailability?: string | null;
  /**
   * Additional custom fields for the person.
   *
   * These fields can also be referenced from `lineXProperty` mappings when supported by the implementation.
   */
  [key: string]: unknown;
}

/**
 * Contact action offered by the person card.
 */
export type PersonCardAction = 'chat' | 'call' | 'email';

/**
 * Where the email and phone links of the person card open.
 *
 * - `_blank`: in a new window, which a Teams tab needs.
 * - `_self`: in the current frame.
 */
export type PersonCardLinkTarget = '_blank' | '_self';

/**
 * Details about the contact action a user selected on the person card.
 */
export interface PersonCardActionData {
  /**
   * The contact action that was selected.
   */
  action: PersonCardAction;
  /**
   * The email address (`chat` and `email`) or phone number (`call`) the action targets.
   */
  value: string;
  /**
   * The link the card opens unless the handler prevents it.
   */
  href: string;
  /**
   * The person shown on the card.
   */
  person: PersonDetails;
}

/**
 * Handler called when a user selects a contact action on the person card.
 *
 * Call `event.preventDefault()` to stop the card from opening the link, for example to start
 * the chat through the Teams JavaScript SDK instead.
 *
 * @param event - The click event of the selected link.
 * @param data - The selected action, its target and the person it belongs to.
 */
export type PersonCardActionHandler = (
  event: MouseEvent<HTMLElement>,
  data: PersonCardActionData
) => void;

/**
 * Texts of the person card and the element that opens it.
 */
export interface PersonCardStrings {
  /**
   * Accessible name of the button that starts a Teams chat.
   */
  chat: string;
  /**
   * Accessible name of the button that starts a call.
   */
  call: string;
  /**
   * Accessible name of the button that writes an email.
   */
  email: string;
  /**
   * Builds the text of the office location line.
   *
   * @param location - The person's office location.
   * @returns The text to display.
   */
  officeLocation: (location: string) => string;
  /**
   * Builds the accessible name of the element that opens the card. Only used by
   * {@link Person}, because a standalone `PersonCard` has no such element.
   *
   * @param displayName - The person's display name.
   * @returns The accessible name.
   */
  showDetails: (displayName: string) => string;
}

/**
 * Context passed to a {@link PersonLineRenderer} when rendering a line of text.
 */
export interface PersonLineRenderContext {
  /**
   * The logical line number being rendered (1–4).
   */
  line: 1 | 2 | 3 | 4;
  /**
   * The resolved person details used for this line.
   */
  person: PersonDetails;
  /**
   * The default text that would be rendered for this line based on the `lineXProperty` mapping,
   * if any. This can be used as a fallback or starting point when customizing rendering.
   */
  text?: string;
}

/**
 * Function used to customize rendering of a single line of person information.
 *
 * The renderer can either return a `ReactElement` for full control over layout and styling,
 * a plain `string` to be rendered as simple text, or `null` to suppress rendering of the line.
 *
 * @param context - Information about the line being rendered and its resolved data.
 * @returns A React element, plain string, or `null` to skip the line.
 */
export type PersonLineRenderer = (context: PersonLineRenderContext) => ReactElement | string | null;

/**
 * Event payload reported when the {@link Person} component finishes a meaningful update.
 */
export interface PersonUpdatedEvent {
  /**
   * The reason the component reported the update.
   */
  trigger: PersonUpdateTrigger;
  /**
   * The resolved person details currently rendered by the component, when available.
   */
  person: PersonDetails | null;
  /**
   * Whether the component is still loading data.
   */
  loading: boolean;
  /**
   * The most recent load error, if any.
   */
  error: Error | null;
}

export interface PersonProps extends PersonaProps {
  // Identity (provide one)
  userId?: string;
  userPrincipalName?: string;
  email?: string;

  // Direct data (skips fetch)
  personDetails?: PersonDetails;

  // Display options
  view?: PersonView;
  showPresence?: boolean;
  /**
   * Determines whether a details card is shown when users interact with the person.
   *
   * - `none`: disables the details card.
   * - `hover`: opens on hover with a short delay.
   * - `click`: toggles on click or Enter/Space.
   */
  personCardInteraction?: PersonCardInteraction;
  /**
   * Translated texts for the details card. Entries that are left out stay in English.
   */
  personCardStrings?: Partial<PersonCardStrings>;
  /**
   * Where the email and phone links of the details card open (default: `_blank`). The Teams
   * chat link always opens in a new window.
   */
  personCardLinkTarget?: PersonCardLinkTarget;
  /**
   * Called when users select chat, call or email on the details card. Call
   * `event.preventDefault()` to handle the action yourself instead of opening its link.
   */
  onPersonCardAction?: PersonCardActionHandler;

  /**
   * Mapping for the first text line.
   *
   * This is the name of a field on {@link PersonDetails} (for example, `"displayName"`), or a
   * comma-separated list of field names to use as fallbacks in order (for example,
   * `"displayName,mail,email"`).
   *
   * Implementations may also support pseudo-fields for derived values such as presence in
   * addition to literal `PersonDetails` keys.
   */
  line1Property?: string;
  /**
   * Mapping for the second text line.
   *
   * Accepts a single {@link PersonDetails} field name or a comma-separated list of field names
   * to be used as fallbacks, in the same way as {@link PersonProps.line1Property}.
   */
  line2Property?: string;
  /**
   * Mapping for the third text line.
   *
   * Accepts a single {@link PersonDetails} field name or a comma-separated list of field names
   * to be used as fallbacks, in the same way as {@link PersonProps.line1Property}.
   */
  line3Property?: string;
  /**
   * Mapping for the fourth text line.
   *
   * Accepts a single {@link PersonDetails} field name or a comma-separated list of field names
   * to be used as fallbacks, in the same way as {@link PersonProps.line1Property}.
   */
  line4Property?: string;

  /**
   * Custom renderer for the first text line.
   *
   * When provided, this overrides the default rendering for line 1 and is called with a
   * {@link PersonLineRenderContext}. The `text` property in the context contains the value that
   * would have been shown based on `line1Property`, if any.
   */
  renderLine1?: PersonLineRenderer;
  /**
   * Custom renderer for the second text line.
   *
   * When provided, this overrides the default rendering for line 2 and is called with a
   * {@link PersonLineRenderContext}. The `text` property in the context contains the value that
   * would have been shown based on `line2Property`, if any.
   */
  renderLine2?: PersonLineRenderer;
  /**
   * Custom renderer for the third text line.
   *
   * When provided, this overrides the default rendering for line 3 and is called with a
   * {@link PersonLineRenderContext}. The `text` property in the context contains the value that
   * would have been shown based on `line3Property`, if any.
   */
  renderLine3?: PersonLineRenderer;
  /**
   * Custom renderer for the fourth text line.
   *
   * When provided, this overrides the default rendering for line 4 and is called with a
   * {@link PersonLineRenderContext}. The `text` property in the context contains the value that
   * would have been shown based on `line4Property`, if any.
   */
  renderLine4?: PersonLineRenderer;

  /**
   * Called after the component updates its resolved person state.
   *
   * Use this to react to direct `personDetails` changes, successful data loads, or failed loads.
   *
   * @param event - Details about the update trigger and the current resolved person state.
   */
  onUpdated?: (event: PersonUpdatedEvent) => void;

  // Fetching options
  fetchImage?: boolean;
}
