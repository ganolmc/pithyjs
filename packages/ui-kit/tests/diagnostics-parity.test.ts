import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { __resetBoundPropWarnings } from '../../core/src/compile/binds/propWarnings';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { Show } from '../src/structural/Show';
import {
  createParity,
  mount,
  unmount,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

// B1: a dev diagnostic must survive the switch of `vite dev` to the AOT path,
// so each row is logged at the same level, with the same text, on both paths.
const boom = () => {
  throw new Error('boom');
};
const Card = (props: { title?: unknown }): Rendered =>
  html('<b>{{ title }}</b>', { title: props.title });
const Bad = () => ({}) as Rendered;
const Tag = ({ label }: { label?: unknown }): Rendered =>
  html('<b>{{ label }}</b>', { label });
const Boom = (): Rendered => boom();
// Renders slot "a", so M9 content has somewhere to go (BUG-130 warns otherwise).
const Box = (): Rendered =>
  html('<b><slot></slot><slot name="a"></slot></b>', {});

const parity = createParity({ Card, Bad, Boom, Box, ErrorBoundary, Show, Tag });
const PATHS = ['renderJit', 'renderAot'] as const;
type Level = 'error' | 'warn';

const textError = (expr: string) => `[PithyJS] ❌ Error evaluating '${expr}'`;

const rows: [
  name: string,
  template: string,
  scope: Record<string, unknown>,
  level: Level,
  message: string,
  text: string,
  ssr?: boolean,
][] = [
  [
    'M1: a text interpolation that throws',
    '<p>{{ boom() }}</p>',
    { boom },
    'error',
    textError('boom()'),
    '',
    true,
  ],
  [
    'M1: a text interpolation reading a property of undefined',
    '<p>{{ user.name }}</p>',
    { user: undefined },
    'error',
    textError('user.name'),
    '',
    true,
  ],
  [
    'M1: template-root text that throws',
    '{{ boom() }}',
    { boom },
    'error',
    textError('boom()'),
    '',
    true,
  ],
  [
    'M1: template-root text beside static text',
    'Hi {{ boom() }}',
    { boom },
    'error',
    textError('boom()'),
    'Hi ',
    true,
  ],
  [
    'M3: a [classes] expression that throws',
    '<p [classes]="boom()"></p>',
    { boom },
    'warn',
    '[PithyJS] ⚠️ Failed to evaluate [classes]:',
    '',
  ],
  [
    'M4: a component prop expression that throws',
    '<div><Card title="boom()" /></div>',
    { boom },
    'warn',
    '[PithyJS] ⚠️ Failed to evaluate prop "title" = "boom()"',
    'undefined',
  ],
  [
    'M5: a component that returns an invalid render result',
    '<div><Bad /></div>',
    {},
    'warn',
    '[PithyJS] ❌ Invalid render result from <Bad>. Expected { el, destroy }',
    '',
  ],
  [
    'M6: a prop the component does not destructure',
    `<div><Tag label="'t'" extra="1" /></div>`,
    {},
    'warn',
    '[PithyJS] 🔍 Component <Tag> received unexpected props: extra\nExpected props: label\nPassed props: label, extra',
    't',
  ],
  [
    'M7: [prop] on a component tag where prop is declared',
    `<div><Tag [label]="'x'" /></div>`,
    {},
    'warn',
    '[PithyJS] <Tag> [label] sets an attribute on the rendered root, not the `label` prop. Write label="…" without brackets to set the prop; for a live value pass a signal or () => … if the prop accepts one.',
    'undefined',
  ],
  [
    'M11: a @switch expression that throws',
    '<div @switch="boom()"><p @case="1">a</p><p @default>d</p></div>',
    { boom },
    'error',
    '[PithyJS] ❌ Error evaluating @switch="boom()"',
    'd',
    true,
  ],
  [
    'M11: a @case expression that throws',
    '<div @switch="1"><p @case="boom()">a</p><p @default>d</p></div>',
    { boom },
    'error',
    '[PithyJS] ❌ Error evaluating @case="boom()"',
    'd',
    true,
  ],
  [
    'M12: a duplicate @for key',
    '<ul><li @for="x of xs" track="x.k">i</li></ul>',
    { xs: [{ k: 'a' }, { k: 'a' }] },
    'warn',
    '[PithyJS] ⚠️ Duplicate @for key "a" on <li>',
    'i',
    true,
  ],
];

const g = globalThis as { __PITHY_SSR__?: boolean };

describe('dev diagnostics are logged on both paths (B1)', () => {
  const logged: Record<Level, unknown[]> = { error: [], warn: [] };
  beforeEach(() => {
    __resetBoundPropWarnings();
    for (const level of ['error', 'warn'] as const) {
      logged[level] = [];
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged[level].push(args[0]);
      });
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete g.__PITHY_SSR__;
  });

  const expectOnly = (level: Level, message: string) => {
    const other: Level = level === 'error' ? 'warn' : 'error';
    expect(logged[level]).toEqual([message]);
    expect(logged[other]).toEqual([]);
  };

  for (const render of PATHS) {
    it.each(rows)(
      `${render}: %s`,
      (_name, template, scope, level, message, text) => {
        const host = mount(parity[render](template, scope));
        expectOnly(level, message);
        expect(host.textContent).toBe(text);
        unmount(host);
      }
    );

    it.each(rows.filter(r => r[6]))(
      `${render} under SSR: %s`,
      (_name, template, scope, level, message, text) => {
        g.__PITHY_SSR__ = true;
        const host = mount(parity[render](template, scope));
        expectOnly(level, message);
        expect(host.textContent).toBe(text);
        unmount(host);
      }
    );
  }
});

