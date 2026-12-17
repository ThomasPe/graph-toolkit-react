/**
 * Presence helpers shared by the person components
 */

import type { PresenceBadgeStatus } from '@fluentui/react-components';

/**
 * Map a Microsoft Graph presence availability to a Fluent UI presence badge status.
 *
 * @param availability - Graph `presence.availability` value, in any casing
 * @returns The badge status, or `undefined` when the value is missing or not recognized
 */
export const mapPresenceAvailability = (
  availability?: string | null
): PresenceBadgeStatus | undefined => {
  switch (availability?.toLowerCase()) {
    case 'available':
    case 'availableidle':
      return 'available';
    case 'away':
    case 'berightback':
      return 'away';
    case 'busy':
    case 'busyidle':
      return 'busy';
    case 'donotdisturb':
      return 'do-not-disturb';
    case 'offline':
    case 'presenceunknown':
      return 'offline';
    default:
      return undefined;
  }
};
