/** @codex
{
  "id": "pithy.ui-kit.stat-tile",
  "title": "<StatTile> Data Component",
  "category": "feature",
  "risk": "low"
}
*/

import { untrack } from '@pithyjs/signals';
import {
  bindReactive,
  hasReactive,
  readReactive,
  textOf,
  type Reactive,
} from '../../../shared/clickable';
import type { SemanticColor } from '../../../shared/types';
import { Badge } from '../../content/badge/Badge';
import { Stat } from '../../content/stat/Stat';
import {
  MetricFrame,
  type MetricFrameProps,
  type MetricMessages,
  type MetricState,
} from '../metric-frame/MetricFrame';

/** @codexApi {"parent":"pithy.ui-kit.stat-tile","name":"DELTA_TONES","stability":"experimental","signature":"readonly ['good', 'bad', 'neutral']"} */
export const DELTA_TONES = ['good', 'bad', 'neutral'] as const;

/** @codexApi {"parent":"pithy.ui-kit.stat-tile","name":"DeltaTone","stability":"experimental","signature":"type DeltaTone = 'good' | 'bad' | 'neutral'"} */
export type DeltaTone = (typeof DELTA_TONES)[number];

/** @codexApi {"parent":"pithy.ui-kit.stat-tile","name":"StatTileDelta","stability":"experimental","signature":"interface StatTileDelta"} */
export interface StatTileDelta {
  /** Badge text. Put the direction in it ("+4 pts", "−2%"): colour alone must not carry it. */
  text: string;
  /** Whether the change is good, bad or neither — the caller decides, the tile only paints it. */
  tone: DeltaTone;
  /** Spoken in place of `text`, e.g. "Up 4 points, improving": the badge is hidden from assistive tech and this is read as visually hidden text. */
  label?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.stat-tile","name":"StatTileProps","stability":"experimental","signature":"interface StatTileProps"} */
export interface StatTileProps {
  /** Printed under the value; also the frame's title, shown only when the body is hidden (loading, empty, error). */
  label: string;
  /** Formatted value including its unit: "38%", "14 min". */
  value: Reactive<string>;
  /** Supporting note under the label. */
  description?: Reactive<string>;
  /** Change against the previous window; absent or `undefined` shows no badge. */
  delta?: Reactive<StatTileDelta | undefined>;
  /** Semantic colour of the value. */
  color?: SemanticColor | (() => SemanticColor);
  /** Default `"ready"`; see {@link MetricFrameProps.state}. */
  state?: Reactive<MetricState>;
  /** Human sample size, e.g. "12 of 41 sessions". */
  sampleSize?: Reactive<string | undefined>;
  /** When the numbers were computed: a `Date`, or an ISO-8601 date-time with `Z` or an offset; any other value shows no stamp. */
  asOf?: Reactive<Date | string | undefined>;
  /** Reason for `empty`, text for `error`, note for `stale`. */
  message?: Reactive<string | undefined>;
  /** A message per state, over `message`; see {@link MetricFrameProps.messages}. */
  messages?: MetricMessages;
  /** Clock for the frame's "as of" and "ago"; see {@link MetricFrameProps.now} to keep them current. */
  now?: () => Date;
  /** Larger value and a stronger border. */
  emphasis?: boolean;
  /** Heading level of the frame title (default 3). */
  level?: MetricFrameProps['level'];
  /** Element id for the root. */
  id?: string;
}

const isTone = (v: unknown): v is DeltaTone =>
  (DELTA_TONES as readonly unknown[]).includes(v);

const TONE_BADGE = {
  good: { color: 'success', variant: 'subtle' },
  bad: { color: 'danger', variant: 'subtle' },
  neutral: { color: 'info', variant: 'outline' },
} as const;

/**
 * A dashboard KPI tile: a {@link Stat} (value over label) and an optional delta
 * badge, inside a {@link MetricFrame} that owns the loading, empty, stale and
 * error states and the sample-size / "as of" footer.
 *
 * @param props - {@link StatTileProps}
 * @returns The frame element (class `ui-stat-tile-frame`) and its `destroy` teardown.
 *
 * @example
 * ```ts
 * const { el, destroy } = StatTile({
 *   label: 'Completion',
 *   value: '38%',
 *   delta: { text: '+4 pts', tone: 'good', label: 'Up 4 points' },
 *   sampleSize: '12 of 41 sessions',
 *   asOf: '2026-11-19T08:12:00Z',
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.stat-tile","name":"StatTile","stability":"experimental","signature":"(props: StatTileProps) => { el: HTMLElement; destroy: () => void }"} */
export function StatTile({
  label,
  value,
  description,
  delta,
  color,
  state,
  sampleSize,
  asOf,
  message,
  messages,
  now,
  emphasis,
  level,
  id,
}: StatTileProps): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  const wrap = document.createElement('div');
  wrap.className = 'ui-stat-tile';