// M11: `compileExpression` never throws, so a @switch that fails to compile
// reports through its shared warning; a build also warns at transform time.
describe('a @switch that fails to compile', () => {
  for (const render of PATHS) {
    it(`${render}: warns and renders @default`, () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const host = mount(
        parity[render](
          '<div @switch="1 +"><p @case="1">a</p><p @default>d</p></div>',
          {}
        )
      );
      expect(warn.mock.calls.map(c => c[0])).toContain(
        '[PithyJS] ❌ Failed to compile expression "1 +":'
      );
      expect(host.textContent).toBe('d');
      unmount(host);
      vi.restoreAllMocks();
    });
  }
});

describe('a build with DEV off', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  it.each(rows.filter(r => /^M(6|7|11|12):/.test(r[0])))(
    'renderAot: %s logs nothing and renders the same',
    (_name, template, scope, _level, _message, text) => {
      vi.stubEnv('DEV', false);
      __resetBoundPropWarnings();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const host = mount(parity.renderAot(template, scope));
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(host.textContent).toBe(text);
      unmount(host);
    }
  );
});

// M8–M10: dev warns at render, a build at transform time, with one text.
describe('build-time diagnostics carry the dev text', () => {
  const cases: [string, string, Scope, string][] = [
    [
      'M8: [slot] on a component tag',
      '<div><Box [slot]="name()" /></div>',
      { name: () => 'a' },
      '<Box> [slot] cannot choose a slot: the key is read as a literal, so this lands in the default slot. Write slot="name".',
    ],
    [
      'M9: several nodes for one named slot',
      '<div><Box><p slot="a">1</p><p slot="a">2</p></Box></div>',
      {},
      '<Box> has several nodes for slot "a"; all of them render there. This is allowed but may be a mistake.',
    ],
    [
      'M10: @bind on an SVG element',
      '<svg><circle @bind="r" /></svg>',
      { r: signal('') },
      '<circle> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ],
    // `a` and `feFuncA` are SVG from the parent, not from the tag table.
    [
      'M10: @bind on an SVG <a>',
      '<svg><a @bind="r"></a></svg>',
      { r: signal('') },
      '<a> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ],
    [
      'M10: @bind on an SVG <feFuncA>',
      '<svg><filter><feComponentTransfer><feFuncA @bind="r" /></feComponentTransfer></filter></svg>',
      { r: signal('') },
      '<feFuncA> ignores @bind: it is not an HTML element, so it has no value to bind.',
    ],
  ];
  it.each(cases)('%s', (_name, template, scope, text) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const first = () => warn.mock.calls.map(c => c[0]);
    mount(parity.renderJit(template, scope));
    expect(first()).toEqual([`[PithyJS] ${text}`]);
    warn.mockClear();
    mount(parity.renderAot(template, scope));
    expect(first()).toEqual([`[pithy:aot] ${text}`]);
    vi.restoreAllMocks();
  });
});

it.each(PATHS)(
  '%s: an @if chain into one slot is not a shared slot',
  render => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mount(
      parity[render](
        '<div><Box><p @if="on()" slot="a">1</p><p @else slot="a">2</p></Box></div>',
        { on: signal(true) }
      )
    );
    expect(warn).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  }
);

