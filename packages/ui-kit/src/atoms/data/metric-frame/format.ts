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

const hhmm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Local time: "08:12" on the same day as `now`, "Thu 01:10" otherwise. */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame-format","name":"clock","stability":"internal","signature":"(d: Date, now: Date) => string"} */
export function clock(d: Date, now: Date): string {
  return d.toDateString() === now.toDateString()
    ? hhmm(d)
    : `${DAYS[d.getDay()]} ${hhmm(d)}`;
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

/** A `Date` or ISO string as a valid `Date`; anything unparsable is `undefined`. */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame-format","name":"toDate","stability":"internal","signature":"(v: Date | string | undefined) => Date | undefined"} */
export function toDate(v: Date | string | undefined): Date | undefined {
  if (v === undefined) return undefined;
  const d = typeof v === 'string' ? new Date(v) : v;
  // Not `instanceof Date`: a Date from another window (an iframe) fails it.
  return Object.prototype.toString.call(d) === '[object Date]' &&
    !Number.isNaN(d.getTime())
    ? d
    : undefined;
}
