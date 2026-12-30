import { describe, it, expect, vi } from 'vitest';

import { effect, signal } from '@pithyjs/signals';
import {
  captureChildren,
  html,
  onDestroy,
  lazy,
  refSignal,
} from '@pithyjs/core';
import { undeclaredSlotMessage } from '@pithyjs/compiler';
import { defaultConfig } from '../../core/src/config';
import {
  resetDuplicateSlotWarnings,
  resetUndeclaredSlotWarnings,
} from '../../core/src/compile/contentProjection';
import { For } from '../src/structural/For';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { Show } from '../src/structural/Show';
import { Button } from '../src/atoms/actions/button/Button';
import { Badge } from '../src/atoms/content/badge/Badge';
import { Card as UiCard } from '../src/organisms/content/Card';
import { Prose } from '../src/atoms/content/prose/Prose';
import { Callout } from '../src/atoms/content/callout/Callout';
import { MetricFrame } from '../src/atoms/data/metric-frame/MetricFrame';
import {
  createParity,
  mount,
  normalize,
  unmount,
  type Form,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

let destroyed: string[] = [];

function Card(props: Record<string, unknown>): Rendered {
  onDestroy(() => destroyed.push(String(props.title)));
  return html(
    '<article class="card"><h3>{{ title }}</h3><slot></slot><footer><slot name="footer"></slot></footer></article>',
    { title: props.title }
  );
}

function Meter(props: Record<string, unknown>): Rendered {
  return html('<meter [value]="value()">{{ value() }}</meter>', {
    value: props.value,
  });
}

function Twice(): Rendered {
  return html('<section><slot></slot><hr><slot></slot></section>', {});
}

const DUP_TEMPLATES = {
  Named: '<section><slot name="a"></slot><hr><slot name="a"></slot></section>',
  Fbs: '<section><slot><i>fb1</i></slot><hr><slot><i>fb2</i></slot></section>',
  SecondFb: '<section><slot></slot><hr><slot><i>fb2</i></slot></section>',
} as const;

/** Dev-compiled receivers with two slots of one name (BUG-185). */
const DevNamed = () => html(DUP_TEMPLATES.Named, {});
const DevFbs = () => html(DUP_TEMPLATES.Fbs, {});
const DevSecondFb = () => html(DUP_TEMPLATES.SecondFb, {});
/** The same receivers, build-compiled. */
const AotTwice = () =>
  renderAot('<section><slot></slot><hr><slot></slot></section>', {});
const AotNamed = () => renderAot(DUP_TEMPLATES.Named, {});
const AotFbs = () => renderAot(DUP_TEMPLATES.Fbs, {});
const AotSecondFb = () => renderAot(DUP_TEMPLATES.SecondFb, {});
const toggleTemplate =
  '<section><div @if="on()"><slot></slot></div><p @else><slot></slot></p></section>';
const crossTemplate =
  '<section><slot></slot><div @if="on()"><slot></slot></div></section>';
const DevCross = (p: Record<string, unknown>) =>
  html(crossTemplate, { on: p.on });
const AotCross = (p: Record<string, unknown>) =>
  renderAot(crossTemplate, { on: p.on });
const boundTemplate = `<section @error="err"><slot></slot><hr><slot><Card title="'kid'"></Card></slot><b @fallback>caught</b></section>`;
const DevBound = (p: Record<string, unknown>) =>
  html(boundTemplate, { err: p.err, Card });
const AotBound = (p: Record<string, unknown>) =>
  renderAot(boundTemplate, { err: p.err });
const DevToggle = (p: Record<string, unknown>) =>
  html(toggleTemplate, { on: p.on });
const AotToggle = (p: Record<string, unknown>) =>
  renderAot(toggleTemplate, { on: p.on });

/** Receivers with no `<slot name="footer">` in reach of the content (BUG-130). */
const BARE = '<section><slot></slot></section>';
const IF_FOOTED =
  '<section><div @if="on()"><slot name="footer"></slot></div></section>';
const DevBare = () => html(BARE, {});
const AotBare = () => renderAot(BARE, {});
const DevIfFooted = (p: Record<string, unknown>) =>
  html(IF_FOOTED, { on: p.on });
const AotIfFooted = (p: Record<string, unknown>) =>
  renderAot(IF_FOOTED, { on: p.on });

/** Renders its children itself and has no `<slot>`, like ui-kit's Card. */
function Kids(): Rendered {
  const { el, destroy } = captureChildren();
  const article = document.createElement('article');
  article.appendChild(el);
  return { el: article, destroy };
}

function Fallback(): Rendered {
  return html(
    '<div><header><slot name="title"></slot></header><main><slot><i>fallback</i></slot></main><footer><slot name="footer"><s>no footer</s></slot></footer></div>',
    {}
  );
}

function Chunk(): Rendered {
  return html('<b class="loaded">loaded</b>', {});
}

function Grouped(): Rendered {
  return html('<p class="root" [classes]="inner">x</p>', {
    inner: ['inner-a', 'inner-b'],
  });
}

function MarginRoot(props: { m: () => string }): Rendered {
  return html('<p style="margin: {{ m() }}">s</p>', { m: props.m });
}

/** The root's `style` is interpolated, so a forwarded style has to survive it. */
function StyledRoot(props: { t: () => number }): Rendered {
  return html('<p style="top: {{ t() }}px">s</p>', { t: props.t });
}

function Styled(): Rendered {
  return html('<p style="color: red" [style.font-size]="fs">x</p>', {
    fs: '10px',
  });
}

/** Text set as data, not template: `{{ }}` in it must stay literal. */
function Literal(): Rendered {
  const i = document.createElement('i');
  i.textContent = '{{ secret() }}';
  return { el: i, destroy() {} };
}

/** Build-compiled, so its `<slot>` mounts through the AOT binder. */
function Panel(props: Record<string, unknown>): Rendered {
  return renderAot('<div @if="open()"><slot></slot></div>', {
    open: props.open,
  });
}

/** Passes its own `<slot>` on to a component tag (BUG-071). */
function Relay(): Rendered {
  return html(
    '<section><Card title="\'r\'"><slot><b>fb</b></slot></Card></section>',
    {
      Card,
      __importedIdentifiers: new Set(['Card']),
    }
  );
}

function RelayFor(): Rendered {
  return html(
    '<section><For list="one"><slot><b>fb</b></slot></For></section>',
    {
      For,
      one: [1],
      __importedIdentifiers: new Set(['For']),
    }
  );
}

function RelayEb(): Rendered {
  return html(
    '<section><ErrorBoundary><slot><b>fb</b></slot><em slot="fallback">eb</em></ErrorBoundary></section>',
    {
      ErrorBoundary,
      __importedIdentifiers: new Set(['ErrorBoundary']),
    }
  );
}

function RelayEbWrapped(): Rendered {
  return html(
    '<section><ErrorBoundary><p><slot></slot></p></ErrorBoundary></section>',
    {
      ErrorBoundary,
      __importedIdentifiers: new Set(['ErrorBoundary']),
    }
  );
}

/** Build-compiled, with bare `{{ }}` text in its slot fallback (BUG-099). */
function FbCard(): Rendered {
  return renderAot('<article class="fb"><slot>FB {{ k }}</slot></article>', {
    k: 'CHILD',
  });
}

function Boom(): Rendered {
  throw new Error('boom');
}

defaultConfig.devHighlightDomUpdates = false;

const { renderAot, renderAotLegacy, renderDev } = createParity({
  For,
  ErrorBoundary,
  Show,
  Card,
  Meter,
  Twice,
  DevNamed,
  DevFbs,
  DevSecondFb,
  AotTwice,
  AotNamed,
  AotFbs,
  AotSecondFb,
  DevToggle,
  AotToggle,
  DevCross,
  AotCross,
  DevBound,
  AotBound,
  DevBare,
  AotBare,
  DevIfFooted,
  AotIfFooted,
  Kids,
  Fallback,
  Grouped,
  Styled,
  StyledRoot,
  MarginRoot,
  Literal,
  Boom,
  Panel,
  Relay,
  RelayFor,
  RelayEb,
  RelayEbWrapped,
  FbCard,
});

type Step = (scope: Scope, host: HTMLElement) => void;

const AOT_FORMS: Form[] = ['tagged', 'call'];

// The parser warns each time it runs. Under vitest DEV is true in the transform
// too, so dev parses twice here; a browser sees one and a build none. The call
// form's build also parses twice, because its report parse is quiet only outside DEV.
const COMPILE_WARNING: NonNullable<Case['logs']> = {
  tagged: { jit: ['warn', 'warn'], built: ['warn'] },
  call: { jit: ['warn', 'warn'], built: ['warn', 'warn'] },
};

// BUG-185: one warning per run, as `before` resets the once-per-template guard.
const DUP_SLOT_WARNING: NonNullable<Case['logs']> = {
  tagged: { jit: ['warn'], built: ['warn'] },
  call: { jit: ['warn'], built: ['warn'] },
};
// BUG-130: one warning per run, as `before` resets the once-per-tag-and-slot guard.
const UNDECLARED_SLOT_WARNING: NonNullable<Case['logs']> = {
  tagged: { jit: ['warn'], built: ['warn'] },
  call: { jit: ['warn'], built: ['warn'] },
};
const NO_LOGS: NonNullable<Case['logs']> = {
  tagged: { jit: [], built: [] },
  call: { jit: [], built: [] },
};

interface Known {
  bug: string;
  /** The bug makes dev and the build disagree; the case fails once they agree. */
  diverges?: true;
  /** Today's output on both paths, replacing `shows` until the bug is fixed. */
  shows?: string[];
  /** Substrings the build must show while the case diverges, so the build side is pinned too. */
  built?: string[];
  /** Console levels each path logs today, where the bug makes them differ. */
  logged?: { jit: string[]; built: string[] };
}

interface Case {
  name: string;
  template: string;
  scope: () => Scope;
  before?: () => void;
  steps?: Step[];
  /** Substrings the dev render must show, so two empty renders cannot agree. */
  shows: string[];
  /** Substrings the render after the last step must not show. */
  hides?: string[];
  /** onDestroy() calls expected after the last step, before teardown. */
  destroys?: string[];
  known?: Partial<Record<Form, Known>>;
  /** Console levels of a deliberate warning, per form and path. */
  logs?: Partial<Record<Form, { jit: string[]; built: string[] }>>;
}

interface Run {
  snapshots: string[];
  /** onDestroy() calls recorded with each snapshot, then after teardown. */
  destroyed: string[][];
  /** Elements under an <svg> that a snapshot showed outside the SVG namespace. */
  misplaced: string[];
  /** console.error / console.warn calls, as levels: the two paths word them differently. */
  logged: string[];
}

const SVG_NS = 'http://www.w3.org/2000/svg';

const htmlInSvg = (host: Element) =>
  [...host.querySelectorAll('svg, svg *')]
    .filter(el => el.namespaceURI !== SVG_NS)
    .map(el => el.localName);

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

async function run(
  testCase: Case,
  render: (template: string, scope: Scope) => Rendered
): Promise<Run> {
  // Each run is its own page: both compilers number `data-defer-id` in one sequence.
  (globalThis as { __pithyDeferIds?: number }).__pithyDeferIds = 0;
  const logged: string[] = [];
  const muted = (['error', 'warn', 'log'] as const).map(level =>
    vi.spyOn(console, level).mockImplementation(() => {
      if (level !== 'log') logged.push(level);
    })
  );
  try {
    return { ...(await capture(testCase, render)), logged };
  } finally {
    for (const spy of muted) spy.mockRestore();
  }
}

async function capture(
  testCase: Case,
  render: (template: string, scope: Scope) => Rendered
): Promise<Omit<Run, 'logged'>> {
  destroyed = [];
  const scope = testCase.scope();
  let rendered: Rendered;
  try {
    testCase.before?.();
    rendered = render(testCase.template, scope);
  } catch (err) {
    return {
      snapshots: [`THROW ${(err as Error).message}`],
      destroyed: [],
      misplaced: [],
    };
  }
  const host = mount(rendered);
  await settle();
  const snapshots = [normalize(host)];
  const destroyedAt = [[...destroyed]];
  const misplaced = htmlInSvg(host);
  for (const step of testCase.steps ?? []) {
    try {
      step(scope, host);
    } catch (err) {
      snapshots.push(`THROW ${(err as Error).message}`);
      destroyedAt.push([...destroyed]);
      continue;
    }
    await settle();
    snapshots.push(normalize(host));
    destroyedAt.push([...destroyed]);
    misplaced.push(...htmlInSvg(host));
  }
  unmount(host);
  destroyedAt.push([...destroyed]);
  return { snapshots, destroyed: destroyedAt, misplaced };
}

const click =
  (selector: string): Step =>
  (_scope, host) =>
    host.querySelector<HTMLElement>(selector)!.click();

const set =
  (key: string, value: unknown): Step =>
  scope =>
    (scope[key] as { set: (v: unknown) => void }).set(value);

const input =
  (selector: string, value: string, type = 'input'): Step =>
  (_scope, host) => {
    const el = host.querySelector<HTMLInputElement>(selector)!;
    if (el.type === 'checkbox') el.checked = value === 'true';
    else el.value = value;
    el.dispatchEvent(new Event(type, { bubbles: true }));
  };

const mark: Step = (_scope, host) =>
  host.querySelector('li')!.setAttribute('data-kept', '');

const CASES: Case[] = [
  {
    name: 'text interpolation',
    template:
      '<p>Hello {{ name() }}! {{ n() }} + {{ n() }} = {{ n() * 2 }}</p>',
    scope: () => ({ name: signal('Ada'), n: signal(1) }),
    steps: [set('name', 'Grace'), set('n', 3)],
    shows: ['Hello Ada! 1 + 1 = 2', 'Hello Grace! 3 + 3 = 6'],
  },
  {
    name: 'interpolation in an attribute',
    template: '<a title="item {{ n() }} of {{ total }}" href="#">x</a>',
    scope: () => ({ n: signal(1), total: 5 }),
    steps: [set('n', 2)],
    shows: ['title="item 1 of 5"', 'title="item 2 of 5"'],
  },
  {
    name: 'interpolation in class keeps the static classes and [class.x]',
    template:
      '<p class="a b-{{ k() }} {{ on() ? \'x y\' : \'z\' }}" [class.c]="on()">t</p>',
    scope: () => ({ k: signal(1), on: signal(true) }),
    steps: [set('k', 2), set('on', false)],
    shows: ['class="a c b-1 x y"', 'class="a c x y b-2"', 'class="a b-2 z"'],
  },
  {
    name: 'interpolation in style and data-*',
    template: '<p style="color: {{ c() }};" data-x="v-{{ c() }}">t</p>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['color: red', 'color: blue', 'data-x="v-blue"'],
  },
  {
    name: 'a lone interpolation is text',
    template: '<a title="{{ t() }}" href="#">x</a>',
    scope: () => ({ t: signal<string | boolean | null>('a') }),
    steps: [set('t', false), set('t', null)],
    shows: ['title="a"', 'title="false"', 'title=""'],
  },
  {
    name: 'an interpolated href still passes the script-scheme check',
    template: '<a href="{{ u() }}">x</a>',
    scope: () => ({ u: signal('javascript:alert(1)') }),
    shows: ['<a>x</a>'],
  },
  {
    name: 'interpolation in class and data-* on a component tag',
    template: '<Card class="a {{ c() }}" data-x="{{ c() }}"></Card>',
    scope: () => ({ c: signal('on') }),
    steps: [set('c', 'off')],
    shows: ['data-x="on"', 'data-x="off"'],
  },
  {
    name: 'interpolation in class takes numbers, and drops null and false',
    template:
      '<p class="a {{ n() }} {{ gone() }} {{ off() }} b-{{ n() }}">t</p>',
    scope: () => ({
      n: signal(3),
      gone: signal(null),
      off: signal(false),
    }),
    shows: ['class="a 3 b-3"'],
  },
  {
    name: 'interpolated style keeps CSS order through an update',
    template: '<p style="margin: {{ m() }}; margin-top: 9px">t</p>',
    scope: () => ({ m: signal('1px') }),
    steps: [set('m', '2px')],
    shows: ['margin: 1px; margin-top: 9px', 'margin: 2px; margin-top: 9px'],
  },
  {
    name: 'interpolated style keeps !important and fallbacks for the browser',
    template:
      '<p style="color: red !important; color: {{ c() }}; display: flex; display: {{ d() }}">t</p>',
    scope: () => ({ c: signal('blue'), d: signal('invalid') }),
    shows: ['color: red !important', 'display: flex'],
  },
  {
    name: 'interpolated style keeps custom properties that differ by case',
    template: '<p style="--Foo: {{ a() }}; --foo: {{ b() }}">t</p>',
    scope: () => ({ a: signal('1'), b: signal('2') }),
    shows: ['--Foo: 1', '--foo: 2'],
  },
  {
    name: 'interpolated style beside [style.x] stays literal and warns',
    template: '<p style="margin: {{ m() }}px" [style.color]="c()">t</p>',
    scope: () => ({ m: signal(1), c: signal('red') }),
    shows: ['color: red'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'interpolated style on a component tag warns',
    template: `<Card style="color: {{ c() }}" title="'t'"></Card>`,
    scope: () => ({ c: signal('red') }),
    shows: ['>t<'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'a bound string keeps {{ }} literal',
    template: `<p [title]="'{{ x }}'">t</p>`,
    scope: () => ({}),
    shows: ['title="{{ x }}"'],
  },
  {
    name: 'a forwarded [style.x] survives an interpolated root style',
    template: `<StyledRoot t="t" [style.color]="c()"></StyledRoot>`,
    scope: () => ({ t: signal(1), c: signal('red') }),
    steps: [set('t', 2), set('c', 'blue')],
    shows: ['top: 1px', 'top: 2px', 'color: red', 'color: blue'],
  },
  {
    name: 'a forwarded longhand survives an interpolated root shorthand',
    template: `<MarginRoot m="m" [style.margin-top]="'9px'"></MarginRoot>`,
    scope: () => ({ m: signal('1px') }),
    steps: [set('m', '2px')],
    shows: ['margin: 9px 1px 1px', 'margin: 9px 2px 2px'],
  },
  {
    name: "a boolean [style] keeps a component root's own style",
    template: `<Styled [style]="on() && 'top: 1px'"></Styled>`,
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['color: red; top: 1px', 'style="color: red'],
  },
  {
    name: 'a forwarded [style] survives an interpolated root style',
    template: `<StyledRoot t="t" [style]="'color: red'"></StyledRoot>`,
    scope: () => ({ t: signal(1) }),
    steps: [set('t', 2)],
    shows: ['color: red', 'top: 2px'],
  },
  {
    name: 'an error boundary shows a fallback that has a [style]',
    template: `<section @error="err"><p>normal</p><p @fallback [style]="err() ? 'color: red' : 'display: none'">failed</p></section>`,
    scope: () => ({ err: signal<Error | null>(null) }),
    steps: [set('err', new Error('failure')), set('err', null)],
    shows: [
      'style="display: none;">failed',
      'style="color: red">failed',
      '<p>normal</p><p data-fallback="" style="display: none;">',
    ],
  },
  {
    name: 'an error boundary shows a fallback with interpolated style',
    template: `<section @error="err"><p>normal</p><p @fallback style="color: {{ err() ? 'red' : 'blue' }}">failed</p></section>`,
    scope: () => ({ err: signal<Error | null>(null) }),
    steps: [set('err', new Error('failure'))],
    shows: ['style="color: red">failed'],
  },
  {
    name: 'a pending @defer keeps its error slot hidden through a [style.x] update',
    template: `<div @defer="when" @load="chunk" @when="show()"><p slot="error" [style]="'color: red'" [style.font-weight]="weight()">failed</p></div>`,
    scope: () => ({
      show: signal(false),
      weight: signal('400'),
      chunk: lazy(() => Promise.resolve({ default: Chunk })),
    }),
    steps: [set('weight', '600')],
    shows: [
      'font-weight: 400; display: none',
      'font-weight: 600; display: none',
    ],
  },
  {
    name: 'a failed @defer keeps its error slot shown through a [style.x] update',
    template: `<div @defer="when" @load="chunk" @when="show()"><p slot="error" [style]="'color: red'" [style.font-weight]="weight()">failed</p></div>`,
    scope: () => ({
      show: signal(false),
      weight: signal('400'),
      chunk: lazy(() => Promise.reject(new Error('load failed'))),
    }),
    steps: [set('show', true), () => {}, set('weight', '600')],
    shows: [
      'font-weight: 400; display: none',
      'data-defer-state="error"',
      'style="color: red; font-weight: 600;"',
    ],
  },
  {
    name: 'a bound attribute wins over its interpolated twin',
    template: `<p [title]="'bound'" title="lit {{ n() }}">t</p>`,
    scope: () => ({ n: signal(1) }),
    shows: ['title="bound"'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'class beside [classes] stays literal and warns',
    template: `<p class="a {{ n() }}" [classes]="'hot'">t</p>`,
    scope: () => ({ n: signal(1) }),
    shows: ['hot'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'a name starting with on stays literal and warns',
    template: '<p one="{{ n() }}">t</p>',
    scope: () => ({ n: signal(1) }),
    shows: ['one="{{ n() }}"'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'an object in a lone class token is text',
    template: '<p class="a {{ o() }}">t</p>',
    scope: () => ({ o: signal({ x: true }) }),
    shows: ['class="a [object Object]"'],
  },
  {
    name: 'the last of a repeated style property wins',
    template: '<p style="color: {{ a() }}; color: {{ b() }}">t</p>',
    scope: () => ({ a: signal('red'), b: signal('blue') }),
    shows: ['color: blue'],
  },
  {
    name: 'style beside [style] stays literal and warns',
    template: `<p [style]="'top: 1px'" style="color: {{ c() }}">t</p>`,
    scope: () => ({ c: signal('red') }),
    shows: ['top: 1px'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'class beside [class] stays literal and warns',
    template: `<p class="a {{ n() }}" [class]="'q'">t</p>`,
    scope: () => ({ n: signal(1) }),
    shows: ['q'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'a failing interpolation blanks only its own part',
    template:
      '<p title="a {{ boom() }} b {{ n() }}" class="s {{ boom() }}">t</p>',
    scope: () => ({
      n: signal(1),
      boom: () => {
        throw new Error('boom');
      },
    }),
    steps: [set('n', 2)],
    shows: ['title="a  b 1"', 'title="a  b 2"', 'class="s"'],
  },
  {
    name: 'interpolation in an attribute reads the @for item',
    template: '<i @for="t of ts()" title="row {{ t() }}">x</i>',
    scope: () => ({ ts: signal(['a']) }),
    steps: [set('ts', ['z'])],
    shows: ['title="row a"', 'title="row z"'],
  },
  {
    name: 'entities and whitespace',
    template: '<p>  a &amp; b &lt;c&gt; &copy;  </p><p> {{ s() }} </p>',
    scope: () => ({ s: signal('x') }),
    shows: ['a &amp; b &lt;c&gt; ©'],
  },
  {
    name: 'whitespace beside an inline element',
    template:
      '<p>PithyJS components <strong>never re-render</strong> today</p>',
    scope: () => ({}),
    shows: ['<p>PithyJS components <strong>never re-render</strong> today</p>'],
  },
  {
    name: 'whitespace between an interpolation and an inline element',
    template: '<p>{{ a() }} <em>and</em> {{ b() }}.</p>',
    scope: () => ({ a: signal('x'), b: signal('y') }),
    steps: [set('b', 'z')],
    shows: ['<p>x <em>and</em> y.</p>', '<p>x <em>and</em> z.</p>'],
  },
  {
    name: 'whitespace beside an inline element in projected content',
    template: '<Card title="\'t\'">no <code>useMemo</code> here</Card>',
    scope: () => ({}),
    shows: ['no <code>useMemo</code> here'],
  },
  {
    name: 'a non-breaking space on its own',
    template: '<p>&nbsp;</p><p>x</p>',
    scope: () => ({}),
    shows: ['<p>&nbsp;</p><p>x</p>'],
  },
  {
    name: 'whitespace between two inline elements',
    template: '<p><code>a</code> <code>b</code></p>',
    scope: () => ({}),
    shows: ['<p><code>a</code> <code>b</code></p>'],
  },
  {
    name: 'whitespace between component tags',
    template: '<div><Meter value="v"></Meter> <Meter value="v"></Meter></div>',
    scope: () => ({ v: signal(1) }),
    shows: ['</meter> <meter'],
  },
  {
    name: 'whitespace before an @if chain, between its branches',
    template:
      '<p><b>a</b> <i @if="on()">b</i>\n  <i @else-if="n() > 1">c</i>\n  <i @else>d</i></p>',
    scope: () => ({ on: signal(true), n: signal(0) }),
    steps: [set('on', false), set('n', 2)],
    shows: [
      '<p><b>a</b> <i>b</i></p>',
      '<p><b>a</b> <i>d</i></p>',
      '<p><b>a</b> <i>c</i></p>',
    ],
  },
  {
    name: 'a comment between the branches of an @if chain',
    template:
      '<p><i @if="on()">b</i> <!-- c --> <i @else-if="n() > 1">c</i> <!-- d --><i @else>d</i></p>',
    scope: () => ({ on: signal(true), n: signal(0) }),
    steps: [set('on', false), set('n', 2)],
    shows: ['<p><i>b</i></p>', '<p><i>d</i></p>', '<p><i>c</i></p>'],
  },
  {
    name: 'a comment between the cases of a @switch',
    template:
      '<div @switch="m()"><i @case="\'a\'">A</i> <!-- c --> <i @case="\'b\'">B</i></div>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'b')],
    shows: ['<div><i>A</i></div>', '<div><i>B</i></div>'],
  },
  {
    name: 'an @if chain on elements inside an <svg>',
    template:
      '<svg viewBox="0 0 1 1"><g @if="on()"><path d="M0 0"></path></g><g @else><circle r="1"></circle></g></svg>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true)],
    shows: [
      '<svg viewBox="0 0 1 1"><g><path d="M0 0"></path></g></svg>',
      '<svg viewBox="0 0 1 1"><g><circle r="1"></circle></g></svg>',
    ],
  },
  {
    name: 'an @if nested two levels inside an <svg>',
    template:
      '<svg viewBox="0 0 1 1"><g><g @if="on()"><path d="M0 0"></path></g></g></svg>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: [
      '<svg viewBox="0 0 1 1"><g><g><path d="M0 0"></path></g></g></svg>',
      '<svg viewBox="0 0 1 1"><g></g></svg>',
    ],
  },
  {
    name: 'a @switch inside an <svg>',
    template:
      '<svg viewBox="0 0 1 1"><g @switch="m()"><path @case="\'a\'" d="M0 0"></path><circle @case="\'b\'" r="1"></circle></g></svg>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'b')],
    shows: [
      '<svg viewBox="0 0 1 1"><g><path d="M0 0"></path></g></svg>',
      '<svg viewBox="0 0 1 1"><g><circle r="1"></circle></g></svg>',
    ],
  },
  {
    name: 'a comment before the only element',
    template: '<section><!-- lead -->\n<b>only</b></section>',
    scope: () => ({}),
    shows: ['<section><b>only</b></section>'],
  },
  {
    name: 'a comment after the last element',
    template: '<section><b>only</b> <!-- trail --> </section>',
    scope: () => ({}),
    shows: ['<section><b>only</b></section>'],
  },
  {
    name: 'a non-breaking space between the branches of an @if chain',
    template: '<p><i @if="on()">b</i>&nbsp;<i @else>d</i></p>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<p><i>b</i></p>', '<p><i>d</i></p>'],
  },
  {
    name: 'an ideographic space between the branches of an @if chain',
    template: '<p><i @if="on()">b</i>\u3000<i @else>d</i></p>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<p><i>b</i></p>', '<p><i>d</i></p>'],
  },
  {
    name: 'an @else orphaned by text between it and its @if',
    template: '<p><i @if="on()">b</i> or <i @else>d</i></p>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<p><i>b</i> or </p>', '<p> or </p>'],
  },
  {
    name: 'an @else-if orphaned by an element between it and its @if',
    template: '<p><i @if="on()">b</i><b>x</b><i @else-if="!on()">c</i></p>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<p><i>b</i><b>x</b></p>', '<p><b>x</b></p>'],
  },
  {
    name: 'an orphaned @else inside @for warns once',
    template:
      '<ul><li @for="x of xs()"><b @if="x() > 1">big</b> x <b @else>small</b></li></ul>',
    scope: () => ({ xs: signal([1, 2]) }),
    steps: [set('xs', [2, 1, 3])],
    shows: ['<li><b>big</b> x </li>', '<li> x </li>'],
  },
  {
    name: 'whitespace beside a non-case child of a @switch',
    template:
      '<span @switch="m()"><i @case="\'a\'">A</i> <b>junk</b> <i @default>D</i></span>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'z')],
    shows: ['<span><i>A</i></span>', '<span><i>D</i></span>'],
  },
  {
    name: 'a non-breaking space as a non-case child of a @switch',
    template:
      '<span @switch="m()"><i @case="\'a\'">A</i>&nbsp;<i @default>D</i></span>',
    scope: () => ({ m: signal('a') }),
    shows: ['<span><i>A</i></span>'],
  },
  {
    name: 'whitespace between named-slot children leaves the default slot to its fallback',
    template:
      '<Fallback>\n  <h1 slot="title">t</h1>\n  <!-- c -->\n  <p slot="footer">f</p>\n</Fallback>',
    scope: () => ({}),
    shows: ['<main><i>fallback</i></main>'],
  },
  {
    name: 'whitespace-only projected content leaves the default slot to its fallback',
    template: '<Fallback> </Fallback>',
    scope: () => ({}),
    shows: ['<main><i>fallback</i></main>', '<s>no footer</s>'],
  },
  {
    name: 'whitespace inside default-slot content beside a named slot',
    template:
      '<Fallback><h1 slot="title">t</h1>\n  <b>body</b> <em>more</em>\n</Fallback>',
    scope: () => ({}),
    shows: ['<main><b>body</b> <em>more</em></main>'],
  },
  {
    name: 'click handler',
    template: '<button @click="n.set(n() + 1)">{{ n() }}</button>',
    scope: () => ({ n: signal(0) }),
    steps: [click('button'), click('button')],
    shows: ['>0<', '>2<'],
  },
  {
    name: '$event in a handler',
    template:
      '<button @click="last.set($event.type)">b</button><i>{{ last() }}</i>',
    scope: () => ({ last: signal('none') }),
    steps: [click('button')],
    shows: ['<i>none</i>', '<i>click</i>'],
  },
  {
    name: 'arrow function handler',
    template:
      '<button @click="(e) => hits.set(hits() + (e ? 1 : 0))">{{ hits() }}</button>',
    scope: () => ({ hits: signal(0) }),
    steps: [click('button')],
    shows: ['>0<', '>1<'],
  },
  {
    name: 'input event',
    template:
      '<input @input="text.set($event.target.value)" /><b>{{ text() }}</b>',
    scope: () => ({ text: signal('') }),
    steps: [input('input', 'typed')],
    shows: ['<b>typed</b>'],
  },
  {
    name: 'once modifier',
    template: '<button @click.once="n.set(n() + 1)">{{ n() }}</button>',
    scope: () => ({ n: signal(0) }),
    steps: [click('button'), click('button')],
    shows: ['>1<'],
  },
  {
    name: 'bound attributes',
    template:
      '<button [disabled]="off()" [aria-label]="label()" [data-id]="id()">b</button>',
    scope: () => ({ off: signal(true), label: signal('Go'), id: signal(7) }),
    steps: [set('off', false), set('label', 'Stop'), set('id', 8)],
    shows: ['disabled=""', 'aria-label="Go"', 'aria-label="Stop"'],
  },
  {
    name: 'class toggle beside a static class',
    template: '<div class="box" [class.on]="on()">x</div>',
    scope: () => ({ on: signal(false) }),
    steps: [set('on', true), set('on', false)],
    shows: ['class="box"', 'class="box on"'],
  },
  {
    name: 'class toggle with a camelCase name',
    template: '<p [class.isActive]="on()">x</p>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['class="isActive">x', '<p class="">x'],
  },
  {
    name: 'class toggle with a camelCase name on SVG elements',
    template:
      '<svg [class.isActive]="on()"><circle [class.isBig]="on()"></circle></svg>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['class="isActive"', 'class="isBig"', '<circle class="">'],
  },
  {
    name: 'style custom property on an SVG element',
    template: '<svg [style.--myVar]="c()"></svg>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['--myVar: red;', '--myVar: blue;'],
  },
  {
    name: 'class toggles whose names differ only in non-ASCII case',
    template: '<p [class.Öl]="on()" [class.öl]="off()">x</p>',
    scope: () => ({ on: signal(true), off: signal(false) }),
    steps: [set('off', true)],
    shows: ['class="Öl">x', 'class="Öl öl">x'],
  },
  {
    name: 'style custom properties that differ only in non-ASCII case',
    template: '<p [style.--Öl]="a()" [style.--öl]="b()">x</p>',
    scope: () => ({ a: signal('1'), b: signal('2') }),
    steps: [],
    shows: ['--Öl: 1; --öl: 2;'],
  },
  {
    name: 'class toggle with a camelCase name on a component tag',
    template: '<Grouped [class.isHot]="on()"></Grouped>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: [
      'class="root inner-a inner-b isHot">x',
      'class="root inner-a inner-b">x',
    ],
  },
  {
    name: 'an author-written data-class-toggle attribute on a component tag',
    template: '<Grouped data-class-toggle-x="dark"></Grouped>',
    scope: () => ({}),
    steps: [],
    shows: ['data-class-toggle-x="dark"'],
  },
  {
    name: 'an author-written data-class-toggle attribute',
    template: '<p data-class-toggle-x="dark">x</p>',
    scope: () => ({}),
    steps: [],
    shows: ['data-class-toggle-x="dark"'],
  },
  {
    name: 'classes with a computed key that changes',
    template: '<p class="base" [classes]="{ [k()]: true }">x</p>',
    scope: () => ({ k: signal('a') }),
    steps: [set('k', 'b'), set('k', 'a')],
    shows: ['class="base a"', 'class="base b"'],
  },
  {
    name: 'classes array that changes',
    template: '<p [classes]="xs()">x</p>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    steps: [set('xs', ['b', 'c']), set('xs', [])],
    shows: ['class="a b"', 'class="b c"', '<p class="">'],
  },
  {
    name: 'classes string that changes',
    template: '<p class="base" [classes]="s()">x</p>',
    scope: () => ({ s: signal('a b') }),
    steps: [set('s', 'b c'), set('s', '')],
    shows: ['class="base a b"', 'class="base b c"', 'class="base">x'],
  },
  {
    name: 'classes on a component tag whose root has its own classes',
    template: '<Grouped [classes]="{ outer: on() }"></Grouped>',
    scope: () => ({ on: signal(false) }),
    steps: [set('on', true), set('on', false)],
    shows: ['class="root inner-a inner-b">x', 'root inner-a inner-b outer'],
  },
  {
    name: 'classes whose falsy key switches off a static class',
    template:
      '<p class="collapsed keep" [classes]="{ collapsed: !open() }">x</p>',
    scope: () => ({ open: signal(true) }),
    steps: [set('open', false), set('open', true)],
    shows: ['class="keep">x', 'class="keep collapsed">x'],
  },
  {
    name: 'classes with a computed key in a reused @for row',
    template:
      '<ul><li @for="x of xs()"><b [classes]="{ [x()]: true }">i</b></li></ul>',
    scope: () => ({ xs: signal(['a']) }),
    steps: [set('xs', ['b'])],
    shows: ['class="a"', 'class="b"'],
  },
  {
    name: 'style property beside a static style',
    template: '<div style="color: red" [style.width]="w()">x</div>',
    scope: () => ({ w: signal('50%') }),
    steps: [set('w', '75%'), set('w', '')],
    shows: ['color: red', 'width: 50%', 'width: 75%'],
  },
  {
    name: 'kebab-case style property',
    template: '<div [style.background-color]="c()">x</div>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['background-color: red', 'background-color: blue'],
  },
  {
    name: 'custom style property',
    template: '<div [style.--accent]="a()">x</div>',
    scope: () => ({ a: signal('red') }),
    steps: [set('a', 'blue')],
    shows: ['--accent: red', '--accent: blue'],
  },
  {
    name: 'custom style property keeps its case',
    template: '<div [style.--myVar]="v()">x</div>',
    scope: () => ({ v: signal('red') }),
    steps: [set('v', 'blue')],
    shows: ['--myVar: red', '--myVar: blue'],
  },
  {
    name: 'style property on an SVG element',
    template: '<svg><rect [style.fill]="c()"></rect></svg>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['fill: red', 'fill: blue'],
  },
  {
    name: 'style property spelled inside another attribute value',
    template: '<div title="a [style.Color]=b" [style.color]="c()">x</div>',
    scope: () => ({ c: signal('red') }),
    shows: ['style="color: red;"'],
  },
  {
    name: 'style properties spelled differently on two elements',
    template:
      '<i [style.--Accent]="a()">x</i><b [style.--accent]="a()">y</b>' +
      '<s [style.fontsize]="f()">z</s><u [style.fontSize]="f()">w</u>',
    scope: () => ({ a: signal('red'), f: signal('9px') }),
    shows: [
      '<i style="--Accent: red;">',
      '<b style="--accent: red;">',
      '<s style="fontsize: 9px;">',
      '<u style="font-size: 9px;">',
    ],
  },
  {
    name: 'style property beside class bindings on one element',
    template:
      '<p [style.color]="c()" [class.on]="on()" [classes]="{ k: on() }">x</p>',
    scope: () => ({ c: signal('red'), on: signal(true) }),
    steps: [set('on', false)],
    shows: [
      '<p class="on k" style="color: red;">',
      '<p class="" style="color: red;">',
    ],
  },
  {
    name: "an author's data-style-* attribute",
    template:
      '<p data-style-theme="dark">x</p><p data-style-theme="dark" [style.color]="c()">y</p>' +
      '<Card title="\'T\'" data-style-theme="dark"></Card>',
    scope: () => ({ c: signal('red') }),
    shows: [
      '<p data-style-theme="dark">x</p>',
      'data-style-theme="dark" style="color: red;">y',
      'class="card" data-style-theme="dark"',
    ],
  },
  {
    name: 'style property on the @for element reading the loop variable',
    template:
      '<ul><li @for="x of xs()" [style.width]="x()">{{ x() }}</li></ul>',
    scope: () => ({ xs: signal(['1px']) }),
    shows: ['<li style="width: 1px;">1px</li>'],
  },
  {
    name: 'style property set to false or !important',
    template: '<div [style.opacity]="o()" [style.color]="c()">x</div>',
    scope: () => ({ o: signal<unknown>('0.5'), c: signal('red !important') }),
    steps: [set('o', false)],
    shows: ['opacity: 0.5', 'color: red !important'],
  },
  {
    name: 'camelCase style property after a > inside another value',
    template:
      '<p [title]="n() > 1 ? \'big\' : \'small\'" [style.fontSize]="s()">x</p>',
    scope: () => ({ n: signal(2), s: signal('12px') }),
    shows: ['font-size: 12px'],
  },
  {
    name: 'custom style property on a component tag keeps its case',
    template: '<Card title="\'T\'" [style.--myVar]="v()"></Card>',
    scope: () => ({ v: signal('red') }),
    steps: [set('v', 'blue')],
    shows: ['--myVar: red', '--myVar: blue'],
  },
  {
    name: 'camelCase style property',
    template: '<div [style.fontSize]="s()">x</div>',
    scope: () => ({ s: signal('12px') }),
    steps: [set('s', '14px')],
    shows: ['font-size: 12px', 'font-size: 14px'],
  },
  {
    name: 'classes object',
    template: '<div class="base" [classes]="{ a: a(), b: !a() }">x</div>',
    scope: () => ({ a: signal(true) }),
    steps: [set('a', false)],
    shows: ['base a'],
  },
  {
    name: 'static style beside a bound attribute',
    template: '<div style="color: red" [title]="t()">x</div>',
    scope: () => ({ t: signal('one') }),
    steps: [set('t', 'two')],
    shows: ['style="color: red"', 'title="two"'],
  },
  {
    name: '@if / @else-if / @else',
    template:
      '<p @if="n() > 1">many</p><p @else-if="n() === 1">one</p><p @else>none</p>',
    scope: () => ({ n: signal(0) }),
    steps: [set('n', 1), set('n', 5), set('n', 0)],
    shows: ['<p>none</p>', '<p>one</p>', '<p>many</p>'],
  },
  {
    name: '@if holding bindings',
    template:
      '<div @if="show()"><button @click="n.set(n() + 1)">{{ n() }}</button></div>',
    scope: () => ({ show: signal(true), n: signal(0) }),
    steps: [click('button'), set('show', false), set('show', true)],
    shows: ['>1<'],
  },
  {
    name: '@switch',
    template:
      '<div @switch="mode()"><i @case="\'a\'">A</i><i @case="\'b\'">B</i><i @default>other</i></div>',
    scope: () => ({ mode: signal('a') }),
    steps: [set('mode', 'b'), set('mode', 'z'), set('mode', 'a')],
    shows: ['<i>A</i>', '<i>B</i>', '<i>other</i>'],
  },
  {
    name: '@switch case holding bindings, shown after the first render',
    template:
      '<div @switch="m()"><p @case="\'a\'" [title]="t()">a{{ n() }}</p><p @case="\'b\'" [title]="t()"><input @bind="text" /><button @click="n.set(n() + 1)">b{{ n() }}</button><i>{{ text() }}</i></p></div>',
    scope: () => ({
      m: signal('a'),
      t: signal('one'),
      n: signal(0),
      text: signal('x'),
    }),
    steps: [
      set('m', 'b'),
      click('button'),
      input('input', 'typed'),
      (_scope, host) => host.querySelector('p')!.setAttribute('data-kept', ''),
      set('t', 'two'),
      set('m', 'a'),
      set('m', 'b'),
    ],
    shows: [
      '<p title="one">a0</p>',
      '<p title="one"><input><button>b0</button><i>x</i></p>',
      '<button>b1</button><i>x</i>',
      '<i>typed</i>',
      '<p title="two" data-kept="">',
      '<p title="two">a1</p>',
      '<p title="two"><input><button>b1</button><i>typed</i></p>',
    ],
  },
  {
    name: '@if and @switch on the same element',
    template:
      '<div @if="show()" @switch="m()"><i @case="\'a\'">A</i><i @case="\'b\'">B</i></div>',
    scope: () => ({ show: signal(true), m: signal('a') }),
    steps: [
      set('m', 'b'),
      set('show', false),
      set('show', true),
      set('m', 'a'),
    ],
    shows: ['<div><i>A</i></div>', '<div><i>B</i></div>'],
  },
  {
    name: '@case and @switch on the same element',
    template:
      '<div @switch="o()"><section @case="\'a\'" @switch="m()"><i @case="\'x\'">X</i><i @case="\'y\'">Y</i></section><p @default>D</p></div>',
    scope: () => ({ o: signal('a'), m: signal('x') }),
    steps: [set('m', 'y'), set('o', 'z'), set('o', 'a')],
    shows: [
      '<div><section><i>X</i></section></div>',
      '<div><section><i>Y</i></section></div>',
      '<div><p>D</p></div>',
    ],
  },
  {
    name: '@switch child that is not a case',
    template:
      '<div @switch="m()"><p @if="show()">P</p><i @case="\'a\'">A</i>text</div>',
    scope: () => ({ show: signal(false), m: signal('a') }),
    steps: [set('show', true)],
    shows: ['<div><i>A</i></div>'],
  },
  {
    name: '@switch child that is an @for',
    template:
      '<div @switch="m()"><b @for="x of xs()">{{ x() }}</b><i @case="\'a\'">A</i></div>',
    scope: () => ({ m: signal('a'), xs: signal(['p']) }),
    steps: [set('xs', ['p', 'q'])],
    shows: ['<div><i>A</i></div>'],
  },
  {
    name: '@default before a @case',
    template:
      '<div @switch="m()"><i @default>other</i><i @case="\'a\'">A</i></div>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'z'), set('m', 'a')],
    shows: ['<i>A</i>', '<i>other</i>'],
  },
  {
    name: '@switch in slot content',
    template:
      '<div><Card title="\'t\'"><p @switch="m()"><i @case="\'a\'">A</i><i @case="\'b\'">B</i></p></Card></div>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'b')],
    shows: ['<i>A</i>', '<i>B</i>'],
  },
  {
    name: '@for in component slot content',
    template:
      '<div><Card title="\'t\'"><i @for="x of xs()">{{ x() }}</i></Card></div>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    steps: [set('xs', ['a', 'b', 'c'])],
    shows: ['<i>a</i><i>b</i>', '<i>c</i>'],
  },
  {
    name: '@case and @for on the same element',
    template:
      '<ul @switch="m()"><li @case="\'a\'" @for="x of xs()">{{ x() }}</li><li @default>d</li></ul>',
    scope: () => ({ m: signal('a'), xs: signal(['p', 'q']) }),
    steps: [set('m', 'z'), set('m', 'a')],
    shows: ['<ul><li>d</li></ul>'],
  },
  {
    name: '@default and @for on the same element',
    template:
      '<ul @switch="m()"><li @default @for="x of xs()">{{ x() }}</li></ul>',
    scope: () => ({ m: signal('a'), xs: signal(['p', 'q']) }),
    steps: [set('m', 'z')],
    shows: ['<ul></ul>'],
  },
  {
    name: '@switch and @for on the same element',
    template:
      '<div><div @for="x of xs()" @switch="v()"><p @case="\'a\'">one</p><p @default>d</p></div></div>',
    scope: () => ({ v: signal('a'), xs: signal([1, 2]) }),
    steps: [set('v', 'b')],
    shows: ['<div><div></div><div></div></div>'],
  },
  {
    name: '@if and @for on the same element',
    template:
      '<ul><li @for="x of xs()" @if="on()">{{ x() }}</li><li @else>none</li></ul>',
    scope: () => ({ xs: signal(['a', 'b']), on: signal(false) }),
    steps: [set('on', true)],
    shows: ['<ul><li>a</li><li>b</li></ul>'],
  },
  {
    name: '@else-if and @for on the same element',
    template:
      '<ul><li @if="on()">first</li><li @else-if="!on()" @for="x of xs()">{{ x() }}</li><li @else>none</li></ul>',
    scope: () => ({ xs: signal(['a', 'b']), on: signal(true) }),
    steps: [set('on', false)],
    shows: [
      '<li>first</li><li>a</li><li>b</li>',
      '<ul><li>a</li><li>b</li></ul>',
    ],
  },
  {
    name: 'a @switch with no @case or @default',
    template: '<div><ul @switch="m()"><li>{{ m() }}</li></ul><b>kept</b></div>',
    scope: () => ({ m: signal('a') }),
    steps: [set('m', 'b')],
    shows: ['<div><ul></ul><b>kept</b></div>'],
  },
  {
    name: '@for with an index',
    template: '<ul><li @for="(x, i) of xs()">{{ i() }}={{ x() }}</li></ul>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    steps: [mark, set('xs', ['b', 'a', 'c']), set('xs', [])],
    shows: [
      '<li>0=a</li><li>1=b</li>',
      '<li data-kept="">0=b</li>',
      '<li>2=c</li>',
    ],
  },
  {
    name: '@for keyed reorder',
    template:
      '<ul><li @for="u of users()" track="u.id">{{ u().name }}</li></ul>',
    scope: () => ({
      users: signal([
        { id: 1, name: 'one' },
        { id: 2, name: 'two' },
      ]),
    }),
    steps: [
      mark,
      set('users', [
        { id: 2, name: 'two' },
        { id: 1, name: 'one' },
        { id: 3, name: 'three' },
      ]),
    ],
    shows: ['<li track="u.id" data-kept="">one</li><li track="u.id">three<'],
  },
  {
    name: 'nested @for',
    template:
      '<div @for="g of groups()"><b>{{ g().name }}</b><i @for="m of g().members">{{ m() }}</i></div>',
    scope: () => ({
      groups: signal([
        { name: 'g1', members: ['a', 'b'] },
        { name: 'g2', members: ['c'] },
      ]),
    }),
    steps: [
      set('groups', [
        { name: 'g2', members: ['c', 'd'] },
        { name: 'g1', members: ['a'] },
      ]),
      set('groups', [{ name: 'g3', members: [] }]),
    ],
    shows: [
      '<b>g1</b><i>a</i><i>b</i>',
      '<b>g2</b><i>c</i><i>d</i>',
      '<b>g3</b></div>',
    ],
  },
  {
    name: '@if inside @for',
    template:
      '<ul><li @for="x of xs()"><span @if="x() > 1">{{ x() }}</span></li></ul>',
    scope: () => ({ xs: signal([1, 2, 3]) }),
    steps: [set('xs', [3])],
    shows: ['<span>2</span>', '<span>3</span>'],
  },
  {
    name: '@for inside @if',
    template: '<ul @if="show()"><li @for="x of xs()">{{ x() }}</li></ul>',
    scope: () => ({ show: signal(true), xs: signal(['a']) }),
    steps: [set('xs', ['a', 'b']), set('show', false), set('show', true)],
    shows: ['<li>a</li><li>b</li>'],
  },
  {
    name: 'event inside @for',
    template:
      '<button @for="x of xs()" @click="picked.set(x())">{{ x() }}</button><i>{{ picked() }}</i>',
    scope: () => ({ xs: signal(['p', 'q']), picked: signal('') }),
    steps: [click('button:nth-of-type(2)')],
    shows: ['<i>q</i>'],
  },
  {
    name: '@ref',
    template: '<input @ref="box" />',
    scope: () => ({ box: signal<Element | null>(null) }),
    steps: [
      (scope, host) => {
        const input = host.querySelector('input')!;
        const box = (scope.box as () => Element | null)();
        input.setAttribute('data-ref-set', String(box === input));
      },
    ],
    shows: ['<input data-ref-set="true">'],
  },
  {
    name: '@bind on a text input',
    template: '<input @bind="text" /><b>{{ text() }}</b>',
    scope: () => ({ text: signal('a') }),
    steps: [
      input('input', 'typed'),
      set('text', 'set'),
      (_scope, host) => {
        const input = host.querySelector<HTMLInputElement>('input')!;
        input.setAttribute('data-value', input.value);
      },
    ],
    shows: ['<b>a</b>', '<b>typed</b>', '<input data-value="set"><b>set</b>'],
  },
  {
    name: '@bind on a checkbox',
    template: '<input type="checkbox" @bind="on" /><b>{{ on() }}</b>',
    scope: () => ({ on: signal(false) }),
    steps: [input('input', 'true', 'change')],
    shows: ['<b>false</b>', '<b>true</b>'],
  },
  {
    name: '@bind on a select',
    template:
      '<select @bind="pick"><option value="a">A</option><option value="b">B</option></select><b>{{ pick() }}</b>',
    scope: () => ({ pick: signal('a') }),
    steps: [input('select', 'b')],
    shows: ['<b>a</b>', '<b>b</b>'],
  },
  {
    name: 'slot content reading a name the child also defines',
    template: `<Card title="'T'"><i [title]="title()" [class.on]="title() === 'parent'">{{ title() }}</i></Card>`,
    scope: () => ({ title: () => 'parent' }),
    shows: ['<i class="on" title="parent">parent</i>'],
  },
  {
    name: '{{ }} inside a slot-less component with literal {{ }} text',
    template: '<div><Literal>{{ n() }}</Literal></div>',
    scope: () => ({ n: () => 'PAGE', secret: () => 'WRONG' }),
    shows: ['<div><i>{{ secret() }}</i></div>'],
  },
  ...(
    [
      ['an element child', '<p>{{ t }}</p>'],
      ['mixed text', '<p>hi {{ t }}</p>'],
      ['loose text', '{{ t }}'],
      ['a signal', '<p>{{ s() }}</p>'],
      ['an @if branch', '<p @if="on()">{{ t }}</p>'],
      ['a @switch case', `<div @switch="'a'"><p @case="'a'">{{ t }}</p></div>`],
      ['an @for row', '<p @for="r of rows()">{{ r() }}</p>'],
      ['slot content', '<Twice><i>{{ t }}</i></Twice>'],
      ['a text beside another', '<p>{{ t }}<br>{{ on() }}</p>'],
      ['a text before mixed text', '<p>{{ t }}<br>x{{ on() }}y</p>'],
      ['a build-compiled receiver', '<Panel open="on"><i>{{ t }}</i></Panel>'],
    ] as const
  ).map(([where, template]) => ({
    name: `a value containing {{ }} in ${where}`,
    template,
    scope: () => ({
      t: '{{ secret() }}',
      s: signal('{{ secret() }}'),
      on: () => true,
      rows: signal(['{{ secret() }}']),
      secret: () => 'WRONG',
    }),
    // `Twice` warns once per template; each path should see it.
    before: resetDuplicateSlotWarnings,
    shows: ['{{ secret() }}'],
  })),
  {
    name: "a component's text equal to a later marker",
    template: '<div><Literal></Literal>{{ secret() }}</div>',
    scope: () => ({ secret: () => 'S' }),
    shows: ['<div><i>{{ secret() }}</i>S</div>'],
  },
  {
    name: "a runtime-compiled child's value equal to a later marker",
    template: `<div><Card title="'{{ n() }}'"></Card>{{ n() }}</div>`,
    scope: () => ({ n: () => 'N' }),
    shows: ['<h3>{{ n() }}</h3>', '</article>N</div>'],
  },
  {
    name: 'crashing component as slot content',
    template: `<Card title="'t'"><Boom></Boom></Card>`,
    scope: () => ({}),
    shows: ['<h3>t</h3>'],
  },
  {
    name: 'crashing component nested in slot content',
    template: `<Card title="'t'"><b><Boom></Boom></b></Card>`,
    scope: () => ({}),
    shows: ['<h3>t</h3>'],
  },
  {
    name: 'crashing component in a fallback shown',
    template: `<Show when="on"><i slot="fallback"><Boom></Boom></i></Show>`,
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true), set('on', false)],
    shows: ['<div></div>'],
  },
  {
    name: 'component with a literal prop and slots',
    template:
      '<Card title="\'Hi\'"><p>body</p><small slot="footer">foot</small></Card>',
    scope: () => ({}),
    shows: ['<h3>Hi</h3>'],
  },
  {
    name: 'component with its own slot content in a slot',
    template: `<Card title="'o'"><Card title="'p'"><b>{{ n() }}</b></Card></Card>`,
    scope: () => ({ n: signal(1) }),
    steps: [set('n', 2)],
    shows: ['<h3>p</h3><b>1</b>', '<h3>p</h3><b>2</b>'],
  },
  {
    name: 'literal {{ }} text from a component in a slot',
    template: `<Card title="'o'"><Literal></Literal></Card>`,
    scope: () => ({ secret: () => 'WRONG' }),
    shows: ['<i>{{ secret() }}</i>'],
  },
  {
    name: 'component in a <Show> in a slot',
    template: `<Card title="'o'"><Show when="on"><Card title="'q'"></Card></Show></Card>`,
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<div><article class="card"><h3>q</h3>'],
    destroys: ['q'],
  },
  {
    name: 'forwarded bindings on a component in a slot',
    template: `<Card title="'o'"><Card title="'i'" [class.on]="on()" data-testid="t" [style.color]="c()"></Card></Card>`,
    scope: () => ({ on: signal(true), c: signal('red') }),
    steps: [set('on', false)],
    shows: [
      'class="card on" data-testid="t" style="color: red;"',
      'class="card" data-testid="t" style="color: red;"',
    ],
  },
  {
    name: 'forwarded binding on a component in a named slot, re-mounted',
    template: `<Show when="on"><Card slot="fallback" title="'f'" [class.hot]="h()"></Card></Show>`,
    scope: () => ({ on: signal(false), h: signal(true) }),
    steps: [
      set('on', true),
      set('on', false),
      set('on', true),
      set('on', false),
    ],
    shows: [
      '<div><article class="card hot"><h3>f</h3><footer></footer></article></div>\n<div></div>\n<div><article class="card hot">',
    ],
  },
  {
    name: 'component with a reactive prop',
    template: '<Meter value="v"></Meter>',
    scope: () => ({ v: signal(3) }),
    steps: [set('v', 4)],
    shows: ['>3<', '>4<'],
  },
  {
    name: 'style property on a component tag',
    template: '<Card title="\'T\'" [style.color]="c()"></Card>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['color: red', 'color: blue'],
  },
  {
    name: 'component forwarding data-* and merging class',
    template: '<Card title="\'T\'" class="extra" data-testid="card"></Card>',
    scope: () => ({}),
    shows: ['data-testid="card"', 'extra'],
  },
  {
    name: 'component inside @for',
    template: '<div><Card @for="t of ts()" title="t()"></Card></div>',
    scope: () => ({ ts: signal(['a', 'b']) }),
    steps: [set('ts', ['b'])],
    shows: ['<h3>a</h3>'],
    hides: ['<h3>b</h3>'],
  },
  {
    name: 'component in an @for item',
    template: '<div><p @for="t of ts()"><Card title="t()"></Card></p></div>',
    scope: () => ({ ts: signal(['a', 'b']) }),
    steps: [set('ts', ['b'])],
    shows: ['<h3>a</h3>'],
    hides: ['<h3>b</h3>'],
  },
  {
    name: 'component in an @for item, value changes in place',
    template: '<div><p @for="t of ts()"><Card title="t()"></Card></p></div>',
    scope: () => ({ ts: signal(['a']) }),
    steps: [set('ts', ['z'])],
    shows: ['<h3>a</h3>'],
    hides: ['<h3>z</h3>'],
  },
  {
    name: 'component given the loop accessor follows its row',
    template: '<div><p @for="n of ns()"><Meter value="n"></Meter></p></div>',
    scope: () => ({ ns: signal([1]) }),
    steps: [set('ns', [9])],
    shows: ['>1</meter>', '>9</meter>'],
  },
  {
    name: '<For> inside @for warns about an outer item',
    template:
      '<section @for="g of gs()"><For list="ns"><Card title="g()"></Card></For></section>',
    scope: () => ({ gs: signal(['a']), ns: signal([1]) }),
    steps: [set('gs', ['z'])],
    shows: ['<h3>a</h3>'],
    hides: ['<h3>z</h3>'],
  },
  {
    name: 'component inside @if is destroyed when hidden',
    template: '<div @if="show()"><Card title="\'gone\'"></Card></div>',
    scope: () => ({ show: signal(true) }),
    steps: [set('show', false)],
    shows: ['<h3>gone</h3>'],
    destroys: ['gone'],
  },
  {
    name: '<For> component',
    template: '<ul><For list="xs"><li>{{ item() }}</li></For></ul>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    steps: [set('xs', ['c'])],
    shows: ['<li>a</li><li>b</li>', '<li>c</li>'],
  },
  {
    name: '<ErrorBoundary> catching a child',
    template:
      '<div><ErrorBoundary><Boom></Boom><em slot="fallback">fb</em></ErrorBoundary></div>',
    scope: () => ({}),
    shows: ['<em'],
  },
  {
    name: '@error-boundary attribute',
    template:
      '<div @error-boundary><Boom></Boom><p slot="fallback">fallback</p></div>',
    scope: () => ({}),
    shows: ['fallback'],
  },
  {
    name: '@defer when',
    template:
      '<div @defer="when" @when="go()" @load="chunk"><span slot="placeholder">wait</span></div>',
    scope: () => ({
      go: signal(false),
      chunk: lazy(() => Promise.resolve({ default: Chunk })),
    }),
    steps: [set('go', true), () => {}],
    shows: ['wait', 'loaded'],
  },
  {
    name: 'table fragment',
    template:
      '<table><tbody><tr @for="r of rows()"><td>{{ r() }}</td></tr></tbody></table>',
    scope: () => ({ rows: signal([1, 2]) }),
    shows: ['<td>1</td>', '<td>2</td>'],
  },
  {
    name: 'void elements',
    template: '<p>a<br>b<img alt="x" [src]="src()"><hr></p>',
    scope: () => ({ src: signal('/a.png') }),
    shows: ['<br>', 'src="/a.png"'],
  },
  {
    name: 'svg',
    template:
      '<svg viewBox="0 0 10 10"><circle [attr.r]="r()" cx="5" cy="5"></circle><text x="1">{{ r() }}</text></svg>',
    scope: () => ({ r: signal(2) }),
    steps: [set('r', 3)],
    shows: ['<circle', '<text'],
  },
  {
    name: 'a link and a style inside an <svg> (BUG-114)',
    template:
      '<svg viewBox="0 0 10 10"><a href="#x"><circle r="2"></circle></a><style>circle { fill: red }</style><g><a href="#y"><title>t</title></a></g></svg>',
    scope: () => ({}),
    shows: ['<a href="#x"><circle r="2"', '<a href="#y"><title>t</title>'],
  },
  {
    name: 'a capitalised native tag inside an <svg> (BUG-114)',
    template:
      '<svg><Style>circle { fill: red }</Style><A href="#x"><circle r="2"></circle></A></svg>',
    scope: () => ({}),
    shows: ['<style>circle', '<a href="#x"><circle'],
  },
  {
    name: 'a mixed-case native tag inside an <svg> (BUG-114)',
    template:
      '<svg><sTyLe>circle { fill: red }</sTyLe><ForeignObject></ForeignObject><LinearGradient id="g"></LinearGradient><clipPATH id="c"></clipPATH></svg>',
    scope: () => ({}),
    shows: [
      '<style>circle',
      '<foreignObject></foreignObject>',
      '<linearGradient id="g">',
      '<clipPath id="c">',
    ],
  },
  {
    name: 'a bound camelCase SVG attribute (BUG-121)',
    template:
      '<svg [viewBox]="\'0 0 \' + w() + \' 20\'"><text [textLength]="w()">x</text></svg>',
    scope: () => ({ w: signal(10) }),
    steps: [set('w', 30)],
    shows: ['viewBox="0 0 10 20"', 'viewBox="0 0 30 20"', 'textLength="30"'],
    hides: ['viewbox=', 'textlength='],
  },
  {
    name: 'directives inside <template> content are dropped on both paths (BUG-087)',
    template:
      '<div><template><p @if="on()" [title]="a()" title="{{ a() }}">{{ a() }}</p></template></div>',
    scope: () => ({ on: signal(true), a: signal('A') }),
    steps: [set('a', 'B')],
    shows: ['<template><p title="{{ a() }}">{{ a() }}</p></template>'],
    hides: ['title="A"', 'title="B"', 'data-bind'],
    logs: COMPILE_WARNING,
  },
  {
    name: 'a <template> element keeps its content (BUG-087)',
    template:
      '<div><template id="t"><b>x</b><i>y</i></template><p>after</p></div>',
    scope: () => ({}),
    shows: ['<template id="t"><b>x</b><i>y</i></template><p>after</p>'],
  },
  {
    name: 'multiple roots',
    template: '<h1>{{ a() }}</h1>text {{ a() }}<p>{{ a() }}</p>',
    scope: () => ({ a: signal('x') }),
    steps: [set('a', 'y')],
    shows: ['<h1>x</h1>', '<p>y</p>'],
  },
  {
    name: 'loop meta variables',
    template: '<i @for="x of xs()">{{ first() }}-{{ count() }}</i>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    shows: ['<i>true-2</i>'],
  },
  {
    name: 'forwarded binding reading a plain outer value',
    template: '<Card title="\'T\'" [class.on]="flag"></Card>',
    scope: () => ({ flag: true }),
    shows: ['<article class="card on"'],
  },
  {
    name: 'onDestroy before a template with no bindings',
    template: '<p>static</p>',
    scope: () => ({}),
    before: () => onDestroy(() => destroyed.push('static')),
    shows: ['<p>static</p>'],
  },
  {
    name: '<ErrorBoundary> inside a loop item with a throwing child',
    template:
      '<ul><For list="xs"><li><ErrorBoundary><Boom></Boom><em slot="fallback">fb</em></ErrorBoundary></li></For></ul>',
    scope: () => ({ xs: signal(['a', 'b']) }),
    steps: [set('xs', ['a'])],
    shows: ['<li><div data-error', '<em>fb</em>'],
  },
  {
    name: '<Show> toggled back on',
    template: '<div><Show when="on"><b>{{ n() }}</b></Show></div>',
    scope: () => ({ on: signal(true), n: signal(1) }),
    steps: [set('on', false), set('n', 2), set('on', true), set('n', 3)],
    shows: ['<b>1</b>', '<div><div><b>2</b></div></div>', '<b>3</b>'],
  },
  {
    name: 'components under control flow in a never-shown fallback',
    template: `<Show when="on"><i slot="fallback"><Card @if="on()" title="'a'"></Card><Card @for="x of xs()" title="x()"></Card><div @switch="n()"><Card @case="1" title="'c'"></Card></div></i></Show>`,
    scope: () => ({ on: signal(true), xs: signal(['b']), n: signal(1) }),
    steps: [set('n', 2)],
    shows: ['<div></div>'],
    destroys: [],
  },
  {
    name: 'component in a fallback shown twice',
    template: `<Show when="on"><i slot="fallback"><Card title="'x'"></Card></i></Show>`,
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true), set('on', false)],
    shows: ['<i slot="fallback"><article class="card"><h3>x</h3>'],
    destroys: ['x'],
  },
  {
    name: '<Show> in a fallback shown twice',
    template: `<Show when="on"><i slot="fallback"><Show when="m"><b>{{ k() }}</b></Show></i></Show>`,
    scope: () => ({ on: signal(true), m: signal(true), k: signal('a') }),
    steps: [set('on', false), set('on', true), set('on', false), set('k', 'b')],
    shows: [
      '<i slot="fallback"><div><b>a</b></div></i>',
      '<i slot="fallback"><div><b>b</b></div></i>',
    ],
  },
  {
    name: '[class.x] and [classes] in a fallback shown after a write',
    template: `<Show when="on"><i slot="fallback"><p [class.on]="n() > 1" [classes]="{ hot: true }">x</p></i></Show>`,
    scope: () => ({ on: signal(true), n: signal(1) }),
    steps: [set('n', 2), set('on', false)],
    shows: ['<p class="on hot">x</p>'],
  },
  {
    name: 'interpolation in a named slot after it re-mounts',
    template: `<Show when="on"><b slot="fallback">{{ n() }}</b></Show>`,
    scope: () => ({ on: signal(true), n: signal(1) }),
    steps: [
      set('on', false),
      set('on', true),
      set('n', 2),
      set('on', false),
      set('n', 3),
    ],
    shows: [
      '<b slot="fallback">1</b>',
      '<b slot="fallback">2</b>',
      '<b slot="fallback">3</b>',
    ],
  },
  {
    name: 'forwarded binding on a component in a re-mounted slot, written after',
    template: `<Show when="on"><i slot="fallback"><Card title="'f'" [class.hot]="h()"></Card></i></Show>`,
    scope: () => ({ on: signal(false), h: signal(true) }),
    steps: [set('on', true), set('on', false), set('h', false), set('h', true)],
    shows: [
      '<article class="card hot"><h3>f</h3>',
      '<i slot="fallback"><article class="card"><h3>f</h3>',
    ],
  },
  {
    name: '@if on a component tag toggled back on',
    template: '<div><Card @if="on()" title="\'c\'"></Card></div>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true)],
    shows: ['<h3>c</h3>'],
  },
  {
    name: '@case on a component tag switched away and back',
    template:
      '<div @switch="v()"><Card @case="\'a\'" title="\'c\'"></Card><p @default>none</p></div>',
    scope: () => ({ v: signal('a') }),
    steps: [set('v', 'b'), set('v', 'a')],
    shows: ['<h3>c</h3>', 'none'],
  },
  {
    name: '@switch on a component tag is ignored',
    template:
      '<div><Card @switch="v()" title="\'c\'"><p @case="\'a\'">A</p><p @default>D</p></Card></div>',
    scope: () => ({ v: signal('a') }),
    steps: [set('v', 'b')],
    shows: ['<h3>c</h3><footer></footer>'],
  },
  {
    name: '@case and @default with no @switch parent',
    template: '<div><p @case="\'a\'">A</p><p @default>D</p><i>kept</i></div>',
    scope: () => ({}),
    shows: ['<div><i>kept</i></div>'],
  },
  {
    name: '@case on an @if branch with no @switch parent',
    template: '<div><p @if="on()" @case="1">A</p><p @else>B</p></div>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true)],
    shows: ['<p>A</p>', '<p>B</p>'],
  },
  {
    name: '@default on an @else branch with no @switch parent',
    template: '<div><p @if="on()">A</p><p @else @default>B</p></div>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false), set('on', true)],
    shows: ['<p>A</p>', '<p>B</p>'],
  },
  {
    name: '@case on an @if branch under an ignored component @switch',
    template:
      '<div><Card @switch="v()" title="\'c\'"><p @case="\'a\'" @if="on()">A</p><p @else @default>B</p></Card></div>',
    scope: () => ({ v: signal('a'), on: signal(true) }),
    steps: [set('on', false), set('v', 'b'), set('on', true)],
    shows: ['<p>A</p>', '<p>B</p>'],
  },
  {
    name: '@error on a component tag is ignored',
    template:
      '<div><Card @error="err" title="\'c\'"><p>ok</p><p @fallback>F</p></Card></div>',
    scope: () => ({ err: signal(null) }),
    shows: ['<p>ok</p><p data-fallback="">F</p>'],
  },
  {
    name: '@error on a component tag does not catch a crash in its slot content',
    template:
      '<div><Card @error="err" title="\'c\'"><Boom></Boom><p @fallback>F</p></Card></div>',
    scope: () => ({ err: signal(null) }),
    shows: ['F'],
  },
  {
    name: '@for inside a <Show>, written while hidden',
    template:
      '<ul><Show when="on"><li @for="x of xs()">{{ x() }}</li></Show></ul>',
    scope: () => ({ on: signal(true), xs: signal(['a']) }),
    steps: [set('on', false), set('xs', ['a', 'b'])],
    shows: ['<li>a</li>'],
  },
  {
    name: '@if inside @switch inside a kept @for row',
    template:
      '<ul><li @for="r of rows()"><div @switch="r().type"><p @case="\'a\'"><b @if="r().open">open</b><i @else>shut</i></p><p @default>other</p></div></li></ul>',
    scope: () => ({ rows: signal([{ type: 'a', open: true }]) }),
    steps: [
      mark,
      set('rows', [{ type: 'a', open: false }]),
      set('rows', [{ type: 'a', open: true }]),
      set('rows', [{ type: 'b', open: true }]),
    ],
    shows: ['<b>open</b>', 'data-kept=""><div><p><i>shut</i>', 'other'],
  },
  {
    name: '@if inside an @if that re-runs on the same branch',
    template:
      '<div @if="s().show"><b @if="s().open">open</b><i @else>shut</i></div>',
    scope: () => ({ s: signal({ show: true, open: true }) }),
    steps: [
      set('s', { show: true, open: false }),
      set('s', { show: true, open: true }),
    ],
    shows: ['<b>open</b>', '<i>shut</i>'],
  },
  {
    name: '@for inside a @switch case',
    template:
      '<div @switch="m()"><ul @case="\'a\'"><li @for="x of xs()">{{ x() }}</li></ul><b @default>d</b></div>',
    scope: () => ({ m: signal('a'), xs: signal(['p', 'q']) }),
    steps: [set('xs', ['p', 'q', 'r'])],
    shows: ['<li>p</li><li>q</li>'],
  },
  {
    name: 'two default slots in a dev-compiled component fill the first',
    template: '<div><Twice><b>x</b></Twice></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b>x</b><hr></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'two slots named "a" in a dev-compiled component fill the first',
    template: '<div><DevNamed><b slot="a">x</b></DevNamed></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b slot="a">x</b><hr></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'two default slots in a dev-compiled component, given nothing, show their fallbacks',
    template: '<div><DevFbs></DevFbs></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><i>fb1</i><hr><i>fb2</i></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'the second default slot in a dev-compiled component shows its fallback',
    template: '<div><DevSecondFb><b>x</b></DevSecondFb></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b>x</b><hr><i>fb2</i></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'a slot in the @if and the @else of a dev-compiled component',
    template: '<div><DevToggle on="on"><b>x</b></DevToggle></div>',
    scope: () => ({ on: signal(true) }),
    before: resetDuplicateSlotWarnings,
    steps: [set('on', false), set('on', true)],
    shows: [
      '<div><section><div><b>x</b></div></section></div>',
      '<div><section><p><b>x</b></p></section></div>',
    ],
    logs: NO_LOGS,
  },
  {
    name: 'two default slots in a build-compiled component fill the first',
    template: '<div><AotTwice><b>x</b></AotTwice></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b>x</b><hr></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'two slots named "a" in a build-compiled component fill the first',
    template: '<div><AotNamed><b slot="a">x</b></AotNamed></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b slot="a">x</b><hr></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'two default slots in a build-compiled component, given nothing, show their fallbacks',
    template: '<div><AotFbs></AotFbs></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><i>fb1</i><hr><i>fb2</i></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'the second default slot in a build-compiled component shows its fallback',
    template: '<div><AotSecondFb><b>x</b></AotSecondFb></div>',
    scope: () => ({}),
    before: resetDuplicateSlotWarnings,
    shows: ['<div><section><b>x</b><hr><i>fb2</i></section></div>'],
    logs: DUP_SLOT_WARNING,
  },
  {
    name: 'a slot in the @if and the @else of a build-compiled component',
    template: '<div><AotToggle on="on"><b>x</b></AotToggle></div>',
    scope: () => ({ on: signal(true) }),
    before: resetDuplicateSlotWarnings,
    steps: [set('on', false), set('on', true)],
    shows: [
      '<div><section><div><b>x</b></div></section></div>',
      '<div><section><p><b>x</b></p></section></div>',
    ],
    logs: NO_LOGS,
  },
  {
    // BUG-179: each render scope fills its own first slot.
    name: 'a top-level slot and one in an @if of a dev-compiled component',
    template: '<div><DevCross on="on"><b>x</b></DevCross></div>',
    scope: () => ({ on: signal(true) }),
    before: resetDuplicateSlotWarnings,
    steps: [set('on', false), set('on', true)],
    shows: [
      '<div><section><b>x</b><div><b>x</b></div></section></div>',
      '<div><section><b>x</b></section></div>',
    ],
    logs: NO_LOGS,
  },
  {
    // BUG-179: each render scope fills its own first slot.
    name: 'a top-level slot and one in an @if of a build-compiled component',
    template: '<div><AotCross on="on"><b>x</b></AotCross></div>',
    scope: () => ({ on: signal(true) }),
    before: resetDuplicateSlotWarnings,
    steps: [set('on', false), set('on', true)],
    shows: [
      '<div><section><b>x</b><div><b>x</b></div></section></div>',
      '<div><section><b>x</b></section></div>',
    ],
    logs: NO_LOGS,
  },
  ...(['Dev', 'Aot'] as const).map(
    (path): Case => ({
      // #559 review: the later slot's fallback mounts through the boundary.
      name: `a later slot's fallback while the first slot's content crashes, ${path === 'Dev' ? 'dev' : 'build'}-compiled`,
      template: `<div><${path}Bound err="err"><strong>first</strong><Boom></Boom></${path}Bound></div>`,
      scope: () => ({ err: signal<Error | null>(null) }),
      before: resetDuplicateSlotWarnings,
      steps: [set('err', null)],
      shows: ['<hr><article class="card"><h3>kid</h3>'],
      // BUG-180: the fallback's component stays a raw tag after the boundary clears.
      known: Object.fromEntries(
        (path === 'Dev' ? ['tagged', 'call'] : ['tagged']).map(form => [
          form,
          { bug: 'BUG-180', shows: [`<hr><card title="'kid'"></card>`] },
        ])
      ),
    })
  ),
  ...(['Dev', 'Aot'] as const).flatMap((path): Case[] => {
    const compiled = path === 'Dev' ? 'dev' : 'build';
    return [
      {
        name: `slot content for a slot a ${compiled}-compiled component lacks warns`,
        template: `<div><${path}Bare><b>x</b><i slot="footer">f</i></${path}Bare></div>`,
        scope: () => ({}),
        before: resetUndeclaredSlotWarnings,
        shows: ['<div><section><b>x</b></section></div>'],
        logs: UNDECLARED_SLOT_WARNING,
      },
      {
        name: `a slot only in a false @if of a ${compiled}-compiled component, then shown`,
        template: `<div><${path}IfFooted on="on"><i slot="footer">f</i></${path}IfFooted></div>`,
        scope: () => ({ on: signal(false) }),
        before: resetUndeclaredSlotWarnings,
        steps: [set('on', true)],
        shows: [
          '<div><section></section></div>',
          '<div><section><div><i slot="footer">f</i></div></section></div>',
        ],
        logs: NO_LOGS,
      },
    ];
  }),
  {
    name: 'slot content for a component that renders its children with no <slot> warns',
    template: '<div><Kids><b>x</b><i slot="footer">f</i></Kids></div>',
    scope: () => ({}),
    before: resetUndeclaredSlotWarnings,
    shows: ['<article><b>x</b>'],
    logs: UNDECLARED_SLOT_WARNING,
    known: Object.fromEntries(
      AOT_FORMS.map(form => [
        form,
        {
          bug: 'BUG-130',
          diverges: true,
          shows: ['<article><b>x</b><i slot="footer">f</i></article>'],
          built: ['<div><article><b>x</b></article></div>'],
        },
      ])
    ),
  },
  {
    name: 'slot content for a slot the component renders does not warn',
    template: `<div><Card title="'t'"><i slot="footer">f</i></Card></div>`,
    scope: () => ({}),
    before: resetUndeclaredSlotWarnings,
    shows: ['<footer><i slot="footer">f</i></footer>'],
    logs: NO_LOGS,
  },
  {
    name: 'slot="fallback" for <ErrorBoundary>, which reads it by hand, does not warn',
    template:
      '<div><ErrorBoundary><b>x</b><em slot="fallback">eb</em></ErrorBoundary></div>',
    scope: () => ({}),
    before: resetUndeclaredSlotWarnings,
    shows: ['<b>x</b>'],
    logs: NO_LOGS,
  },
  {
    name: 'a slot passed through a component tag',
    template: '<div><Relay><i>{{ v() }}</i></Relay></div>',
    scope: () => ({ v: signal('P') }),
    steps: [set('v', 'Q')],
    shows: ['<h3>r</h3><i>P</i>', '<i>Q</i>'],
  },
  {
    name: 'a slot passed through a component tag, given nothing',
    template: '<div><Relay></Relay></div>',
    scope: () => ({}),
    shows: ['<h3>r</h3><b>fb</b>'],
  },
  {
    name: 'a component tag in a slot passed through a component tag',
    template: '<div><Relay><Card title="\'in\'"></Card></Relay></div>',
    scope: () => ({}),
    shows: ['<h3>r</h3><article class="card"><h3>in</h3>'],
  },
  {
    name: 'a slot passed through <For>',
    template: '<div><RelayFor><i>{{ v() }}</i></RelayFor></div>',
    scope: () => ({ v: signal('P') }),
    shows: ['<section><i>P</i></section>'],
  },
  {
    name: 'a slot passed through <ErrorBoundary>',
    template: '<div><RelayEb><i>{{ v() }}</i></RelayEb></div>',
    scope: () => ({ v: signal('P') }),
    steps: [set('v', 'Q')],
    shows: ['<div data-error="__errorSignal"><i>P</i>', '<i>Q</i>'],
  },
  {
    name: 'a slot passed through <ErrorBoundary>, given nothing',
    template: '<div><RelayEb></RelayEb></div>',
    scope: () => ({}),
    shows: ['<div data-error="__errorSignal"><b>fb</b>'],
  },
  {
    name: 'a crash in a slot passed through <ErrorBoundary>',
    template: '<div><RelayEb><Boom></Boom></RelayEb></div>',
    scope: () => ({}),
    shows: ['<div data-fallback=""><em>eb</em>'],
  },
  {
    name: 'a slot in an element passed through <ErrorBoundary>',
    template: '<div><RelayEbWrapped><i>E</i></RelayEbWrapped></div>',
    scope: () => ({}),
    shows: ['<p><i>E</i></p>'],
  },
  {
    name: 'a component tag in the slot of a build-compiled child',
    template: '<div><Panel open="on"><Card title="\'c\'"></Card></Panel></div>',
    scope: () => ({ on: signal(true) }),
    steps: [set('on', false)],
    shows: ['<h3>c</h3>'],
    destroys: ['c'],
  },
  {
    name: 'bare {{ }} text in the slot fallback of a build-compiled child',
    template: '<div><FbCard></FbCard></div>',
    scope: () => ({}),
    shows: ['<article class="fb">FB CHILD</article>'],
  },
  {
    name: '[style.prop]',
    template: '<p [style.color]="c()">x</p>',
    scope: () => ({ c: signal('red') }),
    steps: [set('c', 'blue')],
    shows: ['color: red', 'color: blue'],
  },
  {
    name: 'stop and prevent modifiers',
    template:
      '<div @click="outer.set(outer() + 1)"><button @click.stop="inner.set(inner() + 1)">b</button><a href="#x" @click.prevent="prevented.set($event.defaultPrevented)">a</a></div><i>{{ outer() }}-{{ inner() }}-{{ prevented() }}</i>',
    scope: () => ({
      outer: signal(0),
      inner: signal(0),
      prevented: signal(false),
    }),
    steps: [click('button'), click('a')],
    shows: ['<i>0-1-false</i>', '<i>1-1-true</i>'],
  },
  {
    name: 'self modifier',
    template:
      '<div @click.self="n.set(n() + 1)"><span>inner</span></div><i>{{ n() }}</i>',
    scope: () => ({ n: signal(0) }),
    steps: [click('span'), click('div')],
    shows: ['<i>0</i>', '<i>1</i>'],
  },
];