// BUG-162: a throw blanked the text but kept the last value, so the same
// value coming back was skipped.
describe('text that throws, then returns its earlier value', () => {
  for (const render of PATHS) {
    it.each(['<p>{{ read() }}</p>', '{{ read() }}'])(
      `${render}: %s shows it again`,
      template => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const bad = signal(false);
        const read = () => {
          if (bad()) throw new Error('boom');
          return 'valid';
        };
        const host = mount(parity[render](template, { read, bad }));
        expect(host.textContent).toBe('valid');
        bad.set(true);
        expect(host.textContent).toBe('');
        bad.set(false);
        expect(host.textContent).toBe('valid');
        unmount(host);
        vi.restoreAllMocks();
      }
    );
  }
});

describe('the error a boundary receives for an invalid render result', () => {
  for (const render of PATHS) {
    it(`${render}: names the tag as written`, () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const host = mount(
        parity[render](
          '<section @error="err"><Bad /><p @fallback>{{ err()?.message }}</p></section>',
          { err: signal<Error | null>(null) }
        )
      );
      expect(host.textContent).toBe(
        'Invalid render result from <Bad>; expected { el, destroy }'
      );
      unmount(host);
      vi.restoreAllMocks();
    });
  }
});

// BUG-161: dev's detached-branch pass rendered the component again and logged
// its failure a second time.
describe('a failing component logs once', () => {
  const invalid = /^\[PithyJS\] ❌ Invalid render result from <Bad>/;
  const crashed = /Component <boom> crashed|Component <Boom> crashed:/;
  const fallback = '<p @fallback>F</p>';
  const shapes: [string, string, Level | null, RegExp | null, string?][] = [
    ['@if on the component', '<div><Bad @if="on()" /></div>', 'warn', invalid],
    [
      '@if on its parent',
      '<div><p @if="on()"><Bad /></p></div>',
      'warn',
      invalid,
    ],
    ['<Show>', '<div><Show when="on()"><Bad /></Show></div>', 'warn', invalid],
    [
      'a crash under @if',
      '<div><p @if="on()"><Boom /></p></div>',
      'error',
      crashed,
    ],
    [
      'a crash in <Show>',
      '<div><Show when="on()"><Boom /></Show></div>',
      'error',
      crashed,
    ],
    [
      'a crash under @if in slot content',
      '<div><Box><p @if="on()"><Boom /></p></Box></div>',
      'error',
      crashed,
    ],
    ['plain', '<div><Bad /></div>', 'warn', invalid],
    ['a plain crash', '<div><Boom /></div>', 'error', crashed],
    ['slot content', '<div><Box><Bad /></Box></div>', 'warn', invalid],
    [
      'a crash in slot content',
      '<div><Box><Boom /></Box></div>',
      'error',
      crashed,
    ],
    [
      'under @if, shown later',
      'LATER<div><p @if="on()"><Bad /></p></div>',
      'warn',
      invalid,
    ],
    [
      'a crash under @if, shown later',
      'LATER<div><p @if="on()"><Boom /></p></div>',
      'error',
      crashed,
    ],
    [
      '@error, under @if',
      `<section @error="err"><p @if="on()"><Bad /></p>${fallback}</section>`,
      'warn',
      invalid,
      'F',
    ],
    [
      'a crash in @error, under @if',
      `<section @error="err"><p @if="on()"><Boom /></p>${fallback}</section>`,
      null,
      null,
      'F',
    ],
    [
      '<ErrorBoundary>, under @if',
      '<ErrorBoundary><p @if="on()"><Bad /></p></ErrorBoundary>',
      'warn',
      invalid,
      'Something went wrong.',
    ],
    [
      'a crash in <ErrorBoundary>, under @if',
      '<ErrorBoundary><p @if="on()"><Boom /></p></ErrorBoundary>',
      null,
      null,
      'Something went wrong.',
    ],
    [
      '@fallback',
      '<section @error="err"><Boom /><p @fallback><Bad /></p></section>',
      'warn',
      invalid,
    ],
  ];
  for (const render of PATHS) {
    it.each(shapes)(`${render}: %s`, (_name, shape, level, message, text) => {
      const logged: Record<Level, unknown[]> = { error: [], warn: [] };
      for (const l of ['error', 'warn'] as const)
        vi.spyOn(console, l).mockImplementation((...args: unknown[]) => {
          logged[l].push(args[0]);
        });
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const later = shape.startsWith('LATER');
      const on = signal(!later);
      const scope = { on, err: signal<Error | null>(null) };
      const host = mount(parity[render](shape.replace('LATER', ''), scope));
      if (later) on.set(true);
      for (const l of ['error', 'warn'] as const)
        expect(logged[l]).toHaveLength(l === level ? 1 : 0);
      if (level) expect(String(logged[level][0])).toMatch(message as RegExp);
      if (text) expect(host.textContent?.trim()).toBe(text);
      unmount(host);
      vi.restoreAllMocks();
    });
  }
});

