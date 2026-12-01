/** @codex
{
  "id": "pithy.ui-kit.metric-frame",
  "title": "<MetricFrame> Data Component",
  "category": "feature",
  "risk": "low"
}
*/

import { captureChildren, declareSlots, readChildPayload } from '@pithyjs/core';
import {
  bindAlways,
  hasReactive,
  readReactive,
  textOf,
  type Reactive,
} from '../../../shared/clickable';
import { nextUid } from '../../../shared/common';
import { Heading } from '../../content/heading/Heading';
import { Text } from '../../content/text/Text';
import { ago, clock, toDate } from './format';

/** @codexApi {"parent":"pithy.ui-kit.metric-frame","name":"METRIC_STATES","stability":"experimental","signature":"readonly ['ready', 'loading', 'empty', 'stale', 'error']"} */
export const METRIC_STATES = [
  'ready',
  'loading',
  'empty',
  'stale',
  'error',
] as const;

/** @codexApi {"parent":"pithy.ui-kit.metric-frame","name":"MetricState","stability":"experimental","signature":"type MetricState = 'ready' | 'loading' | 'empty' | 'stale' | 'error'"} */
export type MetricState = (typeof METRIC_STATES)[number];

/** A message for each state that shows one; see {@link MetricFrameProps.messages}. */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame","name":"MetricMessages","stability":"experimental","signature":"type MetricMessages = Partial<Record<'empty' | 'error' | 'stale', string>>"} */
export type MetricMessages = Partial<
  Record<'empty' | 'error' | 'stale', string>
>;

/** @codexApi {"parent":"pithy.ui-kit.metric-frame","name":"MetricFrameProps","stability":"experimental","signature":"interface MetricFrameProps"} */
export interface MetricFrameProps {
  /** Accessible name; also the visible title unless `labelHidden`. */
  label: string;
  /**
   * The widget. Strings are inserted as text (never HTML); a `Node` is appended
   * as-is; a `{ el, destroy }` pair mounts a ui-kit component and its cleanup is
   * chained. Omit to render projected children instead.
   */
  content?:
    | string
    | Node
    | { el: HTMLElement | DocumentFragment; destroy?: () => void };
  /** Default `"ready"`. */
  state?: Reactive<MetricState>;
  /** Human sample size, e.g. "12 of 41 sessions". Shown in `ready` and `stale` only; unset or empty shows nothing. */
  sampleSize?: Reactive<string | undefined>;
  /** When the numbers were computed: a `Date`, or an ISO-8601 date-time with `Z` or an offset. Shown in `ready` and `stale` only; any other value, a date alone included, counts as unset. */
  asOf?: Reactive<Date | string | undefined>;
  /** Reason for `empty`, text for `error`; optional note for `stale`. */
  message?: Reactive<string | undefined>;
  /**
   * A message per state, used over `message` in that state: e.g.
   * `{ error: "Couldn't load this metric.", empty: 'No exports yet.' }`.
   * A state it does not name falls back to `message`.
   */
  messages?: MetricMessages;
  /**
   * Clock for "as of" and "ago". The frame has no timer: it reads `now` when
   * `state` or `asOf` change, and whenever a signal that `now` reads changes. Pass `() => tick()`, with `tick` a signal your page updates
   * every minute, to keep "12 min ago" and the day check current on a page
   * left open.
   */
  now?: () => Date;
  /** Visually hide the title while the body shows (`ready`, `stale`); it always names the section. */
  labelHidden?: boolean;
  /** Visual priority inside its panel (stronger border). */
  emphasis?: boolean;
  /** Heading level of the title (default 3). */
  level?: 2 | 3 | 4 | 5 | 6;
  /** Element id for the root. */
  id?: string;
}

const isState = (v: unknown): v is MetricState =>
  (METRIC_STATES as readonly unknown[]).includes(v);

const STATE_NOTICE: Record<MetricState, string> = {
  ready: '',
  loading: '',
  empty: 'No data yet',
  stale: 'Stale',
  error: 'Could not load',
};

/** The states whose body shows numbers, and so the meta line that qualifies them. */
const showsNumbers = (s: MetricState): boolean =>
  s === 'ready' || s === 'stale';

