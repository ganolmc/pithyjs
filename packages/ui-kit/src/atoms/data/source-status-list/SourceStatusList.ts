/** @codex
{
  "id": "pithy.ui-kit.source-status-list",
  "title": "<SourceStatusList> Data Component",
  "category": "feature",
  "risk": "low"
}
*/

import { untrack } from '@pithyjs/signals';
import {
  bindAlways,
  hasReactive,
  readReactive,
  type Reactive,
} from '../../../shared/clickable';
import type { SemanticColor } from '../../../shared/types';
import { Badge } from '../../content/badge/Badge';
import { Text } from '../../content/text/Text';
import { ago, clock, toDate } from '../metric-frame/format';

/** @codexApi {"parent":"pithy.ui-kit.source-status-list","name":"SOURCE_STATUSES","stability":"experimental","signature":"readonly ['live', 'quiet', 'silent', 'down', 'unknown']"} */
export const SOURCE_STATUSES = [
  'live',
  'quiet',
  'silent',
  'down',
  'unknown',
] as const;

/** @codexApi {"parent":"pithy.ui-kit.source-status-list","name":"SourceStatusKind","stability":"experimental","signature":"type SourceStatusKind = 'live' | 'quiet' | 'silent' | 'down' | 'unknown'"} */
export type SourceStatusKind = (typeof SOURCE_STATUSES)[number];

/** @codexApi {"parent":"pithy.ui-kit.source-status-list","name":"SourceStatus","stability":"experimental","signature":"interface SourceStatus"} */
export interface SourceStatus {
  /** Stable key: keeps the row across updates and is written to `data-source-id`. */
  id: string;
  /** Producer name, shown as text and as the row's `title`. */
  name: string;
  status: SourceStatusKind;
  /**
   * Last event: a `Date`, or an ISO-8601 date-time with `Z` or an offset.
   * Absent (`null`, `undefined` or `''`) prints "never", except on a row with
   * a `responseTimeMs` or with status `unknown` (not proof that nothing
   * happened), which prints nothing. Any other value, a date alone included,
   * prints nothing.
   */
  lastEventAt?: Date | string | null;
  /** Events in the last 24 hours. Absent, negative or non-finite omits the count. */
  count24h?: number;
  /**
   * How long a reachability check took, printed after the status as e.g.
   * "212 ms" (read as "Response time 212 milliseconds"). Absent, negative
   * or non-finite omits it.
   */
  responseTimeMs?: number;
}

/** @codexApi {"parent":"pithy.ui-kit.source-status-list","name":"SourceStatusListProps","stability":"experimental","signature":"interface SourceStatusListProps"} */
export interface SourceStatusListProps {
  /** The rows. On a change only the rows whose content changed are rebuilt. */
  sources: Reactive<readonly SourceStatus[]>;
  /** Accessible name of the list. Leave it out inside a titled frame, which already names the section. */
  label?: string;
  /** Overrides the printed words (default Live, Quiet, Silent, Down, Unknown). */
  statusLabels?: Partial<Record<SourceStatusKind, string>>;
  /**
   * Clock for the "ago" text, read on every update of `sources` and whenever
   * a signal it reads changes; pass `() => tick()` to keep it current, as for
   * MetricFrame's `now`.
   */
  now?: () => Date;
  /** Element id for the list. */
  id?: string;
}

const isStatus = (v: unknown): v is SourceStatusKind =>
  (SOURCE_STATUSES as readonly unknown[]).includes(v);

const STATUS_COLOR: Record<SourceStatusKind, SemanticColor> = {
  live: 'success',
  quiet: 'warning',
  silent: 'danger',
  down: 'danger',
  unknown: 'secondary',
};

const STATUS_WORD: Record<SourceStatusKind, string> = {
  live: 'Live',
  quiet: 'Quiet',
  silent: 'Silent',
  down: 'Down',
  // The gateway's "unreachable or unmeasured": not proof of no events.
  unknown: 'Unknown',
};

type Part = { el: Node; destroy: () => void };
type Row = {
  el: HTMLElement;
  parts: Part[];
  sig: string;
  /** The `<time>` a clock tick rewrites in place, and the text it shows. */
  last?: HTMLElement;
  lastText: string | null;
};
type View = {
  status: SourceStatusKind;
  word: string;
  name: string;
  when: Date | undefined;
  /** Null: nothing printed (a timed row with no last event). */
  lastText: string | null;
  count: number | undefined;
  ms: number | undefined;
  sig: string;
};