describe.each(AOT_FORMS)('JIT↔AOT parity corpus — %s form', form => {
  const dev = (template: string, scope: Scope) =>
    renderDev(template, scope, undefined, form);
  const aot = (template: string, scope: Scope) =>
    renderAot(template, scope, undefined, form);

  const label = (c: Case) =>
    c.known?.[form] ? `${c.name} (${c.known[form]!.bug})` : c.name;

  it.each(CASES.map(c => [label(c), c] as const))('%s', async (_name, c) => {
    const jit = await run(c, dev);
    const built = await run(c, aot);
    const known = c.known?.[form];

    const shown = jit.snapshots.join('\n');
    for (const fragment of known?.shows ?? c.shows)
      expect(shown).toContain(fragment);
    for (const fragment of c.hides ?? [])
      expect(jit.snapshots.at(-1)).not.toContain(fragment);
    if (c.destroys) expect(jit.destroyed.at(-2)).toEqual(c.destroys);
    expect(
      jit.misplaced,
      'dev put an <svg> child in the HTML namespace'
    ).toEqual([]);
    expect(
      built.misplaced,
      'the build put an <svg> child in the HTML namespace'
    ).toEqual([]);
    if (known?.diverges) {
      expect(
        known.built,
        'a diverging case must pin what the build shows'
      ).toBeDefined();
      expect(
        built,
        `${known.bug} no longer diverges — make this case strict`
      ).not.toEqual(jit);
      const builtShown = [
        ...built.snapshots,
        `teardown:${JSON.stringify(built.destroyed.at(-1))}`,
      ].join('\n');
      for (const fragment of known.built!)
        expect(
          builtShown,
          `the build's side of ${known.bug} changed`
        ).toContain(fragment);
    } else {
      expect(built.snapshots).toEqual(jit.snapshots);
      expect(built.destroyed).toEqual(jit.destroyed);
    }
    const logs = c.logs?.[form] ?? known?.logged;
    if (logs) {
      expect(jit.logged).toEqual(logs.jit);
      expect(built.logged).toEqual(logs.built);
    } else if (!known?.diverges) {
      expect(built.logged, 'the two paths reported different errors').toEqual(
        jit.logged
      );
    }
  });
});

