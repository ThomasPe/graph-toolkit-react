/**
 * Default texts of the person card
 */

import type { PersonCardStrings } from './Person.types';

/**
 * English texts used for every entry an app does not translate.
 */
export const DEFAULT_PERSON_CARD_STRINGS: PersonCardStrings = {
  chat: 'Chat',
  call: 'Call',
  email: 'Email',
  officeLocation: (location) => `Office: ${location}`,
  showDetails: (displayName) => `Show details for ${displayName}`,
};
