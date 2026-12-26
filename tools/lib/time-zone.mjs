/**
 * Conversion of a local wall-clock time to UTC, using the time zone data built into Node.
 */

const LOCAL_DATE_TIME_PATTERN = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const LOCAL_MINUTE_LENGTH = 'YYYY-MM-DDTHH:MM'.length;
const LABEL_LOCALE = 'en-GB';

function toIsoMinute(epochMs) {
  return new Date(epochMs).toISOString().slice(0, LOCAL_MINUTE_LENGTH);
}

/** Splits a local date-time and gives the epoch it would have if it were UTC. */
function parseLocalDateTime(localDateTime) {
  const match = LOCAL_DATE_TIME_PATTERN.exec(String(localDateTime));
  if (match === null) {
    throw new Error('the local date and time must be written YYYY-MM-DDTHH:MM');
  }
  const [, date, time] = match;
  const epochAsUtc = Date.parse(`${date}T${time}:00Z`);
  const isRealDate = !Number.isNaN(epochAsUtc) && toIsoMinute(epochAsUtc) === `${date}T${time}`;
  if (!isRealDate) {
    throw new Error('the local date and time is not a real date');
  }
  return { epochAsUtc, time };
}

function createZoneFormatter(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
  } catch (error) {
    throw new Error('unknown time zone, expected a name such as Europe/Ljubljana', { cause: error });
  }
}

/** Offset of a zone from UTC at a given instant, positive east of Greenwich. */
function offsetMsAt(zoneFormatter, epochMs) {
  const parts = Object.fromEntries(
    zoneFormatter.formatToParts(epochMs).map(({ type, value }) => [type, Number(value)]),
  );
  const { year, month, day, hour, minute, second } = parts;
  return Date.UTC(year, month - 1, day, hour, minute, second) - epochMs;
}

/**
 * Converts a local date-time to UTC.
 * When clocks go back and the time happens twice, the first occurrence is used.
 *
 * @param {string} localDateTime `YYYY-MM-DDTHH:MM` as shown by a clock on the spot.
 * @param {string} timeZone IANA name, such as `Europe/Ljubljana`.
 * @returns {string} `YYYY-MM-DDTHH:MM:SSZ`.
 * @throws {Error} When the date, the zone or the combination does not exist.
 */
export function localDateTimeToUtc(localDateTime, timeZone) {
  const { epochAsUtc } = parseLocalDateTime(localDateTime);
  const zoneFormatter = createZoneFormatter(timeZone);

  // The offsets one day before and after cover both sides of any clock change.
  const candidates = [epochAsUtc - MILLISECONDS_PER_DAY, epochAsUtc + MILLISECONDS_PER_DAY]
    .map((nearbyEpoch) => epochAsUtc - offsetMsAt(zoneFormatter, nearbyEpoch))
    .filter((candidate) => candidate + offsetMsAt(zoneFormatter, candidate) === epochAsUtc);

  if (candidates.length === 0) {
    throw new Error('this local time does not exist: clocks skipped it that day');
  }
  return `${toIsoMinute(Math.min(...candidates))}:00Z`;
}

/**
 * Formats the labels shown on screen for a local date-time.
 * @param {string} localDateTime `YYYY-MM-DDTHH:MM`.
 * @returns {{ localDateLabel: string, localTimeLabel: string }} e.g. `14 March 2024`, `21:30`.
 */
export function formatLocalLabels(localDateTime) {
  const { epochAsUtc, time } = parseLocalDateTime(localDateTime);
  const localDateLabel = new Intl.DateTimeFormat(LABEL_LOCALE, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(epochAsUtc);
  return { localDateLabel, localTimeLabel: time };
}