describe('a build-compiled child mounting its slot late', () => {
  it('renders a component tag in the slot content', async () => {
    destroyed = [];
    const open = signal(false);
    const host = mount(
      renderAot(`<Panel open="open"><Card title="'p'"></Card></Panel>`, {
        open,
      })
    );
    open.set(true);
    await settle();
    expect(normalize(host)).toBe(
      '<div><article class="card"><h3>p</h3><footer></footer></article></div>'
    );
    open.set(false);
    await settle();
    expect(destroyed).toEqual(['p']);
  });
});

let probes = 0;
function Probe(): Rendered {
  probes++;
  const el = document.createElement('i');
  el.textContent = 'P';
  return { el, destroy() {} };
}

const cards = createParity({ Card: UiCard, Probe });

/** A ref whose effect replaces the `<template>` with its content as soon as it is set. */
function extractOnRef() {
  const t = refSignal<HTMLTemplateElement>();
  effect(() => {
    const el = t();
    if (el) el.replaceWith(el.content);
  });
  return t;
}

describe.each(AOT_FORMS)('slot="footer" in a ui-kit Card — %s form', form => {
  // Card reads data-slot, not <slot>: the content has nowhere to go (BUG-130).
  it('warns on both paths', () => {
    const template = '<Card><p>body</p><small slot="footer">f</small></Card>';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (const render of [cards.renderDev, cards.renderAot]) {
        resetUndeclaredSlotWarnings();
        warn.mockClear();
        mount(render(template, {}, undefined, form));
        expect(warn.mock.calls.map(args => String(args[0]))).toContainEqual(
          `[PithyJS] ${undeclaredSlotMessage('Card', 'footer')}`
        );
      }
    } finally {
      warn.mockRestore();
    }
  });
});