/**
 * Frame every metric widget sits in: a title, the body, a notice line for the
 * non-ready states and a meta line with the sample size and the "as of" stamp
 * beside the numbers they qualify. The meta line shows only what was given,
 * and only while numbers show (`ready`, `stale`): a frame with neither, or in
 * `loading`, `empty` or `error`, has no meta line, so no placeholder reads as
 * a value. The frame owns loading, empty, stale and error so the widget
 * inside stays dumb.
 *
 * @param props - {@link MetricFrameProps}
 * @returns The frame element and its `destroy` teardown (also destroys owned content).
 *
 * @example
 * ```ts
 * const { el, destroy } = MetricFrame({
 *   label: 'Median response',
 *   content: Stat({ value: '4.2 s', label: 'p50' }),
 *   sampleSize: '12 of 41 sessions',
 *   asOf: '2026-11-19T08:12:00Z',
 * });
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.metric-frame","name":"MetricFrame","stability":"experimental","signature":"(props: MetricFrameProps) => { el: HTMLElement; destroy: () => void }"} */
export function MetricFrame({
  label,
  content,
  state = 'ready',
  sampleSize,
  asOf,
  message,
  messages,
  now = () => new Date(),
  labelHidden = false,
  emphasis = false,
  level = 3,
  id,
}: MetricFrameProps): { el: HTMLElement; destroy: () => void } {
  const disposers: Array<() => void> = [];

  // An unknown state falls back to "ready", warning once.
  let warned = false;
  const readState = (): MetricState => {
    const s = readReactive(state);
    if (isState(s)) return s;
    if (import.meta.env?.DEV && !warned) {
      warned = true;
      console.warn(
        `[<MetricFrame>] Invalid state: "${String(s)}". Expected one of: ${METRIC_STATES.join(', ')}. Falling back to "ready".`
      );
    }
    return 'ready';
  };

  // Claim projected children before building inner components, or the first
  // Heading/Text adopts them. Only when a payload is addressed to this call.
  const payload = readChildPayload();
  const projected =
    payload.projected || payload.astNodes || payload.slot
      ? captureChildren()
      : undefined;
  // Named-only content may be an ambient parent's: mark it read, never consume it.
  if (!projected && payload.named) declareSlots();

  const root = document.createElement('section');
  root.className = 'ui-metric-frame';
  if (emphasis) root.dataset.emphasis = 'true';
  if (id) root.id = id;
  const headingId = nextUid('ui-metric-frame');
  root.setAttribute('aria-labelledby', headingId);

  // A static prop is set once; an accessor is tracked by the Text it feeds.
  const bound = <T>(sources: unknown[], compute: () => T): T | (() => T) =>
    hasReactive(...sources) ? compute : compute();

  const head = document.createElement('header');
  head.className = 'ui-metric-frame-head';
  const heading = Heading({
    level,
    size: 'sm',
    weight: 'medium',
    color: 'text-muted',
    class: labelHidden ? 'ui-metric-frame-title-hidden' : undefined,
    text: label,
  });
  (heading.el as HTMLElement).id = headingId;
  head.appendChild(heading.el);
  disposers.push(heading.destroy);
  const stateTag = Text({
    as: 'span',
    size: 'xs',
    weight: 'medium',
    class: 'ui-metric-frame-state',
    text: bound([state], () => STATE_NOTICE[readState()]),
  });
  head.appendChild(stateTag.el);
  disposers.push(stateTag.destroy);
  root.appendChild(head);

  const body = document.createElement('div');
  body.className = 'ui-metric-frame-body';
  if (typeof content === 'string') {
    body.textContent = content;
  } else if (isNode(content)) {
    body.appendChild(content);
  } else if (content && typeof content === 'object' && 'el' in content) {
    body.appendChild(content.el);
    if (typeof content.destroy === 'function') disposers.push(content.destroy);
  }
  if (projected) {
    if (content == null) {
      body.appendChild(projected.el);
      disposers.push(projected.destroy);
    } else {
      projected.destroy();
    }
  }
  root.appendChild(body);

  const skeleton = document.createElement('div');
  skeleton.className = 'ui-metric-frame-skeleton';
  skeleton.setAttribute('aria-hidden', 'true');
  root.appendChild(skeleton);

  /** The state's own message when `messages` names one, else `message`. */
  const messageFor = (st: MetricState): string | undefined => {
    const own =
      messages && Object.prototype.hasOwnProperty.call(messages, st)
        ? (messages as Record<string, unknown>)[st]
        : undefined;
    return textOf(own) ?? textOf(readReactive(message));
  };

  const notice = Text({
    as: 'p',
    size: 'sm',
    class: 'ui-metric-frame-notice',
    text: bound([state, message], () => messageFor(readState()) ?? ''),
  });
  root.appendChild(notice.el);
  disposers.push(notice.destroy);

  // Always rendered, so a change of state is announced even when the visible
  // notice is hidden or carries no message.
  const live = Text({
    as: 'span',
    class: 'u-sr-only ui-metric-frame-live',
    text: bound([state, message], () => {
      const st = readState();
      const note = st === 'loading' ? 'Loading' : STATE_NOTICE[st];
      const msg = messageFor(st);
      return note && msg ? `${note}: ${msg}` : note;
    }),
  });
  (live.el as HTMLElement).setAttribute('role', 'status');
  root.appendChild(live.el);
  disposers.push(live.destroy);

  const meta = document.createElement('footer');
  meta.className = 'ui-metric-frame-meta';
  const sample = Text({
    as: 'span',
    size: 'xs',
    color: 'text-muted',
    class: 'ui-metric-frame-sample',
    text: bound([state, sampleSize], () =>
      showsNumbers(readState()) ? (textOf(readReactive(sampleSize)) ?? '') : ''
    ),
  });
  meta.appendChild(sample.el);
  disposers.push(sample.destroy);
  const stamp = document.createElement('time');
  stamp.className = 'ui-text u-text-xs ui-metric-frame-asof';
  meta.appendChild(stamp);
  root.appendChild(meta);

  // Always tracked, even for static props: `now` may read a ticking signal.
  disposers.push(
    bindAlways(hasReactive(state, asOf, sampleSize), () => {
      const s = readState();
      root.dataset.state = s;
      body.setAttribute('aria-busy', s === 'loading' ? 'true' : 'false');
      const at = showsNumbers(s) ? toDate(readReactive(asOf)) : undefined;
      // Nothing given, or no numbers showing: no meta line at all.
      meta.hidden =
        !at && !(showsNumbers(s) && textOf(readReactive(sampleSize)));
      if (!at) {
        stamp.textContent = '';
        stamp.removeAttribute('datetime');
        return;
      }
      stamp.dateTime = at.toISOString();
      const n = now();
      const text =
        s === 'stale'
          ? `as of ${clock(at, n)} · ${ago(at, n)}`
          : `as of ${clock(at, n)}`;
      // A tick that leaves the text alone keeps its node, and any selection.
      if (stamp.textContent !== text) stamp.textContent = text;
    })
  );

  let destroyed = false;
  return {
    el: root,
    destroy: (): void => {
      if (destroyed) return;
      destroyed = true;
      for (const dispose of disposers) {
        try {
          dispose();
        } catch (err) {
          if (import.meta.env?.DEV) {
            console.error(
              '[<MetricFrame>] a disposer threw during teardown',
              err
            );
          }
        }
      }
      disposers.length = 0;
      root.replaceChildren();
    },
  };
}

/**
 * A node from any realm: a same-origin iframe's node fails `instanceof Node`
 * here but inserts fine. Real nodes inherit the brand from `Node.prototype`;
 * a look-alike object carries it as own properties (same test as core's
 * `isRenderableComponentEl`).
 */
function isNode(value: unknown): value is Node {
  if (typeof Node === 'function' && value instanceof Node) return true;
  if (typeof value !== 'object' || value === null) return false;
  const own = (key: string) => Object.prototype.hasOwnProperty.call(value, key);
  if (own('nodeType') || own('nodeName') || own('cloneNode')) return false;
  const candidate = value as Partial<Node>;
  return (
    typeof candidate.nodeType === 'number' &&
    typeof candidate.nodeName === 'string' &&
    typeof candidate.cloneNode === 'function'
  );
}
