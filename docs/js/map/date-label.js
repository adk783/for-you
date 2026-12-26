/** Date wording of the media view. */

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Writes an ISO date as '14 March 2025'. Works on the text itself, so no time zone can shift the day.
 * @param {string|null} isoDate 'YYYY-MM-DD' or null.
 * @returns {string|null} The label, or null when the date is missing or malformed.
 */
export function formatDateLabel(isoDate) {
  const match = ISO_DATE_PATTERN.exec(isoDate ?? '');
  const monthName = match && MONTH_NAMES[Number(match[2]) - 1];
  return monthName ? `${Number(match[3])} ${monthName} ${match[1]}` : null;
}