const consumers = createParity({ Prose, Callout, MetricFrame });

// A parent that composes Prose by direct call while its own children are pending.
// A dev-compiled page passes them as AST, which Prose takes: BUG-215.
const footedTemplate = '<section><slot name="footer"></slot></section>';
const withProse = (render: () => Rendered) => {
  const body = Prose({ content: 'intro' });
  const rendered = render();
  (rendered.el.firstChild as Element).prepend(body.el);
  return rendered;
};
const DevOuter = () => withProse(() => html(footedTemplate, {}));
const AotOuter = () => withProse(() => renderAot(footedTemplate, {}));
const LegacyOuter = () => withProse(() => renderAotLegacy(footedTemplate, {}));
// Its For and ErrorBoundary children render from factories that carry no slot list.
const AotRepeater = () =>
  renderAot(
    '<section><For list="one"><b>{{ item }}</b></For><ErrorBoundary><i>e</i></ErrorBoundary><slot name="a"></slot></section>',
    { one: [1] }
  );
// One component rendering two templates: a current or JIT one without slots,
// as from a render callback, and an older build's footed one.
const pair = (first: () => Rendered, second: () => Rendered): Rendered => {
  const a = first();
  const b = second();
  const el = document.createDocumentFragment();
  el.append(a.el, b.el);
  return { el, destroy: () => (a.destroy(), b.destroy()) };
};
const legacyFooted = () => renderAotLegacy(footedTemplate, {});
const AotThenLegacy = () =>
  pair(() => renderAot('<p>intro</p>', {}), legacyFooted);