  // One string for both: a JS caller's number must not print in the Stat and
  // leave the heading, which takes strings only, empty.
  const name = textOf(label) ?? '';
  const stat = Stat({ value, label: name, description, color });
  // The frame's visually hidden heading already names the tile, so the visible
  // label is not read a second time ("Completion, 38%, Completion").
  stat.el.querySelector('.ui-stat-label')?.setAttribute('aria-hidden', 'true');
  wrap.appendChild(stat.el);
  disposers.push(stat.destroy);

  // An unknown tone falls back to "neutral", warning once.
  let warned = false;
  const toneOf = (raw: unknown): DeltaTone => {
    if (isTone(raw)) return raw;
    if (import.meta.env?.DEV && !warned) {
      warned = true;
      console.warn(
        `[<StatTile>] Invalid tone: "${String(raw)}". Expected one of: ${DELTA_TONES.join(', ')}. Falling back to "neutral".`
      );
    }
    return 'neutral';
  };

  // The badge's colour and variant are static props, so any change of delta
  // rebuilds it. `delta.label` is exposed as hidden text beside the badge: an
  // aria-label on Badge's role-less span is ignored by assistive tech.
  let parts: Array<{ el: Node; destroy?: () => void }> = [];
  const dropDelta = (): void => {
    for (const part of parts) {
      part.el.parentNode?.removeChild(part.el);
      part.destroy?.();
    }
    parts = [];
  };
  disposers.push(
    bindReactive(hasReactive(delta), () => {
      const d = readReactive(delta);
      dropDelta();
      if (!d) return;
      const text = typeof d.text === 'string' ? d.text : String(d.text ?? '');
      const spoken = textOf(d.label)?.trim() || undefined;
      const badge = untrack(() =>
        Badge({ ...TONE_BADGE[toneOf(d.tone)], size: 'sm', text })
      );
      const badgeEl = badge.el as HTMLElement;
      badgeEl.classList.add('ui-stat-tile-delta');
      wrap.appendChild(badgeEl);
      parts.push(badge);
      if (spoken) {
        badgeEl.setAttribute('aria-hidden', 'true');
        const hidden = document.createElement('span');
        hidden.className = 'u-sr-only ui-stat-tile-delta-label';
        hidden.textContent = spoken;
        wrap.appendChild(hidden);
        parts.push({ el: hidden });
      }
    })
  );
  disposers.push(dropDelta);

  const frame = MetricFrame({
    label: name,
    labelHidden: true,
    content: wrap,
    state,
    sampleSize,
    asOf,
    message,
    messages,
    now,
    emphasis,
    level,
    id,
  });
  frame.el.classList.add('ui-stat-tile-frame');
  disposers.push(frame.destroy);

  let destroyed = false;
  return {
    el: frame.el,
    destroy: (): void => {
      if (destroyed) return;
      destroyed = true;
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error('[<StatTile>] a disposer threw during teardown', err);
          }
        }
      }
      disposers.length = 0;
    },
  };
}
