/**
 * Shallow comparisons used to tell whether reported data actually changed
 */

/**
 * Compare two values the way a field of a person changes: by identity, or element by
 * element for arrays such as `businessPhones`.
 *
 * @param left - First value
 * @param right - Second value
 * @returns True when both are the same value, or arrays holding the same items in order
 */
export const isSameFieldValue = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) {
    return true;
  }

  return (
    Array.isArray(left) &&
    Array.isArray(right) &&
    left.length === right.length &&
    left.every((item, index) => Object.is(item, right[index]))
  );
};

/**
 * Whether two objects hold the same field values, regardless of object identity.
 *
 * @param left - First object, or `null`
 * @param right - Second object, or `null`
 * @returns True when both are `null`, the same object, or have equal fields
 */
export const isSameRecord = (left: object | null, right: object | null): boolean => {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);

  return (
    leftKeys.length === Object.keys(rightRecord).length &&
    leftKeys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(rightRecord, key) &&
        isSameFieldValue(leftRecord[key], rightRecord[key])
    )
  );
};

/**
 * Whether two lists hold objects with the same field values in the same order.
 *
 * @param left - First list
 * @param right - Second list
 * @returns True when the lists have the same length and equal entries
 */
export const isSameRecordList = (left: readonly object[], right: readonly object[]): boolean =>
  left === right ||
  (left.length === right.length && left.every((item, index) => isSameRecord(item, right[index])));
