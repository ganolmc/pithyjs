import { describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';

import { signal } from '@pithyjs/signals';
import { html, onDestroy } from '@pithyjs/core';
import { defaultConfig } from '../../core/src/config';
import { drainDestroyCallbacks } from '../../core/src/runtime/onDestroy';
import {
  collectUnhandledSSRRenderCrashes,
  resetSSRRenderCrashes,
} from '../../core/src/compile/ssrCrashes';
import { __resetComponentTagWarnings } from '../../core/src/compile/binds/bindComponentsTags';
import { Show } from '../src/structural/Show';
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

defaultConfig.devHighlightDomUpdates = false;

const { renderAot, renderDev } = createParity({ Card, Meter, Show });

type Shape = 'forwarded-reads-child-name';

interface Exclusion {
  bug: string;
  why: string;
  /** The generator never produces this shape. */
  avoid?: Shape;
  /** This console message, on this side, is left out of the comparison, in programs with the bug's shape. */
  mute?: {
    side: 'dev' | 'build';
    message: RegExp;
    in: (p: Program) => boolean;
  };
}

/** Divergences the fuzz steps around, each keyed to its bug. Delete a row once the bug is fixed. */
const EXCLUSIONS: readonly Exclusion[] = [
  {
    bug: 'BUG-109',
    mute: {
      side: 'dev',
      message: /is imported but used as '<meter>'/,
      in: p =>
        has(
          p,
          (n, up) =>
            n.k === 'meter' && up.some(a => a.k === 'if' || a.k === 'switch')
        ),
    },
    why: 'dev warns that <Meter> is used lowercase when it sits in an @if or @case branch',
  },
];

const excluded = (shape: Shape) => EXCLUSIONS.some(e => e.avoid === shape);

/**
 * Known bugs the grammar cannot reach, so they need no row: no <For>,
 * @error-boundary, <template>, getter, bare-word attribute, plain-value
 * scope entry or function expression is generated, every fixture is
 * runtime-compiled with one default slot, and no fixture throws or writes
 * the page's signals.
 */
const NOT_GENERATED = ['BUG-056', 'BUG-072', 'BUG-087', 'BUG-091', 'BUG-096'];

type Node =
  | { k: 'text'; s: string }
  | { k: 'interp'; e: string }
  | { k: 'el'; tag: string; attrs: string[]; kids: Node[] }
  | { k: 'button'; act: string; kids: Node[] }
  | { k: 'card'; title: string; fwd: string[]; kids: Node[]; footer: Node[] }
  | { k: 'meter'; fwd: string[]; kids: Node[] }
  | { k: 'show'; kids: Node[]; fallback: Node[] }
  | { k: 'if'; branches: { dir: string; host: Node }[] }
  | {
      k: 'switch';
      on: string;
      cases: { dir: string; host: Node }[];
    }
  | { k: 'for'; dir: string; host: Node };

type Step =
  | { k: 'set'; key: 'n' | 'on' | 'title' | 'users'; value: unknown }
  | { k: 'click'; index: number };

interface Program {
  form: Form;
  nodes: Node[];
  ownDestroy: boolean;
  steps: Step[];
}

function childrenOf(n: Node): Node[] {
  switch (n.k) {
    case 'el':
    case 'button':
    case 'meter':
      return n.kids;
    case 'card':
      return [...n.kids, ...n.footer];
    case 'show':
      return [...n.kids, ...n.fallback];
    case 'if':
      return n.branches.map(b => b.host);
    case 'switch':
      return n.cases.map(c => c.host);
    case 'for':
      return [n.host];
    default:
      return [];
  }
}

/** `up` lists the node's ancestors, outermost first. */
function has(p: Program, test: (n: Node, up: Node[]) => boolean): boolean {
  const walk = (n: Node, up: Node[]): boolean =>
    test(n, up) || childrenOf(n).some(c => walk(c, [...up, n]));
  return p.nodes.some(n => walk(n, []));
}

const NAMES = ['', 'one', 'two', 'three', 'four'];
const user = (id: number, renamed = false) => ({
  id,
  name: NAMES[id] + (renamed ? '*' : ''),
});

const scopeOf = (): Scope => ({
  n: signal(1),
  on: signal(true),
  title: signal('a'),
  users: signal([user(1), user(2)]),
});

interface Ctx {
  depth: number;
  loops: { item: string; index: string | null }[];
}

const pick = (options: string[]) => fc.constantFrom(...options);

function exprs(ctx: Ctx, cardRoot = false) {
  const shadowed = cardRoot && excluded('forwarded-reads-child-name');
  const title = shadowed ? [] : ['title()'];
  const fromTitle = title.length ? ["title() === 'a'"] : [];
  const num = [
    'n()',
    'n() + 1',
    'users().length',
    ...ctx.loops.flatMap(l => [
      `${l.item}().id`,
      ...(l.index ? [`${l.index}()`] : []),
    ]),
  ];
  const bool = [
    'on()',
    '!on()',
    'n() > 1',
    ...fromTitle,
    ...ctx.loops.map(l => `${l.item}().id > 2`),
  ];
  const str = [
    "'s' + n()",
    ...title,
    ...ctx.loops.map(l => `${l.item}().name`),
  ];
  return {
    num: pick(num),
    bool: pick(bool),
    any: pick([...num, ...bool, ...str]),
    titled: !shadowed,
  };
}

const cache = new Map<string, fc.Arbitrary<Node>>();

function node(ctx: Ctx): fc.Arbitrary<Node> {
  const key = JSON.stringify(ctx);
  let arb = cache.get(key);
  if (!arb) {
    arb = fc.oneof(
      { withCrossShrink: true },
      leaf(ctx),
      ...(ctx.depth > 0 ? branches(ctx) : [])
    );
    cache.set(key, arb);
  }
  return arb;
}

const deeper = (ctx: Ctx): Ctx => ({ ...ctx, depth: ctx.depth - 1 });
const kids = (ctx: Ctx, max = 2) => fc.array(node(ctx), { maxLength: max });

function leaf(ctx: Ctx): fc.Arbitrary<Node> {
  const { any } = exprs(ctx);
  return fc.oneof(
    pick(['x', 'k ', ' ']).map(s => ({ k: 'text' as const, s })),
    any.map(e => ({ k: 'interp' as const, e })),
    button(ctx),
    meter(ctx)
  );
}

function button(ctx: Ctx): fc.Arbitrary<Node> {
  const acts = [
    'n.set(n() + 1)',
    'on.set(!on())',
    ...(exprs(ctx).titled ? ["title.set(title() === 'a' ? 'b' : 'a')"] : []),
    'users.set(users().slice(1))',
    'users.set(users().slice().reverse())',
    ...ctx.loops.map(l => `n.set(${l.item}().id)`),
  ];
  const text = exprs(ctx).any.map(e => ({ k: 'interp' as const, e }));
  return fc.record({
    k: fc.constant('button' as const),
    act: pick(acts),
    kids: fc.array(
      fc.oneof(text, fc.constant({ k: 'text' as const, s: 'b' })),
      { maxLength: 2 }
    ),
  });
}

function forwarded(ctx: Ctx, card: boolean): fc.Arbitrary<string[]> {
  // [title] would collide with Card's title prop.
  return attrs(ctx, card).map(list =>
    list.filter(a => !a.startsWith('[title]'))
  );
}

function meter(ctx: Ctx): fc.Arbitrary<Node> {
  return fc.record({
    k: fc.constant('meter' as const),
    fwd: forwarded(ctx, false),
    kids: ctx.depth <= 0 ? fc.constant<Node[]>([]) : kids(deeper(ctx), 1),
  });
}

function attrs(ctx: Ctx, cardRoot = false): fc.Arbitrary<string[]> {
  const { num, bool, any } = exprs(ctx, cardRoot);
  return fc
    .record(
      {
        title: any.map(e => `[title]="${e}"`),
        label: num.map(e => `data-label="row {{ ${e} }}"`),
        tone: num.map(e => `class="tone tone-{{ ${e} }}"`),
        offset: num.map(
          e => `style="top: 1px; left: {{ ${e} }}px; z-index: 2"`
        ),
        cls: bool.map(e => `[class.on]="${e}"`),
        classes: bool.map(e => `[classes]="{ hot: ${e} }"`),
        color: bool.map(e => `[style.color]="${e} ? 'red' : 'blue'"`),
        width: num.map(e => `[style.width]="(${e}) * 10 + 'px'"`),
      },
      { requiredKeys: [] }
    )
    .map(r => Object.values(r).filter((a): a is string => a !== undefined));
}

function branches(ctx: Ctx): fc.Arbitrary<Node>[] {
  return [host(ctx), ifChain(ctx), switchNode(ctx), forNode(deeper(ctx))];
}

function ifChain(ctx: Ctx): fc.Arbitrary<Node> {
  const inner = deeper(ctx);
  const { bool } = exprs(ctx);
  // @for on a branch is a rejected form: the build warns at compile time, dev
  // only when the loop binds. The corpus pins it.
  const ifHost = host(inner);
  return fc
    .tuple(
      bool,
      ifHost,
      fc.array(fc.tuple(bool, ifHost), { maxLength: 2 }),
      fc.option(ifHost, { nil: undefined })
    )
    .map(([cond, first, rest, last]) => ({
      k: 'if' as const,
      branches: [
        { dir: `@if="${cond}"`, host: first },
        ...rest.map(([c, h]) => ({ dir: `@else-if="${c}"`, host: h })),
        ...(last ? [{ dir: '@else', host: last }] : []),
      ],
    }));
}

function switchNode(ctx: Ctx): fc.Arbitrary<Node> {
  const inner = deeper(ctx);
  const caseHost = host(inner);
  return fc
    .record({
      on: pick(['n()', 'users().length']),
      matches: fc.uniqueArray(fc.integer({ min: 0, max: 3 }), {
        minLength: 1,
        maxLength: 3,
      }),
      hosts: fc.array(caseHost, { minLength: 4, maxLength: 4 }),
      dflt: fc.boolean(),
    })
    .map(({ on, matches, hosts, dflt }) => ({
      k: 'switch' as const,
      on,
      cases: [
        ...matches.map((m, i) => ({ dir: `@case="${m}"`, host: hosts[i]! })),
        ...(dflt ? [{ dir: '@default', host: hosts[3]! }] : []),
      ],
    }));
}

function host(ctx: Ctx): fc.Arbitrary<Node> {
  const { any } = exprs(ctx);
  const slot = (max = 2) => kids(deeper(ctx), max);
  const el = fc.record({
    k: fc.constant('el' as const),
    tag: pick(['div', 'section', 'span', 'b', 'i']),
    attrs: attrs(ctx),
    kids: kids(deeper(ctx)),
  });
  const card = fc.record({
    k: fc.constant('card' as const),
    title: fc.oneof(
      pick(["'lit'"]),
      any.filter(e => /name|title|'s'/.test(e))
    ),
    fwd: forwarded(ctx, true),
    kids: slot(),
    footer: slot(1),
  });
  const show = fc.record({
    k: fc.constant('show' as const),
    kids: slot(),
    fallback: slot(1),
  });
  return fc.oneof(el, button(ctx), card, show, meter(ctx));
}

function forNode(ctx: Ctx): fc.Arbitrary<Node> {
  const level = ctx.loops.length;
  if (level >= 2) return host(ctx);
  const item = ['u', 'w'][level]!;
  const index = ['i', 'j'][level]!;
  return fc
    .record({ withIndex: fc.boolean(), track: fc.boolean() })
    .chain(({ withIndex, track }) => {
      const loops = [...ctx.loops, { item, index: withIndex ? index : null }];
      const inner = { ...ctx, loops };
      return host(inner).map(h => ({
        k: 'for' as const,
        dir: `@for="${withIndex ? `(${item}, ${index})` : item} of users()"${track ? ` track="${item}.id"` : ''}`,
        host: h,
      }));
    });
}

function print(n: Node, dirs = ''): string {
  const d = dirs ? ` ${dirs}` : '';
  const all = (list: Node[]) => list.map(c => print(c)).join('');
  const fwd = (list: string[]) => list.map(a => ` ${a}`).join('');
  switch (n.k) {
    case 'text':
      return n.s;
    case 'interp':
      return `{{ ${n.e} }}`;
    case 'el':
      return `<${n.tag}${fwd(n.attrs)}${d}>${all(n.kids)}</${n.tag}>`;
    case 'button':
      return `<button @click="${n.act}"${d}>${all(n.kids)}</button>`;
    case 'card':
      return `<Card title="${n.title}"${fwd(n.fwd)}${d}>${all(n.kids)}${n.footer.length ? `<small slot="footer">${all(n.footer)}</small>` : ''}</Card>`;
    case 'meter':
      return `<Meter value="n"${fwd(n.fwd)}${d}>${all(n.kids)}</Meter>`;
    case 'show':
      return `<Show when="on"${d}>${all(n.kids)}${n.fallback.length ? `<i slot="fallback">${all(n.fallback)}</i>` : ''}</Show>`;
    case 'if':
      return n.branches.map(b => print(b.host, b.dir)).join('');
    case 'switch':
      return `<div @switch="${n.on}"${d}>${n.cases.map(c => print(c.host, c.dir)).join('')}</div>`;
    case 'for':
      return print(n.host, [dirs, n.dir].filter(Boolean).join(' '));
  }
}

const KINDS = [
  'interp',
  'attr',
  'class',
  'classes',
  'style',
  'click',
  'if',
  'else-if',
  'else',
  'switch',
  'for',
  'track',
  'index',
  'card',
  'meter',
  'show',
  'slot-default',
  'show-default',
  'slot-named',
  'forwarded',
  'nested',
  'own-destroy',
] as const;
type Kind = (typeof KINDS)[number];

function kindsOf(p: Program): Set<Kind> {
  const found = new Set<Kind>();
  const attr = (a: string) =>
    found.add(
      a.startsWith('[title]')
        ? 'attr'
        : a.startsWith('[class.')
          ? 'class'
          : a.startsWith('[classes]')
            ? 'classes'
            : 'style'
    );
  const walk = (n: Node, structural: boolean): void => {
    const all = (list: Node[], s = structural) => list.forEach(c => walk(c, s));
    const nest = () => structural && found.add('nested');
    switch (n.k) {
      case 'interp':
        found.add('interp');
        break;
      case 'el':
        n.attrs.forEach(attr);
        all(n.kids);
        break;
      case 'button':
        found.add('click');
        all(n.kids);
        break;
      case 'card':
      case 'meter':
      case 'show':
        found.add(n.k);
        if (n.k !== 'show' && n.fwd.length) {
          found.add('forwarded');
          n.fwd.forEach(attr);
        }
        if (n.kids.length && n.k !== 'meter') found.add('slot-default');
        if (n.kids.length && n.k === 'show') found.add('show-default');
        if (
          (n.k === 'card' ? n.footer : n.k === 'show' ? n.fallback : []).length
        )
          found.add('slot-named');
        all(n.kids);
        if (n.k === 'card') all(n.footer);
        if (n.k === 'show') all(n.fallback);
        break;
      case 'if':
        nest();
        for (const b of n.branches) {
          found.add(
            b.dir.startsWith('@if')
              ? 'if'
              : b.dir.startsWith('@else-if')
                ? 'else-if'
                : 'else'
          );
          walk(b.host, true);
        }
        break;
      case 'switch':
        nest();
        found.add('switch');
        n.cases.forEach(c => walk(c.host, true));
        break;
      case 'for':
        nest();
        found.add('for');
        if (n.dir.includes(' track=')) found.add('track');
        if (n.dir.startsWith('@for="(')) found.add('index');
        walk(n.host, true);
        break;
    }
  };
  p.nodes.forEach(n => walk(n, false));
  if (p.ownDestroy) found.add('own-destroy');
  return found;
}

const usersValue = fc
  .uniqueArray(
    fc.record({ id: fc.integer({ min: 1, max: 4 }), renamed: fc.boolean() }),
    {
      selector: r => r.id,
      maxLength: 4,
    }
  )
  .map(rows => rows.map(r => user(r.id, r.renamed)));

const step: fc.Arbitrary<Step> = fc.oneof(
  fc
    .integer({ min: 0, max: 3 })
    .map(value => ({ k: 'set' as const, key: 'n' as const, value })),
  fc.boolean().map(value => ({ k: 'set' as const, key: 'on' as const, value })),
  pick(['a', 'b', 'c']).map(value => ({
    k: 'set' as const,
    key: 'title' as const,
    value,
  })),
  usersValue.map(value => ({
    k: 'set' as const,
    key: 'users' as const,
    value,
  })),
  fc.nat({ max: 5 }).map(index => ({ k: 'click' as const, index }))
);

const ROOT: Ctx = {
  depth: 3,
  loops: [],
};

const programs: fc.Arbitrary<Program> = fc
  .record({
    form: fc.constantFrom<Form>('tagged', 'call'),
    nodes: fc.array(node(ROOT), { minLength: 1, maxLength: 3 }),
    ownDestroy: fc.boolean(),
    steps: fc.array(step, { maxLength: 6 }),
  })
  // A whitespace-only template is left to the runtime compiler, which the harness rejects.
  .filter(p => p.nodes.some(n => n.k !== 'text' || n.s.trim() !== ''));

const templateOf = (p: Program) => p.nodes.map(n => print(n)).join('');

interface Run {
  snapshots: string[];
  destroyed: string[][];
  /** `[checkpoint] level: message`, so a warning moved to another write still differs. */
  logged: string[];
  /** Server renders only: what would fail the route. */
  crashes?: string[];
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

const onServer = globalThis as { __PITHY_SSR__?: boolean };

async function play(
  p: Program,
  render: (template: string, scope: Scope, form: Form) => Rendered
): Promise<Run> {
  const logged: string[] = [];
  let at = 0;
  const muted = (['error', 'warn', 'log'] as const).map(level =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      if (level !== 'log') logged.push(`[${at}] ${level}: ${String(args[0])}`);
    })
  );
  const thrown = (err: unknown) => `THROW ${(err as Error).message}`;
  try {
    // A callback a failed run left pending would land in the next run.
    drainDestroyCallbacks();
    resetSSRRenderCrashes();
    // BUG-109's warning fires once per process; each run must start fresh.
    __resetComponentTagWarnings();
    destroyed = [];
    const scope = scopeOf();
    let host: HTMLElement;
    try {
      if (p.ownDestroy) onDestroy(() => destroyed.push('page'));
      host = mount(render(templateOf(p), scope, p.form));
    } catch (err) {
      return { snapshots: [thrown(err)], destroyed: [], logged };
    }
    await settle();
    const snapshots = [normalize(host)];
    // Before the unmount: a server render fails its route on any of these.
    const crashes = onServer.__PITHY_SSR__
      ? collectUnhandledSSRRenderCrashes().map(c => `${c.tag}: ${c.error}`)
      : [];
    const destroyedAt = [[...destroyed]];
    for (const s of p.steps) {
      at++;
      try {
        if (s.k === 'set')
          (scope[s.key] as { set: (v: unknown) => void }).set(s.value);
        else {
          const buttons = host.querySelectorAll('button');
          buttons[s.index % Math.max(buttons.length, 1)]?.click();
        }
        await settle();
        snapshots.push(normalize(host));
      } catch (err) {
        snapshots.push(thrown(err));
      }
      destroyedAt.push([...destroyed]);
    }
    at++;
    try {
      unmount(host);
    } catch (err) {
      snapshots.push(thrown(err));
    }
    destroyedAt.push([...destroyed]);
    return { snapshots, destroyed: destroyedAt, logged, crashes };
  } finally {
    for (const spy of muted) spy.mockRestore();
  }
}