// A build never retries, so neither does dev (BUG-161).
for (const render of PATHS) {
  it(`${render}: a component that fails in a branch is rendered once`, () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let calls = 0;
    const Flaky = () => (calls++ ? html('<i>ok</i>', {}) : {}) as Rendered;
    const host = mount(
      createParity({ Flaky })[render](
        '<div><p @if="on()"><Flaky /></p></div>',
        { on: signal(true) }
      )
    );
    expect(calls).toBe(1);
    expect(host.textContent).toBe('');
    expect(warn.mock.calls.map(c => c[0])).toEqual([
      '[PithyJS] ❌ Invalid render result from <Flaky>. Expected { el, destroy }',
    ]);
    unmount(host);
    vi.restoreAllMocks();
  });

  it(`${render}: track on an @for component tag is not a prop (BUG-110)`, () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const seen: unknown[] = [];
    const Trk = (props: Record<string, unknown>) => {
      seen.push(Object.keys(props).sort().join());
      return html('<b>{{ label }}</b>', { label: props.label });
    };
    const host = mount(
      createParity({ Trk })[render](
        '<div><Trk @for="x of xs" track="x" label="x()" /></div>',
        { xs: ['a', 'b'] }
      )
    );
    expect(host.textContent).toBe('ab');
    expect(seen).toEqual(['label', 'label']);
    expect(warn).not.toHaveBeenCalled();
    unmount(host);
    vi.restoreAllMocks();
  });
}

// Review of #520: a branch failure is logged where it happened, and a failed
// component's prop warnings are not logged again by a retry.
describe('diagnostics in a branch keep their order and count', () => {
  const BadX = ({ label }: { label?: unknown }) =>
    ({ label }) as unknown as Rendered;
  const local = createParity({ Bad, BadX, Card, Show, Tag });
  const invalid = (tag: string) =>
    `[PithyJS] ❌ Invalid render result from <${tag}>. Expected { el, destroy }`;
  const unexpected =
    /^\[PithyJS\] 🔍 Component <(Tag|BadX)> received unexpected props: extra\n/;
  const shapes: [string, string, (string | RegExp)[]][] = [
    [
      'a failure before a later warning',
      '<div><p @if="on()"><Bad /><Tag label="\'t\'" extra="1" /></p></div>',
      [invalid('Bad'), unexpected],
    ],
    [
      'the same in <Show>',
      '<div><Show when="on()"><Bad /><Tag label="\'t\'" extra="1" /></Show></div>',
      [invalid('Bad'), unexpected],
    ],
    [
      'a failed component with an unexpected prop',
      '<div><BadX @if="on()" label="1" extra="1" /></div>',
      [unexpected, invalid('BadX')],
    ],
    [
      'a failed component with a prop that throws',
      '<div><p @if="on()"><Bad title="boom()" /></p></div>',
      [
        '[PithyJS] ⚠️ Failed to evaluate prop "title" = "boom()"',
        invalid('Bad'),
      ],
    ],
  ];
  for (const render of PATHS) {
    it.each(shapes)(`${render}: %s`, (_name, shape, expected) => {
      const logged: string[] = [];
      for (const l of ['error', 'warn'] as const)
        vi.spyOn(console, l).mockImplementation((...args: unknown[]) => {
          logged.push(String(args[0]));
        });
      const host = mount(local[render](shape, { on: signal(true), boom }));
      expect(logged).toHaveLength(expected.length);
      expected.forEach((m, i) =>
        typeof m === 'string'
          ? expect(logged[i]).toBe(m)
          : expect(logged[i]).toMatch(m)
      );
      unmount(host);
      vi.restoreAllMocks();
    });
  }
});