const LegacyThenAot = () =>
  pair(legacyFooted, () => renderAot('<p>intro</p>', {}));
const JitThenLegacy = () => pair(() => html('<p>intro</p>', {}), legacyFooted);
const outers = createParity({
  DevOuter,
  AotOuter,
  LegacyOuter,
  AotRepeater,
  AotThenLegacy,
  LegacyThenAot,
  JitThenLegacy,
});

describe('undeclared-slot warnings for two components named alike', () => {
  it('warn once for each component, not once per tag', () => {
    const local = createParity({ Box: () => renderAot('<p>a</p>', {}) });
    const library = createParity({ Box: () => renderAot('<p>b</p>', {}) });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      resetUndeclaredSlotWarnings();
      for (const { renderAot: render } of [local, library, local])
        mount(render('<Box><i slot="x">z</i></Box>', {}));
      expect(
        warn.mock.calls.filter(args => String(args[0]).includes('has no <slot'))
      ).toEqual([
        [`[PithyJS] ${undeclaredSlotMessage('Box', 'x')}`],
        [`[PithyJS] ${undeclaredSlotMessage('Box', 'x')}`],
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});

describe.each(AOT_FORMS)(
  'a component mixing current and older-build templates — %s form',
  form => {
    it.each(['AotThenLegacy', 'LegacyThenAot', 'JitThenLegacy'])(
      '%s keeps its footer and does not warn',
      tag => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
          for (const render of [outers.renderDev, outers.renderAot]) {
            resetUndeclaredSlotWarnings();
            warn.mockClear();
            const host = mount(
              render(
                `<${tag}><i slot="footer">f</i></${tag}>`,
                {},
                undefined,
                form
              )
            );
            expect(normalize(host)).toContain(
              '<i slot="footer">f</i></section>'
            );
            expect(
              warn.mock.calls.filter(args =>
                String(args[0]).includes('has no <slot')
              )
            ).toEqual([]);
          }
        } finally {
          warn.mockRestore();
        }
      }
    );
  }
);

describe.each(AOT_FORMS)(
  'a build parent with child templates — %s form',
  form => {
    it('still warns for an undeclared slot', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        resetUndeclaredSlotWarnings();
        mount(
          outers.renderAot(
            '<AotRepeater><i slot="b">z</i></AotRepeater>',
            {},
            undefined,
            form
          )
        );
        expect(warn.mock.calls.map(args => String(args[0]))).toContainEqual(
          `[PithyJS] ${undeclaredSlotMessage('AotRepeater', 'b')}`
        );
      } finally {
        warn.mockRestore();
      }
    });
  }
);