/**
 * One row per telemetry source: status dot, name, status word, response
 * time, last event and 24h count. A plain list; wrap it in a
 * {@link MetricFrame} for a surface and states. The word is always printed,
 * so colour is never the only carrier and the dot is decorative.
 *
 * @param props - {@link SourceStatusListProps}
 * @returns The `<ul class="ui-source-status">` and its `destroy` teardown.
 *
 * @example
 * ```ts
 * const { el, destroy } = SourceStatusList({
 *   sources: [
 *     { id: 'web', name: 'Web tracker', status: 'live', lastEventAt: '2026-11-19T08:12:00Z', count24h: 1204 },
 *     { id: 'mobile', name: 'Mobile SDK', status: 'unknown' },
 *   ],
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.source-status-list","name":"SourceStatusList","stability":"experimental","signature":"(props: SourceStatusListProps) => { el: HTMLElement; destroy: () => void }"} */
export function SourceStatusList({
  sources,
  label,
  statusLabels,
  now = () => new Date(),
  id,
}: SourceStatusListProps): { el: HTMLElement; destroy: () => void } {
  const list = document.createElement('ul');
  list.className = 'ui-source-status';
  // list-style: none drops list semantics in WebKit unless the role is explicit.
  list.setAttribute('role', 'list');
  if (typeof label === 'string' && label.trim()) {
    list.setAttribute('aria-label', label);
  }
  if (id) list.id = id;

  let warnedStatus = false;
  let warnedCount = false;
  let warnedMs = false;
  let warnedEntry = false;
  const statusOf = (raw: unknown): SourceStatusKind => {
    if (isStatus(raw)) return raw;
    if (import.meta.env?.DEV && !warnedStatus) {
      warnedStatus = true;
      console.warn(
        `[<SourceStatusList>] Invalid status: "${String(raw)}". Expected one of: ${SOURCE_STATUSES.join(', ')}. Falling back to "unknown".`
      );
    }
    return 'unknown';
  };
  const countOf = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
    if (import.meta.env?.DEV && !warnedCount) {
      warnedCount = true;
      console.warn(
        `[<SourceStatusList>] Invalid count24h: ${String(raw)}. Expected a finite number >= 0; the count is omitted.`
      );
    }
    return undefined;
  };
  const msOf = (raw: unknown): number | undefined => {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      return Math.round(raw);
    }
    if (import.meta.env?.DEV && !warnedMs) {
      warnedMs = true;
      console.warn(
        `[<SourceStatusList>] Invalid responseTimeMs: ${String(raw)}. Expected a finite number >= 0; the response time is omitted.`
      );
    }
    return undefined;
  };

  let warnedSources = false;
  const listOf = (raw: unknown): readonly unknown[] => {
    if (Array.isArray(raw)) return raw;
    if (
      raw !== undefined &&
      raw !== null &&
      import.meta.env?.DEV &&
      !warnedSources
    ) {
      warnedSources = true;
      console.warn(
        `[<SourceStatusList>] Invalid sources: ${Object.prototype.toString.call(raw)}. Expected an array; no rows are rendered.`
      );
    }
    return [];
  };

  const dropRow = (row: Row): void => {
    for (const part of row.parts) {
      try {
        part.destroy();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.error(
            '[<SourceStatusList>] a part threw during teardown',
            err
          );
        }
      }
    }
    row.el.remove();
  };

  // Rows by key. A row whose content is unchanged is kept, so its live dot
  // keeps pulsing and a text selection in it survives a poll.
  let rows = new Map<string, Row>();
  const dropRows = (): void => {
    for (const row of rows.values()) dropRow(row);
    rows = new Map();
  };

  // Everything a row prints; `sig` tells whether a kept row is still current.
  const viewOf = (s: SourceStatus, at: Date): View => {
    const status = statusOf(s.status);
    const word = statusLabels?.[status] ?? STATUS_WORD[status];
    const name = String(s.name ?? '');
    const when = toDate(s.lastEventAt ?? undefined);
    const ms = msOf(s.responseTimeMs);
    // A value it cannot read is not proof that nothing arrived.
    const absent = s.lastEventAt == null || s.lastEventAt === '';
    const lastText = when
      ? `${clock(when, at)} · ${ago(when, at)}`
      : absent && ms === undefined && status !== 'unknown'
        ? 'never'
        : null;
    const count = countOf(s.count24h);
    // Not the clock text itself: a tick updates the kept `<time>` in place.
    const sig = JSON.stringify([
      s.id ?? null,
      status,
      word,
      name,
      when?.toISOString() ?? null,
      when ? 'time' : lastText,
      count ?? null,
      ms ?? null,
    ]);
    return { status, word, name, when, lastText, count, ms, sig };
  };

  const buildRow = (
    id: unknown,
    { status, word, name, when, lastText, count, ms, sig }: View
  ): Row => {
    const color = STATUS_COLOR[status];

    const parts: Part[] = [];
    const add = (part: Part, cls: string, parent: HTMLElement): void => {
      (part.el as HTMLElement).classList.add(cls);
      parent.appendChild(part.el);
      parts.push(part);
    };

    const row = document.createElement('li');
    row.className = 'ui-source-status-row';
    if (typeof id === 'string' && id) row.dataset.sourceId = id;
    row.dataset.status = status;

    // label "" marks the dot decorative: the printed word carries the status.
    add(
      Badge({ dot: true, pulse: status === 'live', color, label: '' }),
      'ui-source-status-dot',
      row
    );

    const nameText = Text({
      as: 'span',
      size: 'sm',
      weight: 'medium',
      text: name,
    });
    (nameText.el as HTMLElement).title = name;
    add(nameText, 'ui-source-status-name', row);

    // Word, last event and count wrap as one group, so a long translated
    // word moves to its own line instead of squeezing the name out.
    const meta = document.createElement('span');
    meta.className = 'ui-source-status-meta';
    row.appendChild(meta);

    add(
      Badge({ variant: 'subtle', size: 'sm', color, text: word }),
      'ui-source-status-word',
      meta
    );

    if (ms !== undefined) {
      const time = Text({
        as: 'span',
        size: 'xs',
        color: 'text-muted',
        text: '',
      });
      // Heard as "Response time 212 milliseconds", seen as "212 ms":
      // screen readers rarely announce an <abbr title>.
      const hidden = (text: string): HTMLElement => {
        const span = document.createElement('span');
        span.className = 'ui-source-status-time-label';
        span.textContent = text;
        return span;
      };
      const unit = document.createElement('span');
      unit.setAttribute('aria-hidden', 'true');
      unit.textContent = 'ms';
      (time.el as HTMLElement).replaceChildren(
        hidden('Response time '),
        `${ms} `,
        unit,
        hidden(' milliseconds')
      );
      add(time, 'ui-source-status-time', meta);
    }

    let last: HTMLElement | undefined;
    if (when && lastText !== null) {
      const time = Text({
        as: 'time',
        size: 'xs',
        color: 'text-muted',
        datetime: when.toISOString(),
        text: lastText,
      });
      add(time, 'ui-source-status-last', meta);
      last = time.el as HTMLElement;
    } else if (lastText !== null) {
      add(
        Text({ as: 'span', size: 'xs', color: 'text-muted', text: lastText }),
        'ui-source-status-last',
        meta
      );
    }

    if (count !== undefined) {
      add(
        Text({
          as: 'span',
          size: 'xs',
          color: 'text-muted',
          text: `${count} in 24h`,
        }),
        'ui-source-status-count',
        meta
      );
    }
    return { el: row, parts, sig, last, lastText };
  };

  const stop = bindAlways(hasReactive(sources), () => {
    const next = listOf(readReactive(sources));
    const at = now();
    // untrack keeps the row builders from subscribing this effect: only
    // `sources` and a signal read by `now` drive an update.
    untrack(() => {
      const kept = new Map<string, Row>();
      const order: HTMLElement[] = [];
      next.forEach((s, i) => {
        if (typeof s !== 'object' || s === null) {
          if (import.meta.env?.DEV && !warnedEntry) {
            warnedEntry = true;
            console.warn(
              `[<SourceStatusList>] Invalid source: ${String(s)}. Expected an object; the entry is skipped.`
            );
          }
          return;
        }
        const src = s as SourceStatus;
        // A missing or repeated id falls back to the position.
        let key =
          typeof src.id === 'string' && src.id ? `id:${src.id}` : `at:${i}`;
        if (kept.has(key)) key = `at:${i}`;
        const view = viewOf(src, at);
        const prev = rows.get(key);
        const row =
          prev && prev.sig === view.sig ? prev : buildRow(src.id, view);
        if (row === prev) {
          rows.delete(key);
          if (row.last && row.lastText !== view.lastText) {
            row.last.textContent = view.lastText;
            row.lastText = view.lastText;
          }
        }
        kept.set(key, row);
        order.push(row.el);
      });
      dropRows();
      rows = kept;
      // Move only rows out of place: re-inserting a node restarts its pulse.
      order.forEach((el, i) => {
        if (list.children[i] !== el) {
          list.insertBefore(el, list.children[i] ?? null);
        }
      });
    });
  });

  let destroyed = false;
  return {
    el: list,
    destroy: (): void => {
      if (destroyed) return;
      destroyed = true;
      try {
        stop();
      } catch (err) {
        if (import.meta.env?.DEV) {
          console.error(
            '[<SourceStatusList>] the effect threw during teardown',
            err
          );
        }
      }
      dropRows();
    },
  };
}
