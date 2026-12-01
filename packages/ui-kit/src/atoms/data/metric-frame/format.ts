/** @codex
{
  "id": "pithy.ui-kit.metric-frame-format",
  "title": "MetricFrame Time Formatting",
  "category": "feature",
  "risk": "low"
}
*/

const pad = (n: number): string => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const hhmm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Days since 1970-01-01 for a proleptic Gregorian date, by arithmetic: no
// intermediate Date, which would clip at the ±8.64e15 ms range edge (a valid
// instant on 19 Apr -271821 local time) and maps years 0–99 to 1900–1999.
const daysFromCivil = (year: number, month: number, day: number): number => {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * ((month + 9) % 12) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
};

const isLeap = (y: number): boolean =>
  y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);

const daysInMonth = (y: number, m: number): number =>
  m === 2 ? (isLeap(y) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;

// Counted on the local calendar labels, not elapsed time: a day a time zone
// skipped (Apia, 30 Dec 2011) still counts.
const dayNumber = (x: Date): number =>
  daysFromCivil(x.getFullYear(), x.getMonth() + 1, x.getDate());

const dayGap = (d: Date, now: Date): number => dayNumber(now) - dayNumber(d);

/**
 * Local time: "08:12" on the same day as `now`, "Thu 01:10" one to five days
 * before it, and the date otherwise ("12 Nov 09:00", "20 Nov 2025 09:00"), so
 * a stamp a week or more old, or on a later day, never reads as this week's.
 */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame-format","name":"clock","stability":"internal","signature":"(d: Date, now: Date) => string"} */
export function clock(d: Date, now: Date): string {
  const gap = dayGap(d, now);
  if (gap === 0) return hhmm(d);
  if (gap > 0 && gap < 6) return `${DAYS[d.getDay()]} ${hhmm(d)}`;
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear()
    ? `${date} ${hhmm(d)}`
    : `${date} ${d.getFullYear()} ${hhmm(d)}`;
}

const span = (min: number): string => {
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
};

// Clock skew between producer and viewer: this far ahead still reads "just now".
const SKEW_MIN = 5;

/** "just now", "12 min ago", "31h ago", "3d ago"; further ahead than the skew allowance, "in 2h". */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame-format","name":"ago","stability":"internal","signature":"(d: Date, now: Date) => string"} */
export function ago(d: Date, now: Date): string {
  const min = Math.round((now.getTime() - d.getTime()) / 60000);
  if (min < 1 && min >= -SKEW_MIN) return 'just now';
  return min > 0 ? `${span(min)} ago` : `in ${span(-min)}`;
}

// An ISO-8601 date-time with a zone: `new Date()` alone is lenient ("5" and
// "Nov 19" parse to 2001), reads a date-only string as UTC midnight, which is
// the previous day west of Greenwich, and rolls `02-30` and `T24:00` over.
// The year is four digits, or six with a sign as `toISOString()` writes
// outside 0000–9999.
const ISO_DATE_TIME =
  /^(\d{4}|[+-]\d{6})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-](\d{2}):(\d{2}))$/;

const isDateTime = (v: string): boolean => {
  const m = ISO_DATE_TIME.exec(v);
  if (!m) return false;
  const [, y, mo, d, h, mi, sec = '0', oh = '0', om = '0'] = m;
  if (y === '-000000') return false;
  const month = Number(mo);
  const day = Number(d);
  // Checked by arithmetic, not by building that midnight as a Date: a valid
  // instant with an offset can sit past the range edge before the offset applies.
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(Number(y), month) &&
    Number(h) < 24 &&
    Number(mi) < 60 &&
    Number(sec) < 60 &&
    Number(oh) < 24 &&
    Number(om) < 60
  );
};

/** A `Date` or an ISO-8601 date-time string with `Z` or an offset as a valid `Date`; anything else is `undefined`. */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame-format","name":"toDate","stability":"internal","signature":"(v: Date | string | undefined) => Date | undefined"} */
export function toDate(v: Date | string | undefined): Date | undefined {
  if (v === undefined) return undefined;
  if (typeof v === 'string' && !isDateTime(v.trim())) return undefined;
  const d = typeof v === 'string' ? new Date(v.trim()) : v;
  // Not `instanceof Date`: a Date from another window (an iframe) fails it.
  return Object.prototype.toString.call(d) === '[object Date]' &&
    !Number.isNaN(d.getTime())
    ? d
    : undefined;
}