describe.each(AOT_FORMS)(
  'a parent calling Prose() directly with named-only content — %s form',
  form => {
    it.each([
      ['DevOuter', true],
      ['DevOuter', false],
      ['AotOuter', true],
      ['AotOuter', false],
      ['LegacyOuter', true],
      ['LegacyOuter', false],
    ])('%s keeps its footer, DEV %s', (tag, dev) => {
      vi.stubEnv('DEV', dev);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        for (const render of [outers.renderAot]) {
          resetUndeclaredSlotWarnings();
          warn.mockClear();
          const host = mount(
            render(
              `<${tag}><i slot="footer">f</i></${tag}>`,
              {},
              undefined,
              form
            )
          );
          expect(normalize(host)).toContain('intro');
          expect(normalize(host)).toContain('<i slot="footer">f</i></section>');
          expect(
            warn.mock.calls.filter(args =>
              String(args[0]).includes('has no <slot')
            )
          ).toEqual([]);
        }
      } finally {
        warn.mockRestore();
        vi.unstubAllEnvs();
      }
    });
  }
);

describe.each(AOT_FORMS)(
  'named-only content in a guarded children consumer — %s form',
  form => {
    // They capture children only when some are addressed to them.
    it.each([
      ['Prose', '<Prose><i slot="footer">f</i></Prose>'],
      ['Callout', '<Callout><i slot="footer">f</i></Callout>'],
      [
        'MetricFrame',
        '<MetricFrame label="\'m\'"><i slot="footer">f</i></MetricFrame>',
      ],
    ])('%s warns on both paths', (tag, template) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        for (const render of [consumers.renderDev, consumers.renderAot]) {
          resetUndeclaredSlotWarnings();
          warn.mockClear();
          mount(render(template, {}, undefined, form));
          expect(warn.mock.calls.map(args => String(args[0]))).toContainEqual(
            `[PithyJS] ${undeclaredSlotMessage(tag, 'footer')}`
          );
        }
      } finally {
        warn.mockRestore();
      }
    });
  }
);