const dev = (t: string, s: Scope, f: Form) => renderDev(t, s, undefined, f);
const aot = (t: string, s: Scope, f: Form) => renderAot(t, s, undefined, f);

function describeStep(s: Step): string {
  return s.k === 'set'
    ? `set ${s.key} = ${JSON.stringify(s.value)}`
    : `click button #${s.index}`;
}

function report(p: Program, jit: Run, built: Run): string {
  const side = (r: Run) =>
    [
      ...r.snapshots.map((snap, i) => `  [${i}] ${snap}`),
      `  destroyed: ${JSON.stringify(r.destroyed)}`,
      `  logged: ${JSON.stringify(r.logged)}`,
    ].join('\n');
  return [
    `form: ${p.form}${p.ownDestroy ? ', page registers onDestroy' : ''}`,
    `template: ${templateOf(p)}`,
    `steps: ${p.steps.map(describeStep).join('; ') || '(none)'}`,
    `dev:\n${side(jit)}`,
    `build:\n${side(built)}`,
  ].join('\n');
}

const env = (name: string): number | undefined => {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${name} must be an integer, got "${raw}"`);
  }
  return parsed;
};

const DEFAULT_RUNS = 1000;
const numRuns = env('FC_NUM_RUNS') ?? DEFAULT_RUNS;
if (numRuns < 1) {
  throw new Error(`FC_NUM_RUNS must be at least 1, got ${numRuns}`);
}

const parameters: fc.Parameters<[Program]> = {
  seed: env('FC_SEED') ?? 20261020,
  numRuns,
  path: process.env.FC_PATH || undefined,
};
const fullCorpus = !parameters.path && numRuns >= DEFAULT_RUNS;

// Dev parses a template once per mount, a build once.
const COMPILE_WARNING = /is not interpolated|cannot interpolate/;

// The messages `evalDiagnostics.ts` and `compileExpression` build for both paths.
const SHARED_MESSAGE =
  /^\[\d+\] \w+: \[PithyJS\] (?:❌ Error evaluating |⚠️ Failed to evaluate |❌ Invalid render result |❌ Failed to compile expression |🔍 Component <[^>]+> received unexpected props|<[^>]+> \[[^\]]+\] sets an attribute |⚠️ Duplicate @for key )/;

function comparable(r: Run, side: 'dev' | 'build', p: Program): string {
  const muted = (line: string) =>
    EXCLUSIONS.some(
      e =>
        e.mute?.side === side &&
        e.mute.in(p) &&
        e.mute.message.test(line.replace(/^\[\d+\] \w+: /, ''))
    );
  return JSON.stringify({
    snapshots: r.snapshots,
    destroyed: r.destroyed,
    // Full text where both paths share a message builder, else checkpoint and level.
    logged: r.logged
      .filter(line => !muted(line) && !COMPILE_WARNING.test(line))
      .map(line =>
        SHARED_MESSAGE.test(line) ? line : line.replace(/:[\s\S]*/, '')
      ),
  });
}

const same = (p: Program, jit: Run, built: Run) =>
  comparable(jit, 'dev', p) === comparable(built, 'build', p);

const threw = (r: Run) => r.snapshots.some(s => s.startsWith('THROW '));

const off: Step = { k: 'set', key: 'on', value: false };
const on: Step = { k: 'set', key: 'on', value: true };

type Expected = Partial<Pick<Run, 'snapshots' | 'destroyed'>>;

/**
 * Fixed repros for rows the default runs rarely or never reach. Keep a pin after its row goes.
 * `dev` is the correct output; `built` is the build's output while the bug stands, and goes with its row.
 */
const interpNode = (e: string): Node => ({ k: 'interp', e });
const elNode = (
  tag: string,
  attrs: string[] = [],
  kids: Node[] = []
): Node => ({
  k: 'el',
  tag,
  attrs,
  kids,
});
const cardNode = (title: string, kids: Node[] = []): Node => ({
  k: 'card',
  title,
  fwd: [],
  kids,
  footer: [],
});
const fallback = (list: Node[]): Node => ({
  k: 'show',
  kids: [],
  fallback: list,
});

/** Pins are structured, so the shape-scoped mutes see what they render. */
const PINNED: {
  bug: string;
  nodes: Node[];
  steps: Step[];
  dev: Expected;
  built?: Expected;
}[] = [
  {
    bug: 'BUG-103',
    nodes: [
      cardNode("'o'", [
        cardNode("'p'", [elNode('b', [], [interpNode('n()')])]),
      ]),
    ],
    steps: [],
    dev: {
      snapshots: [
        '<article class="card"><h3>o</h3><article class="card"><h3>p</h3><b>1</b><footer></footer></article><footer></footer></article>',
      ],
    },
  },
  {
    bug: 'BUG-104',
    nodes: [fallback([{ k: 'meter', fwd: [], kids: [] }])],
    steps: [off],
    dev: {
      snapshots: [
        '<div></div>',
        '<div><i slot="fallback"><meter value="1">1</meter></i></div>',
      ],
    },
  },
  {
    bug: 'BUG-063',
    nodes: [
      {
        k: 'show',
        kids: [elNode('b', [], [interpNode('n()')])],
        fallback: [],
      },
    ],
    steps: [off, on, { k: 'set', key: 'n', value: 3 }],
    dev: {
      snapshots: [
        '<div><b>1</b></div>',
        '<div></div>',
        '<div><b>1</b></div>',
        '<div><b>3</b></div>',
      ],
    },
  },
  {
    bug: 'BUG-105',
    nodes: [
      fallback([
        { k: 'if', branches: [{ dir: '@if="on()"', host: cardNode("'x'") }] },
      ]),
    ],
    steps: [],
    dev: { snapshots: ['<div></div>'], destroyed: [[], []] },
  },
  {
    bug: 'BUG-105',
    nodes: [
      fallback([
        { k: 'if', branches: [{ dir: '@if="on()"', host: cardNode("'x'") }] },
      ]),
    ],
    steps: [off],
    dev: {
      snapshots: ['<div></div>', '<div><i slot="fallback"></i></div>'],
      destroyed: [[], [], []],
    },
  },
  {
    bug: 'BUG-106',
    nodes: [
      fallback([
        elNode('div', ['[class.on]="n() > 1"', '[classes]="{ hot: true }"']),
      ]),
    ],
    steps: [{ k: 'set', key: 'n', value: 2 }, off],
    dev: {
      snapshots: [
        '<div></div>',
        '<div></div>',
        '<div><i slot="fallback"><div class="on hot"></div></i></div>',
      ],
    },
  },
  {
    bug: 'BUG-111',
    nodes: [fallback([{ k: 'show', kids: [], fallback: [] }])],
    steps: [off, on, off],
    dev: {
      snapshots: [
        '<div></div>',
        '<div><i slot="fallback"><div></div></i></div>',
        '<div></div>',
        '<div><i slot="fallback"><div></div></i></div>',
      ],
    },
  },
  {
    bug: 'BUG-111',
    nodes: [fallback([cardNode("'x'")])],
    steps: [off, on, off],
    dev: {
      snapshots: [
        '<div></div>',
        '<div><i slot="fallback"><article class="card"><h3>x</h3><footer></footer></article></i></div>',
        '<div></div>',
        '<div><i slot="fallback"><article class="card"><h3>x</h3><footer></footer></article></i></div>',
      ],
      destroyed: [[], [], ['x'], ['x'], ['x', 'x']],
    },
  },
];

describe('JIT↔AOT differential fuzz', () => {
  it('applies a mute only to programs with its shape', () => {
    const p: Program = {
      form: 'tagged',
      nodes: [
        {
          k: 'if',
          branches: [
            { dir: '@if="on()"', host: { k: 'meter', fwd: [], kids: [] } },
          ],
        },
      ],
      ownDestroy: false,
      steps: [],
    };
    const clean: Run = { snapshots: ['x'], destroyed: [[]], logged: [] };
    const warned: Run = {
      ...clean,
      logged: ["[0] warn: Component 'Meter' is imported but used as '<meter>'"],
    };
    // BUG-109's shape is in the program, so dev's warning is left out.
    expect(same(p, warned, clean)).toBe(true);
    // Scoped: without the shape, the same warning differs.
    expect(same({ ...p, nodes: [elNode('b')] }, warned, clean)).toBe(false);
  });

  it('compares console records per checkpoint, not over the whole run', async () => {
    const warnAt = (when: 'mount' | 'destroy') => (): Rendered => {
      if (when === 'mount') console.warn('w');
      const el = document.createElement('div');
      return {
        el,
        destroy: () => {
          if (when === 'destroy') console.warn('w');
        },
      };
    };
    const p: Program = {
      form: 'tagged',
      nodes: [{ k: 'text', s: 'x' }],
      ownDestroy: false,
      steps: [],
    };
    const atMount = await play(p, warnAt('mount'));
    expect(same(p, atMount, await play(p, warnAt('mount')))).toBe(true);
    expect(same(p, atMount, await play(p, warnAt('destroy')))).toBe(false);
  });

  // @codex:example pithy.aot.codegen
  it.each(PINNED.map(pin => [pin.bug, pin] as const))(
    '%s repro: shows the bug while its row exists, agrees once it is deleted',
    async (bug, pin) => {
      const p: Program = {
        form: 'tagged',
        nodes: pin.nodes,
        ownDestroy: false,
        steps: pin.steps,
      };
      const jit = await play(p, dev);
      const built = await play(p, aot);
      const why = report(p, jit, built);
      expect(threw(jit) || threw(built), why).toBe(false);
      expect(jit, why).toMatchObject(pin.dev);
      if (EXCLUSIONS.some(e => e.bug === bug))
        expect(
          built,
          `${bug} changed in the build: if fixed, delete its EXCLUSIONS row\n${why}`
        ).toMatchObject(pin.built ?? {});
      else expect(same(p, jit, built), why).toBe(true);
    }
  );

  it(
    'renders every generated template the same in dev and in a build, through every write, click and teardown',
    async () => {
      const generated = Object.fromEntries(KINDS.map(k => [k, 0])) as Record<
        Kind,
        number
      >;
      const changed = { ...generated };
      // Counted only while the property passes, so shrinking never inflates them.
      let passing = true;
      // The last failing evaluation is the shrunk counterexample; a replay could miss process-state bugs.
      let failure: { p: Program; jit: Run; built: Run } | undefined;
      const result = await fc.check(
        fc.asyncProperty(programs, async p => {
          const jit = await play(p, dev);
          const built = await play(p, aot);
          // Two equal THROW snapshots compare equal, so a throw must not pass for parity.
          const ok = !threw(jit) && !threw(built) && same(p, jit, built);
          if (!ok) {
            passing = false;
            failure = { p, jit, built };
          }
          if (passing) {
            const kinds = kindsOf(p);
            const steps = jit.snapshots.filter(
              (s, i) => i > 0 && s !== jit.snapshots[i - 1]
            ).length;
            for (const k of kinds) {
              generated[k]++;
              changed[k] += steps;
            }
          }
          return ok;
        }),
        parameters
      );
      if (result.failed) {
        const p = result.counterexample![0];
        // Only the pair recorded for this very counterexample, never one left from an earlier candidate.
        const message =
          failure?.p === p
            ? report(p, failure.jit, failure.built)
            : `${templateOf(p)} (the property threw before comparing)`;
        throw new Error(
          `dev and the build disagree or throw (seed ${result.seed}, path "${result.counterexamplePath}", after ${result.numShrinks} shrinks):\n${message}${result.errorInstance ? `\n${String(result.errorInstance)}` : ''}`
        );
      }
      // A replay or a short run need not reach every kind.
      if (fullCorpus) {
        for (const k of KINDS) {
          expect(generated[k], `no template contained ${k}`).toBeGreaterThan(0);
          expect(
            changed[k],
            `no step changed a template containing ${k}`
          ).toBeGreaterThan(0);
        }
      }
      expect(
        EXCLUSIONS.filter(e => NOT_GENERATED.includes(e.bug)),
        'a bug is either excluded or out of the grammar, not both'
      ).toEqual([]);
    },
    // 1000 runs: 36s alone in CI, 42-60s+ beside a second worker.
    10_000 + numRuns * 110
  );

  it(
    'renders every generated template the same on the server',
    async () => {
      onServer.__PITHY_SSR__ = true;
      try {
        await fc.assert(
          fc.asyncProperty(programs, async generated => {
            const p = { ...generated, steps: [] };
            const jit = await play(p, dev);
            const built = await play(p, aot);
            const crashes = [...(jit.crashes ?? []), ...(built.crashes ?? [])];
            if (
              threw(jit) ||
              threw(built) ||
              crashes.length ||
              !same(p, jit, built)
            )
              throw new Error(
                `${report(p, jit, built)}\ncrashes: ${crashes.join(', ')}`
              );
          }),
          parameters
        );
      } finally {
        delete onServer.__PITHY_SSR__;
      }
    },
    10_000 + numRuns * 110
  );
});