describe.each(AOT_FORMS)('a <template data-slot> in a Card — %s form', form => {
  it('projects the footer (BUG-087)', () => {
    const template =
      '<Card><p>body</p><template data-slot="footer"><b>foot</b></template></Card>';
    const dev = mount(cards.renderDev(template, {}, undefined, form));
    const built = mount(cards.renderAot(template, {}, undefined, form));
    expect(dev.querySelector('.ui-card-footer')?.innerHTML).toContain('<b');
    expect(dev.querySelector('.ui-card-footer')?.textContent).toBe('foot');
    expect(normalize(built)).toBe(normalize(dev));
  });

  it('keeps authored data-* directive spellings in a <template> inert', () => {
    const template =
      '<Card><p>b</p><template data-slot="footer"><b data-on-click="hits.set(hits() + 1)" data-bind-title="a()">x</b></template></Card>';
    for (const render of [cards.renderDev, cards.renderAot]) {
      const hits = signal(0);
      const a = signal('A');
      const host = mount(render(template, { hits, a }, undefined, form));
      const b = host.querySelector('.ui-card-footer b') as HTMLElement;
      b.click();
      a.set('B');
      expect(hits()).toBe(0);
      expect(b.getAttribute('title')).toBeNull();
    }
  });

  it('creates <template> descendants through its content owner document', () => {
    for (const render of [cards.renderDev, cards.renderAot]) {
      const inert = {
        createElement: vi.fn((tag: string) => document.createElement(tag)),
        createElementNS: vi.fn((ns: string, tag: string) =>
          document.createElementNS(ns, tag)
        ),
        createTextNode: vi.fn((text: string) => document.createTextNode(text)),
      };
      const contents = new WeakMap<HTMLTemplateElement, DocumentFragment>();
      const content = vi
        .spyOn(HTMLTemplateElement.prototype, 'content', 'get')
        .mockImplementation(function (this: HTMLTemplateElement) {
          let fragment = contents.get(this);
          if (!fragment) {
            fragment = document.createDocumentFragment();
            Object.defineProperty(fragment, 'ownerDocument', { value: inert });
            contents.set(this, fragment);
          }
          return fragment;
        });
      try {
        mount(
          render(
            '<div><template><i>x</i>y</template></div>',
            {},
            undefined,
            form
          )
        );
      } finally {
        content.mockRestore();
      }
      expect(inert.createElement).toHaveBeenCalledWith('i');
      expect(inert.createTextNode.mock.calls.map(([t]) => t)).toEqual([
        'x',
        'y',
      ]);
    }
  });

  it('keeps template text inert when a ref moves the content out', () => {
    for (const render of [cards.renderDev, cards.renderAot]) {
      const secret = signal('A');
      const host = mount(
        render(
          '<div><template @ref="t"><b>{{ secret() }}</b></template></div>',
          { t: extractOnRef(), secret },
          undefined,
          form
        )
      );
      secret.set('B');
      expect(host.querySelector('b')?.textContent).toBe('{{ secret() }}');
    }
  });

  it('keeps a component tag in template content inert in each @for item', () => {
    const template =
      '<div @for="x of xs()"><template @ref="t"><Probe></Probe></template></div>';
    const outputs = [
      () =>
        html(template, {
          t: extractOnRef(),
          xs: signal([1, 2]),
          Probe,
          __importedIdentifiers: new Set(['Probe']),
        }),
      () =>
        cards.renderAot(
          template,
          { t: extractOnRef(), xs: signal([1, 2]) },
          undefined,
          form
        ),
    ];
    for (const render of outputs) {
      probes = 0;
      const host = mount(render());
      expect(probes).toBe(0);
      expect(host.querySelectorAll('probe')).toHaveLength(2);
    }
  });

  it.each(['template', 'Template'])(
    'keeps <%s> content inert through the projection',
    tag => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const template = `<Card><p>body</p><${tag} data-slot="footer"><b @click="hits.set(hits() + 1)" [title]="a()">{{ a() }}</b></${tag}></Card>`;
        for (const render of [cards.renderDev, cards.renderAot]) {
          const hits = signal(0);
          const host = mount(
            render(template, { hits, a: signal('A') }, undefined, form)
          );
          const b = host.querySelector('.ui-card-footer b') as HTMLElement;
          b.click();
          expect(hits()).toBe(0);
          expect(b.outerHTML).not.toMatch(/title=|data-on|data-bind/);
          expect(b.textContent).toBe('{{ a() }}');
        }
      } finally {
        warn.mockRestore();
      }
    }
  );
});

describe.each(AOT_FORMS)(
  'SVG namespace at HTML integration points — %s form',
  form => {
    it.each([
      ['<g><desc><p>d</p></desc></g>', ['p']],
      ['<g><Desc><p>d</p></Desc></g>', ['p']],
      ['<g><foreignObject><div>x</div></foreignObject></g>', ['div']],
    ])('keeps HTML inside %s', (template, htmlTags) => {
      for (const render of [cards.renderDev, cards.renderAot]) {
        const host = mount(render(template, {}, undefined, form));
        for (const tag of htmlTags)
          expect(host.querySelector(tag)?.namespaceURI).toBe(
            'http://www.w3.org/1999/xhtml'
          );
      }
    });
  }
);

// Own parity: registering `Button` would make dev warn about every `<button>` in the corpus.
const atoms = createParity({ Button, Badge });

describe.each(AOT_FORMS)(
  'an atom rendering Icon() beside its children — %s form',
  form => {
    it.each([
      ['<Button iconStart="\'x\'">Label</Button>', '</span>Label</button>'],
      ['<Badge iconStart="\'x\'">Label</Badge>', '</span>Label</span>'],
    ])('%s renders its children once', (template, end) => {
      const dev = normalize(
        mount(atoms.renderDev(template, {}, undefined, form))
      );
      const built = normalize(
        mount(atoms.renderAot(template, {}, undefined, form))
      );
      expect(dev).toContain(end);
      expect(dev).not.toContain('data-icon="x">Label');
      expect(built).toBe(dev);
    });
  }
);

/** Build-compiled, its `<slot>` mounted unconditionally. */
function BarePanel(): Rendered {
  return outer.renderAot('<div class="panel"><slot></slot></div>', {});
}

const outer = createParity({ Button, Boom, ErrorBoundary, BarePanel });

// BUG-120: a boundary outside the slot receiver catches a crash in slotted content.
describe.each(AOT_FORMS)(
  'a boundary outside the slot receiver — %s form',
  form => {
    let caught: (string | undefined)[] = [];
    const scope = () => ({ err: signal<Error | null>(null) });
    const reset: Step = s => {
      const err = s.err as ReturnType<typeof signal<Error | null>>;
      caught.push(err()?.message);
      err.set(null);
    };
    const page = (inner: string) =>
      `<div @error="err">${inner}<b @fallback>caught</b></div>`;

    it.each([
      [page('<BarePanel><Boom></Boom></BarePanel>'), [reset]],
      [page('<Button><Boom></Boom></Button>'), [reset]],
      [
        '<ErrorBoundary><Button><Boom></Boom></Button><em slot="fallback">caught</em></ErrorBoundary>',
        [],
      ],
      [page('<BarePanel><Button><Boom></Boom></Button></BarePanel>'), [reset]],
    ] as const)('%s', async (template, steps) => {
      caught = [];
      const c: Case = {
        name: template,
        template,
        scope,
        steps: [...steps],
        shows: [],
      };
      const dev = (t: string, s: Scope) =>
        outer.renderDev(t, s, undefined, form);
      const aot = (t: string, s: Scope) =>
        outer.renderAot(t, s, undefined, form);
      const jit = await run(c, dev);
      const built = await run(c, aot);

      for (const [path, result] of [
        ['dev', jit],
        ['build', built],
      ] as const) {
        expect(result.snapshots[0], path).toContain('caught');
        expect(result.snapshots[0], path).not.toContain('display: none');
        expect(result.snapshots[0], path).not.toContain('<boom');
        // Button warns that it has no accessible name; nothing may error.
        expect(result.logged, path).not.toContain('error');
      }
      if (steps.length) {
        expect(caught).toEqual(['boom', 'boom']);
        expect(jit.snapshots[1]).toContain('display: none');
      }
      expect(built.snapshots).toEqual(jit.snapshots);
      expect(built.logged).toEqual(jit.logged);
    });
  }
);
