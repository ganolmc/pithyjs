import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { batch, signal, type Signal } from '@pithyjs/signals';
import {
  boundaryForElement,
  runWithBoundary,
} from '../../core/src/compile/binds/bindErrorBoundary';
import { collectUnhandledSSRRenderCrashes } from '../../core/src/compile/ssrCrashes';
import { html, lazy, renderChildren } from '@pithyjs/core';
import { Show } from '../src/structural/Show';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { createParity, mount } from './helpers/aotParity';

const Boom = () => {
  throw new Error('boom');
};
const Bad = () => {
  throw new Error('bad');
};
const BadA = () => {
  throw new Error('badA');
};
const BadB = () => {
  throw new Error('badB');
};

let sideCalls = 0;
function Modal() {
  const content = renderChildren();
  document.body.appendChild(content.el);
  return html('<i>modal</i>', {});
}
function Msg(props: { m?: unknown }) {
  return html('<em>{{ m }}</em>', { m: props.m });
}
function Side() {
  sideCalls++;
  return html('<i>side</i>', {});
}
function Card() {
  return html('<article><slot></slot></article>', {});
}
let flakyCalls = 0;
function Flaky() {
  if (++flakyCalls === 1) throw new Error('first attempt');
  return html('<em>flaky</em>', {});
}
const shielded = signal<Error | null>(null);
function Shield() {
  return html('<div @error="shielded"><slot></slot><p @fallback>G</p></div>', {
    shielded,
  });
}
function Forward() {
  return renderChildren();
}
function Starter() {
  const root = html('<aside><p @if="on()"><Boom></Boom></p></aside>', {
    on: () => true,
    Boom,
    __importedIdentifiers: new Set(['Boom']),
  });
  document.body.append(root.el as Node);
  return html('<i>starter</i>', {});
}
function Guard() {
  return html('<div @error="guarded"><slot></slot><p @fallback>G</p></div>', {
    guarded: signal<Error | null>(null),
  });
}
const opened = signal(false);
function Later() {
  return html(
    '<div @error="laterErr"><div @if="opened()"><slot></slot></div><p @fallback>L</p></div>',
    { laterErr: signal<Error | null>(null), opened }
  );
}
function Sentry() {
  return html(
    '<div @error="sentry"><i>ok</i><p @fallback><Boom></Boom></p></div>',
    {
      sentry: signal<Error | null>(null),
      Boom,
      __importedIdentifiers: new Set(['Boom']),
    }
  );
}
function XComp() {
  return html(
    '<div @error="xo"><div @fallback><Sentry></Sentry></div><Card><p @if="yes()"><Bad></Bad></p></Card></div>',
    {
      xo: signal<Error | null>(null),
      yes: () => true,
      Sentry,
      Card,
      Bad,
      __importedIdentifiers: new Set(['Sentry', 'Card', 'Bad']),
    }
  );
}
const deferGo = signal(false);
function DeferW() {
  return html(
    '<section><div @defer="when" @when="go()" @load="chunk"></div></section>',
    {
      go: deferGo,
      chunk: lazy(() => Promise.reject(new Error('load failed'))),
    }
  );
}
const chunkOf = (name: string) =>
  lazy(() => Promise.resolve({ default: () => html(`<b>${name}</b>`, {}) }));
function ShadowCard() {
  return html('<article><slot></slot></article>', {
    chunk: chunkOf('receiver'),
    go: signal(false),
  });
}
let countedCalls = 0;
const CountedBoom = () => {
  countedCalls++;
  throw new Error('boom');
};
function Layout() {
  return html('<main><slot></slot></main>', {});
}
function Widget() {
  return html('<p @if="on()"><Boom></Boom></p>', {
    on: () => true,
    Boom,
    __importedIdentifiers: new Set(['Boom']),
  });
}
function SlotPortal() {
  const view = html('<main><slot></slot></main>', {});
  const main = (view.el as DocumentFragment).querySelector('main')!;
  document.body.append(...Array.from(main.childNodes));
  return html('<i>portal</i>', {});
}
function PortalBranch() {
  return html(
    '<div><section @if="on()"><Modal><Boom></Boom></Modal></section></div>',
    {
      on: () => true,
      Modal,
      Boom,
      __importedIdentifiers: new Set(['Modal', 'Boom']),
    }
  );
}
function Shf() {
  return html(
    '<div @error="shf"><i>sok</i><div @fallback><slot></slot></div></div>',
    { shf: signal<Error | null>(null) }
  );
}
function CardInside() {
  return html('<section><Card><Boom></Boom></Card></section>', {
    Card,
    Boom,
    __importedIdentifiers: new Set(['Card', 'Boom']),
  });
}
function SideInside() {
  return html('<section><Card><Side></Side></Card></section>', {
    Card,
    Side,
    __importedIdentifiers: new Set(['Card', 'Side']),
  });
}
function InnerOwned() {
  return html(
    '<div @error="inner"><i>iok</i><p @fallback><Boom></Boom></p></div>',
    {
      inner: signal<Error | null>(null),
      Boom,
      __importedIdentifiers: new Set(['Boom']),
    }
  );
}
function InnerInside() {
  return html('<section><InnerOwned></InnerOwned></section>', {
    InnerOwned,
    __importedIdentifiers: new Set(['InnerOwned']),
  });
}
function ShfInside() {
  return html('<section><Shf><Boom></Boom></Shf></section>', {
    Shf,
    Boom,
    __importedIdentifiers: new Set(['Shf', 'Boom']),
  });
}
function Shf2() {
  return html(
    '<div @error="shf2"><i>s2ok</i><div @fallback><ShfInside></ShfInside></div></div>',
    {
      shf2: signal<Error | null>(null),
      ShfInside,
      __importedIdentifiers: new Set(['ShfInside']),
    }
  );
}
function EbInside() {
  return html(
    '<section><ErrorBoundary><i>ebok</i><div slot="fallback"><Boom></Boom></div></ErrorBoundary></section>',
    {
      ErrorBoundary,
      Boom,
      __importedIdentifiers: new Set(['ErrorBoundary', 'Boom']),
    }
  );
}
function BoomInside() {
  return html('<section><Boom></Boom></section>', {
    Boom,
    __importedIdentifiers: new Set(['Boom']),
  });
}
function Styled() {
  return html('<section style="display: flex"><slot></slot></section>', {});
}
function IfRoot() {
  return html('<p @if="on()">ifroot</p>', { on: () => true });
}
function TextOnly() {
  return html('just text', {});
}
function TwoRoots() {
  return html('<i>FB1</i><i>FB2</i>', {});
}
function ImportantRoot() {
  return html(
    '<section style="display: flex !important"><slot></slot></section>',
    {}
  );
}
const noneTone = signal('color: red');
function NoneRoot() {
  return html(
    '<section style="display: none" [style]="tone()"><slot></slot></section>',
    { tone: noneTone }
  );
}
const rootLayout = signal('display: grid');
function LayoutRoot() {
  return html('<p style="display: flex" [style]="layout()">FB</p>', {
    layout: rootLayout,
  });
}
const portalErr = signal<Error | null>(null);
function PortalSetsError() {
  const content = renderChildren();
  let target = document.getElementById('portal-target');
  if (!target) {
    target = document.createElement('aside');
    target.id = 'portal-target';
    document.body.append(target);
  }
  target.append(content.el as Node);
  portalErr.set(new Error('prior'));
  return html('<i>portal</i>', {});
}
function BoundaryCard() {
  return html(
    '<article @error="child"><b>FB</b><p @fallback>Child</p></article>',
    { child: signal<Error | null>(null) }
  );
}
function OwnFb() {
  return html(
    '<article @error="receiver"><i>Receiver healthy</i><div @fallback><slot></slot></div></article>',
    { receiver: signal<Error | null>(null) }
  );
}
const middleErr = signal<Error | null>(null);
function MiddleReceiver() {
  return html(
    '<div @error="middle"><slot></slot><p @fallback>middle</p></div>',
    { middle: middleErr }
  );
}
const nearErr = signal<Error | null>(null);
function NearReceiver() {
  return html('<div @error="near"><slot></slot><p @fallback>near</p></div>', {
    near: nearErr,
  });
}
const receiverAErr = signal<Error | null>(null);
function ReceiverA() {
  return html('<div @error="a"><slot></slot><p @fallback>A</p></div>', {
    a: receiverAErr,
  });
}
function FrameFallback() {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  const doc = frame.contentDocument as Document;
  const fragment = doc.createDocumentFragment();
  const p = doc.createElement('p');
  p.textContent = 'FB';
  fragment.append(p);
  return { el: fragment, destroy: () => frame.remove() };
}
function Row(props: { v?: unknown }) {
  return html('<b>{{ v }}</b>', { v: props.v });
}

const parity = createParity({
  Boom,
  Bad,
  BadA,
  BadB,
  Card,
  Flaky,
  Forward,
  Guard,
  Later,
  Layout,
  Modal,
  Msg,
  PortalBranch,
  IfRoot,
  TwoRoots,
  TextOnly,
  NoneRoot,
  LayoutRoot,
  PortalSetsError,
  OwnFb,
  BoundaryCard,
  MiddleReceiver,
  NearReceiver,
  ReceiverA,
  ImportantRoot,
  FrameFallback,
  Shf,
  CardInside,
  SideInside,
  InnerOwned,
  InnerInside,
  ShfInside,
  Shf2,
  EbInside,
  BoomInside,
  Styled,
  Shield,
  Show,
  Side,
  SlotPortal,
  Starter,
  Widget,
  ErrorBoundary,
  Row,
  Sentry,
  XComp,
  DeferW,
  ShadowCard,
  CountedBoom,
});
const paths = [
  ['dev', parity.renderDev],
  ['build', parity.renderAot],
] as const;

const strip = (node: Element) =>
  node.innerHTML.replace(/ data-[\w-]+="[^"]*"|<!--[^>]*-->/g, '');

type Scope = Record<string, Signal<unknown>>;
const sig = <T>(v: T) => signal<unknown>(v) as Signal<unknown>;

const IF =
  '<div @error="err"><p @if="on()"><Boom></Boom></p><p @fallback>FB</p></div>';
const FOR =
  '<div @error="err"><p @for="x of on()"><Boom></Boom></p><p @fallback>FB</p></div>';
const SWITCH =
  '<div @error="err"><div @switch="on()"><p @case="\'a\'"><Boom></Boom></p><p @default>d</p></div><p @fallback>FB</p></div>';

const cases: { name: string; template: string; off: unknown; on: unknown }[] = [
  { name: '@if', template: IF, off: false, on: true },
  { name: '@for', template: FOR, off: [], on: [1] },
  { name: '@switch', template: SWITCH, off: 'z', on: 'a' },
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('@error catches a crash in a branch or loop item built detached', () => {
  for (const [path, render] of paths) {
    for (const c of cases) {
      for (const when of ['at first render', 'when shown later'] as const) {
        it(`${path}: ${c.name} ${when}`, () => {
          const scope: Scope = {
            err: sig(null),
            on: sig(when === 'at first render' ? c.on : c.off),
          };
          const host = mount(render(c.template, scope));
          if (when === 'when shown later') scope.on.set(c.on);

          expect((scope.err() as Error | null)?.message).toBe('boom');
          expect(host.querySelector('boom')).toBeNull();
          expect(strip(host)).toBe('<div><p>FB</p></div>');
        });
      }
    }

    it(`${path}: a boundary inside a branch catches, and its parent does not`, () => {
      const scope: Scope = {
        outer: sig(null),
        inner: sig(null),
        on: sig(false),
      };
      const host = mount(
        render(
          '<div @error="outer"><section @if="on()"><div @error="inner"><Boom></Boom><p @fallback>IN</p></div></section><p @fallback>OUT</p></div>',
          scope
        )
      );
      scope.on.set(true);

      expect(scope.inner()).not.toBeNull();
      expect(scope.outer()).toBeNull();
      expect(host.querySelector('boom')).toBeNull();
    });

    for (const [name, template, on] of [
      [
        '@if',
        '<ErrorBoundary><p @if="on()"><Boom></Boom></p><span slot="fallback">FB</span></ErrorBoundary>',
        true,
      ],
      [
        '@for',
        '<ErrorBoundary><p @for="x of on()"><Boom></Boom></p><span slot="fallback">FB</span></ErrorBoundary>',
        [1],
      ],
    ] as const) {
      it(`${path}: <ErrorBoundary> catches a crash in an ${name} shown later`, () => {
        const scope: Scope = { on: sig(name === '@if' ? false : []) };
        const host = mount(render(template, scope));
        scope.on.set(on);

        expect(host.querySelector('boom')).toBeNull();
        expect(host.textContent).toBe('FB');
      });
    }
  }
});

describe('@error in a static render', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    for (const c of cases) {
      it(`${path}: catches a crash in ${c.name}, recording nothing`, () => {
        (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null), on: sig(c.on) };
        const host = mount(render(c.template, scope));

        expect((scope.err() as Error | null)?.message).toBe('boom');
        expect(host.querySelector('boom')).toBeNull();
        expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
      });
    }
  }
});

describe('a static render of a fallback that shows the error', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    it(`${path}: holds the message of a crash in an @if`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><p @fallback>caught: {{ err()?.message }}</p></div>',
          scope
        )
      );

      expect(host.textContent).toBe('caught: boom');
    });
  }
});

describe('a branch shown from inside another boundary’s async context', () => {
  for (const [path, render] of paths) {
    it(`${path}: is not caught by that boundary`, () => {
      const outer: Scope = { err: sig(null) };
      const guarded = mount(
        render('<div @error="err"><i>ok</i><p @fallback>FB</p></div>', outer)
      );
      const boundary = boundaryForElement(guarded.querySelector('div'));
      expect(boundary).not.toBeNull();

      const scope: Scope = { on: sig(false) };
      const host = mount(
        render('<div><p @if="on()"><Boom></Boom></p></div>', scope)
      );
      runWithBoundary(boundary, () => scope.on.set(true));

      expect(outer.err()).toBeNull();
      expect(host.querySelector('boom')).not.toBeNull();
    });
  }
});

describe('a @fallback that also carries a structural directive', () => {
  for (const [path, render] of paths) {
    for (const [name, template] of [
      [
        '@if',
        '<div @error="err"><i>ok</i><p @fallback @if="on()">FB</p></div>',
      ],
      [
        '@for',
        '<div @error="err"><i>ok</i><p @fallback @for="x of on()">FB</p></div>',
      ],
    ] as const) {
      it(`${path}: is hidden until an error, then replaces the content (${name})`, () => {
        const scope: Scope = {
          err: sig(null),
          on: sig(name === '@if' ? true : [1]),
        };
        const host = mount(render(template, scope));
        expect(strip(host)).toBe(
          '<div><i>ok</i><p style="display: none;">FB</p></div>'
        );

        scope.err.set(new Error('x'));
        expect(strip(host)).toBe('<div><p>FB</p></div>');
      });
    }

    it(`${path}: shows when a crash in the same render activates the boundary`, () => {
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><p @fallback @if="on()">FB</p></div>',
          scope
        )
      );

      expect(strip(host)).toBe('<div><p>FB</p></div>');
    });
  }
});

describe('a boundary activated while its template is still being bound', () => {
  for (const [path, render] of paths) {
    it(`${path}: binds the structural siblings of the crashing branch`, () => {
      const scope: Scope = {
        err: sig(null),
        on: sig(true),
        b: sig(false),
        xs: sig([1, 2]),
      };
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><ul><li @for="x of xs()">{{ x() }}</li></ul><p @if="b()">B</p><p @fallback>FB</p></div>',
          scope
        )
      );
      expect(strip(host)).toBe('<div><p>FB</p></div>');

      scope.err.set(null);
      scope.on.set(false);
      expect(strip(host)).toBe(
        '<div><ul><li>1</li><li>2</li></ul><p style="display: none;">FB</p></div>'
      );
      scope.b.set(true);
      scope.xs.set([1, 2, 3]);
      expect(host.querySelectorAll('li')).toHaveLength(3);
      expect(host.textContent).toContain('B');
    });
  }
});

describe('the siblings of a branch that crashed at first render', () => {
  for (const [path, render] of paths) {
    it(`${path}: are bound, and work once the boundary recovers`, () => {
      const scope: Scope = { err: sig(null), on: sig(true), n: sig(1) };
      let clicks = 0;
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><span>{{ n() }}</span><Row v="9"></Row><button @click="click()">+</button><p @fallback>FB</p></div>',
          { ...scope, click: () => clicks++ }
        )
      );
      expect(strip(host)).toBe('<div><p>FB</p></div>');

      scope.err.set(null);
      scope.on.set(false);
      scope.n.set(5);
      host.querySelector('button')!.click();

      expect(host.querySelector('span')?.textContent).toBe('5');
      expect(host.querySelector('b')?.textContent).toBe('9');
      expect(clicks).toBe(1);
    });
  }
});

describe('a crash inside a @fallback that @if builds, in a static render', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    it(`${path}: is recorded, not taken by the boundary it belongs to`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      const scope: Scope = { err: sig(null), on: sig(true) };
      mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><div @fallback @if="on()"><Boom></Boom></div></div>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
    });
  }
});

describe('a crash in a branch built inside a fallback that already shows', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const TEMPLATE =
    '<div @error="err"><Boom></Boom><div @fallback>FB<p @if="d()"><Bad></Bad></p></div></div>';

  for (const [path, render] of paths) {
    it(`${path}: is logged, not swallowed by the boundary`, () => {
      const scope: Scope = { err: sig(null), d: sig(false) };
      mount(render(TEMPLATE, scope));
      const error = vi.mocked(console.error);
      error.mockClear();
      scope.d.set(true);

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(error.mock.calls.some(call => call[1]?.message === 'bad')).toBe(
        true
      );
    });

    it(`${path}: is recorded in a static render`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      const scope: Scope = { err: sig(null), d: sig(true) };
      mount(render(TEMPLATE, scope));

      const crashes = collectUnhandledSSRRenderCrashes();
      expect(crashes.map(crash => crash.error.message)).toEqual(['bad']);
    });
  }
});

describe('an attributed crash in a branch', () => {
  for (const [path, render] of paths) {
    it(`${path}: is still logged when its boundary already hid it`, () => {
      const scope: Scope = { err: sig(null), on: sig(true) };
      const error = vi.mocked(console.error);
      error.mockClear();
      mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom><Bad></Bad></p><p @fallback>FB</p></div>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(error.mock.calls.some(call => call[1]?.message === 'bad')).toBe(
        true
      );
    });
  }
});

describe('a crash in slot content of a component inside a branch', () => {
  for (const [path, render] of paths) {
    it(`${path}: reaches the boundary the branch lands under`, () => {
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><div @if="on()"><Card><Boom></Boom></Card></div><p @fallback>FB</p></div>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(strip(host)).toBe('<div><p>FB</p></div>');
    });
  }
});

describe('a crash in a branch inside a boundary’s own fallback', () => {
  for (const [path, render] of paths) {
    it(`${path}: escalates to the parent boundary`, () => {
      const scope: Scope = {
        outer: sig(null),
        inner: sig(null),
        d: sig(false),
      };
      mount(
        render(
          '<div @error="outer"><div @error="inner"><Boom></Boom><div @fallback><p @if="d()"><Bad></Bad></p></div></div><p @fallback>OUT</p></div>',
          scope
        )
      );
      scope.d.set(true);

      expect((scope.inner() as Error | null)?.message).toBe('boom');
      expect((scope.outer() as Error | null)?.message).toBe('bad');
    });
  }
});

describe('a component that fails only on its first attempt in a branch', () => {
  for (const [path, render] of paths) {
    it(`${path}: is attempted once, and its boundary takes the crash`, () => {
      flakyCalls = 0;
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Flaky></Flaky></p><p @fallback>FB</p></div>',
          scope
        )
      );

      expect(flakyCalls).toBe(1);
      expect((scope.err() as Error | null)?.message).toBe('first attempt');
      expect(strip(host)).toBe('<div><p>FB</p></div>');
    });
  }
});

describe('a branch in a component that a nearer boundary wraps', () => {
  for (const [path, render] of paths) {
    it(`${path}: reaches the nearer boundary, not the branch's outer one`, () => {
      const scope: Scope = { one: sig(null), two: sig(null), show: sig(true) };
      const host = mount(
        render(
          '<div @error="one"><div @if="show()"><div @error="two"><Widget></Widget><p @fallback>IN</p></div></div><p @fallback>OUT</p></div>',
          scope
        )
      );

      expect((scope.two() as Error | null)?.message).toBe('boom');
      expect(scope.one()).toBeNull();
      expect(strip(host)).toContain('<p>IN</p>');
      expect(strip(host)).toContain('<p style="display: none;">OUT</p>');
    });
  }
});

describe('an attributed crash is routed as a crash at its final position', () => {
  for (const [path, render] of paths) {
    it(`${path}: a branch in projected content reaches the slot's own boundary`, () => {
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><Guard><p @if="on()"><Boom></Boom></p></Guard><p @fallback>FB</p></div>',
          scope
        )
      );

      expect(scope.err()).toBeNull();
      expect(strip(host)).toContain('<p>G</p>');
    });

    for (const [where, fallback] of [
      ['in a branch', '<div @fallback><p @if="d()"><Bad></Bad></p></div>'],
      ['placed directly', '<div @fallback><Bad></Bad></div>'],
    ] as const) {
      it(`${path}: a crash ${where} in an inactive boundary's fallback goes to the outer boundary`, () => {
        const scope: Scope = {
          outer: sig(null),
          inner: sig(null),
          d: sig(true),
        };
        mount(
          render(
            `<div @error="outer"><div @error="inner"><i>ok</i>${fallback}</div><p @fallback>OUT</p></div>`,
            scope
          )
        );

        expect(scope.inner()).toBeNull();
        expect((scope.outer() as Error | null)?.message).toBe('bad');
      });
    }
  }
});

describe('a static render of a fallback, with the crash in a child component', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    it(`${path}: holds the message of a crash in the child's own @if`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      const scope: Scope = { err: sig(null) };
      const host = mount(
        render(
          '<div @error="err"><Widget></Widget><p @fallback>msg: {{ err()?.message }}</p></div>',
          scope
        )
      );

      expect(host.textContent).toBe('msg: boom');
      expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
    });
  }
});

describe('the DEV log of a crash a boundary takes', () => {
  it('dev: is the same in a branch as for a crash placed there directly', () => {
    const logged = (template: string) => {
      const log = vi.mocked(console.log);
      log.mockClear();
      const scope: Scope = { err: sig(null), on: sig(true) };
      mount(parity.renderDev(template, scope));
      return log.mock.calls.some(call =>
        String(call[0]).startsWith('[ErrorBoundary] Captured sync render error')
      );
    };

    expect(
      logged('<div @error="err"><Boom></Boom><p @fallback>FB</p></div>')
    ).toBe(true);
    expect(
      logged(
        '<div @error="err"><p @if="on()"><Boom></Boom></p><p @fallback>FB</p></div>'
      )
    ).toBe(true);
  });
});

describe('within one render, a boundary takes at most one error', () => {
  for (const [path, render] of paths) {
    it(`${path}: a fallback crash that escalated does not push the parent's own crash further out`, () => {
      const scope: Scope = {
        g: sig(null),
        outer: sig(null),
        inner: sig(null),
        on: sig(true),
      };
      mount(
        render(
          '<div @error="g"><div @error="outer"><div @error="inner"><p @if="on()"><Boom></Boom></p><div @fallback><p @if="on()"><Bad></Bad></p></div></div><p @if="on()"><Boom></Boom></p><p @fallback>OUT</p></div><p @fallback>G</p></div>',
          scope
        )
      );

      expect((scope.inner() as Error | null)?.message).toBe('boom');
      expect((scope.outer() as Error | null)?.message).toBe('bad');
      expect(scope.g()).toBeNull();
    });

    it(`${path}: two crashes in a shown fallback both stop at the parent`, () => {
      const scope: Scope = {
        g: sig(null),
        outer: sig(null),
        inner: sig(null),
        on: sig(true),
      };
      mount(
        render(
          '<div @error="g"><div @error="outer"><div @error="inner"><Boom></Boom><div @fallback><p @if="on()"><Bad></Bad></p><p @if="on()"><Bad></Bad></p></div></div><p @fallback>OUT</p></div><p @fallback>G</p></div>',
          scope
        )
      );

      expect((scope.outer() as Error | null)?.message).toBe('bad');
      expect(scope.g()).toBeNull();
    });
  }
});

describe('a static render with a crash in a branch', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    it(`${path}: still runs the setup of a sibling component, as the browser does`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      sideCalls = 0;
      const scope: Scope = { err: sig(null), on: sig(true) };
      mount(
        render(
          '<div @error="err"><Side></Side><p @if="on()"><Boom></Boom></p><p @fallback>FB</p></div>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(sideCalls).toBe(1);
    });
  }
});

describe('a static render of a fallback whose text a component renders', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    it(`${path}: gives the component the error`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      const scope: Scope = { err: sig(null), on: sig(true) };
      const host = mount(
        render(
          '<div @error="err"><p @if="on()"><Boom></Boom></p><div @fallback><Msg m="err()?.message"></Msg></div></div>',
          scope
        )
      );

      expect(host.querySelector('em')?.textContent).toBe('boom');
    });
  }
});

describe('an attributed crash in slot content placed outside its boundary', () => {
  for (const [path, render] of paths) {
    it(`${path}: a portal's branch reaches the boundary its component renders under`, () => {
      const scope: Scope = { err: sig(null), on: sig(true) };
      mount(
        render(
          '<div @error="err"><Modal><p @if="on()"><Boom></Boom></p></Modal><p @fallback>FB</p></div>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
    });

    it(`${path}: slot content shown later reaches its boundary`, () => {
      const scope: Scope = { err: sig(null), show: sig(false), on: sig(true) };
      mount(
        render(
          '<div @error="err"><Show when="show"><p @if="on()"><Boom></Boom></p></Show><p @fallback>FB</p></div>',
          scope
        )
      );
      scope.show.set(true);

      expect((scope.err() as Error | null)?.message).toBe('boom');
    });
  }
});

describe('two branches one write shows, both crashing', () => {
  for (const [path, render] of paths) {
    it(`${path}: give their boundary one error and leave the parent alone`, () => {
      const scope: Scope = {
        outer: sig(null),
        inner: sig(null),
        on: sig(false),
      };
      mount(
        render(
          '<div @error="outer"><div @error="inner"><p @if="on()"><Boom></Boom></p><p @if="on()"><Bad></Bad></p><p @fallback>IN</p></div><p @fallback>OUT</p></div>',
          scope
        )
      );
      scope.on.set(true);

      expect(scope.inner()).not.toBeNull();
      expect(scope.outer()).toBeNull();
    });
  }
});

describe('a branch in slot content whose receiver wraps <slot> in @error', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  for (const [path, render] of paths) {
    for (const [name, branch, on] of [
      ['@for', '<p @for="x of on()"><Boom></Boom></p>', [1]],
      ['@if', '<p @if="on()"><Boom></Boom></p>', true],
    ] as const) {
      for (const ssr of [false, true]) {
        it(`${path}${ssr ? ' (static)' : ''}: ${name} reaches the receiver's boundary`, () => {
          if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { on: sig(on) };
          const host = mount(
            render(`<section><Guard>${branch}</Guard></section>`, scope)
          );

          expect(host.querySelector('boom')).toBeNull();
          expect(strip(host)).toContain('<p>G</p>');
          if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
        });
      }
    }
  }
});

describe('a receiver that shows its <slot> later, inside @error', () => {
  for (const [path, render] of paths) {
    it(`${path}: a @for in the slot content reaches the receiver's boundary`, () => {
      opened.set(false);
      const scope: Scope = { xs: sig([1]) };
      const host = mount(
        render(
          '<section><Later><p @for="x of xs()"><Boom></Boom></p></Later></section>',
          scope
        )
      );
      opened.set(true);

      expect(host.querySelector('boom')).toBeNull();
      expect(strip(host)).toContain('<p>L</p>');
    });
  }
});

describe('a branch inside an @error within slot content', () => {
  for (const [path, render] of paths) {
    it(`${path}: reaches that nearer boundary, not the one around the receiver`, () => {
      const scope: Scope = { one: sig(null), two: sig(null), on: sig(true) };
      mount(
        render(
          '<div @error="one"><Layout><section @error="two"><p @if="on()"><Boom></Boom></p><p @fallback>IN</p></section></Layout><p @fallback>OUT</p></div>',
          scope
        )
      );

      expect((scope.two() as Error | null)?.message).toBe('boom');
      expect(scope.one()).toBeNull();
    });
  }
});

describe('a content crash and a fallback crash of one boundary', () => {
  for (const [path, render] of paths) {
    for (const batched of [false, true]) {
      it(`${path}${batched ? ' (in batch)' : ''}: the fallback crash goes to the parent`, () => {
        const scope: Scope = { p: sig(null), b: sig(null), on: sig(true) };
        const run = () =>
          mount(
            render(
              '<div @error="p"><div @error="b"><p @if="on()"><Boom></Boom></p><div @fallback><p @if="on()"><Bad></Bad></p></div></div><p @fallback>P</p></div>',
              scope
            )
          );
        if (batched) batch(run);
        else run();

        expect((scope.b() as Error | null)?.message).toBe('boom');
        expect((scope.p() as Error | null)?.message).toBe('bad');
      });
    }
  }
});

describe('a crash a boundary hides during the same resolution', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
    shielded.set(null);
  });

  for (const [path, render] of paths) {
    for (const ssr of [false, true]) {
      const mode = ssr ? ' (static)' : '';

      it(`${path}${mode}: a second fallback crash, once an outer boundary hides the first, is part of it`, () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = {
          outer: sig(null),
          inner: sig(null),
          on: sig(true),
        };
        const host = mount(
          render(
            '<div @error="outer"><article><section @error="inner"><div @if="on()"><Boom></Boom></div><div @fallback><div @if="on()"><BadA></BadA></div><div @if="on()"><BadB></BadB></div></div></section></article><p @fallback>OUT</p></div>',
            scope
          )
        );

        expect((scope.outer() as Error | null)?.message).toBe('badA');
        expect(strip(host)).toBe('<div><p>OUT</p></div>');
        expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
      });

      it(`${path}${mode}: an inner boundary an outer one hides still takes its crash`, () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = {
          outer: sig(null),
          inner: sig(null),
          on: sig(true),
        };
        const host = mount(
          render(
            '<div @error="outer"><div @error="inner"><p @if="on()"><Boom></Boom></p><p @fallback>IN</p></div><Bad></Bad><p @fallback>OUT</p></div>',
            scope
          )
        );

        expect((scope.outer() as Error | null)?.message).toBe('bad');
        expect((scope.inner() as Error | null)?.message).toBe('boom');
        scope.outer.set(null);
        expect(host.querySelector('boom')).toBeNull();
        expect(strip(host)).toContain('<p>IN</p>');
      });

      it(`${path}${mode}: a branch crash in slot content waits for its sibling components`, () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        sideCalls = 0;
        const scope: Scope = { on: sig(true) };
        const host = mount(
          render(
            '<section><Shield><Side></Side><p @if="on()"><Boom></Boom></p></Shield></section>',
            scope
          )
        );

        expect(shielded()?.message).toBe('boom');
        expect(sideCalls).toBe(1);
        shielded.set(null);
        expect(host.querySelector('side')).toBeNull();
        expect(strip(host)).toContain('<i>side</i>');
      });
    }
  }
});

describe('a crash in slot content rendered under a branch, or outside any slot', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
    shielded.set(null);
    document.querySelectorAll('aside').forEach(root => root.remove());
  });

  for (const [path, render] of paths) {
    for (const ssr of [false, true]) {
      const mode = ssr ? ' (static)' : '';

      for (const [name, branch] of [
        ['@if', '<p @if="on()"><Forward><Boom></Boom></Forward></p>'],
        ['@for', '<p @for="x of list()"><Forward><Boom></Boom></Forward></p>'],
      ] as const) {
        it(`${path}${mode}: a crash in renderChildren() inside ${name} waits for the slot's sibling components`, () => {
          if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          sideCalls = 0;
          const scope: Scope = { on: sig(true), list: sig([1]) };
          const host = mount(
            render(
              `<section><Shield><Side></Side>${branch}</Shield></section>`,
              scope
            )
          );

          expect(shielded()?.message).toBe('boom');
          expect(sideCalls).toBe(1);
          shielded.set(null);
          expect(host.querySelector('side')).toBeNull();
        });
      }

      it(`${path}${mode}: a root a component mounts during setup is not its boundary's`, async () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null) };
        const host = mount(
          render(
            '<section @error="err"><Starter></Starter><p @fallback>FB</p></section>',
            scope
          )
        );
        await Promise.resolve();

        expect(scope.err()).toBeNull();
        expect(strip(host)).toContain('<i>starter</i>');
        if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
      });
    }
  }
});

describe('which crashes placed outside their boundary a portal owns', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
    shielded.set(null);
    document.querySelectorAll('aside').forEach(root => root.remove());
    document.body
      .querySelectorAll(':scope > p')
      .forEach(portaled => portaled.remove());
  });

  for (const [path, render] of paths) {
    for (const ssr of [false, true]) {
      const mode = ssr ? ' (static)' : '';

      for (const [name, branch, on] of [
        ['@if', '<p @if="on()"><Starter></Starter></p>', true],
        ['@for', '<p @for="x of on()"><Starter></Starter></p>', [1]],
        [
          '@switch',
          '<div @switch="on()"><p @case="\'a\'"><Starter></Starter></p></div>',
          'a',
        ],
      ] as const) {
        it(`${path}${mode}: a root mounted during setup in a projected ${name} is not the slot's`, async () => {
          if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { on: sig(on) };
          const host = mount(
            render(`<section><Shield>${branch}</Shield></section>`, scope)
          );
          await Promise.resolve();

          expect(shielded()).toBeNull();
          expect(strip(host)).toContain('<i>starter</i>');
          if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
        });
      }

      it(`${path}${mode}: a root mounted during setup in renderChildren() is not the slot's`, async () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null) };
        mount(
          render(
            '<div @error="err"><Forward><Starter></Starter></Forward><p @fallback>FB</p></div>',
            scope
          )
        );
        await Promise.resolve();

        expect(scope.err()).toBeNull();
        if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(1);
      });

      it(`${path}${mode}: a component a <slot> projects keeps its owner once a portal moves it`, () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null) };
        const host = mount(
          render(
            '<div @error="err"><SlotPortal><Widget></Widget></SlotPortal><p @fallback>FB</p></div>',
            scope
          )
        );

        expect((scope.err() as Error | null)?.message).toBe('boom');
        expect(strip(host)).toContain('FB');
        if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
      });

      for (const [name, wrap, on] of [
        [
          '@if',
          (inner: string) => `<section @if="on()">${inner}</section>`,
          true,
        ],
        [
          '@for',
          (inner: string) => `<section @for="x of on()">${inner}</section>`,
          [1],
        ],
        [
          '@switch',
          (inner: string) =>
            `<div @switch="on()"><section @case="'a'">${inner}</section></div>`,
          'a',
        ],
      ] as const) {
        for (const when of ['at first render', 'when shown later'] as const) {
          if (ssr && when === 'when shown later') continue;
          it(`${path}${mode}: a portal in ${name} reaches its boundary ${when}`, () => {
            if (ssr)
              (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
            const off = Array.isArray(on)
              ? []
              : typeof on === 'string'
                ? 'z'
                : false;
            const scope: Scope = {
              err: sig(null),
              on: sig(when === 'at first render' ? on : off),
              show: sig(true),
            };
            mount(
              render(
                `<div @error="err">${wrap('<Modal><p @if="show()"><Boom></Boom></p></Modal>')}<p @fallback>FB</p></div>`,
                scope
              )
            );
            if (when === 'when shown later') scope.on.set(on);

            expect((scope.err() as Error | null)?.message).toBe('boom');
            if (ssr) expect(collectUnhandledSSRRenderCrashes()).toHaveLength(0);
          });
        }
      }
    }
  }
});

describe("a crash in a boundary's own hidden fallback (BUG-136)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const allPaths = [...paths, ['jit', parity.renderJit]] as const;
  const shapes = [
    ['component', '<div @fallback><Boom></Boom></div>'],
    ['@if', '<div @fallback><p @if="on()"><Boom></Boom></p></div>'],
    ['@for', '<div @fallback><p @for="x of xs()"><Boom></Boom></p></div>'],
    [
      '@switch',
      `<div @fallback><div @switch="k()"><p @case="'a'"><Boom></Boom></p></div></div>`,
    ],
    ['slot', '<div @fallback><Card><Boom></Boom></Card></div>'],
    ['renderChildren', '<div @fallback><Forward><Boom></Boom></Forward></div>'],
    [
      'slot forwarded through renderChildren',
      '<div @fallback><Card><Forward><Boom></Boom></Forward></Card></div>',
    ],
    [
      'slot in a slot',
      '<div @fallback><Card><Card><Boom></Boom></Card></Card></div>',
    ],
    ['component tag as @fallback', '<Card @fallback><Boom></Boom></Card>'],
    [
      "portal in a branch of a component's own template",
      '<div @fallback><PortalBranch></PortalBranch></div>',
    ],
    [
      "slot in a nested boundary's fallback",
      '<div @fallback><div @error="n"><i>nok</i><div @fallback><Card><Boom></Boom></Card></div></div></div>',
    ],
    [
      "renderChildren in a nested boundary's fallback",
      '<div @fallback><div @error="n"><i>nok</i><div @fallback><Forward><Boom></Boom></Forward></div></div></div>',
    ],
    [
      "component tag as a nested boundary's @fallback",
      '<div @fallback><div @error="n"><i>nok</i><Card @fallback><Boom></Boom></Card></div></div>',
    ],
    [
      "slot in a component-owned boundary's fallback, in a nested fallback",
      '<div @fallback><div @error="n"><i>nok</i><div @fallback><Card><Shf><Boom></Boom></Shf></Card></div></div></div>',
    ],
    [
      "renderChildren in a component-owned boundary's fallback, in a nested fallback",
      '<div @fallback><div @error="n"><i>nok</i><div @fallback><Forward><Shf><Boom></Boom></Shf></Forward></div></div></div>',
    ],
    [
      "component-owned boundary's fallback in a nested fallback in slot content",
      '<div @fallback><Card><div @error="n"><i>nok</i><div @fallback><Shf><Boom></Boom></Shf></div></div></Card></div>',
    ],
  ] as const;
  const shownSlots = [
    ['slot', '<Card><Boom></Boom></Card>'],
    [
      'slot forwarded through renderChildren',
      '<Card><Forward><Boom></Boom></Forward></Card>',
    ],
    ['slot in a slot', '<Card><Card><Boom></Boom></Card></Card>'],
  ] as const;
  const scopeOf = (): Scope => ({
    err: sig(null),
    outer: sig(null),
    n: sig(null),
    on: sig(true),
    xs: sig([1]),
    k: sig('a'),
  });
  const ssr = () => {
    (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
  };
  const recordedTags = () =>
    collectUnhandledSSRRenderCrashes().map(c => c.tag.toLowerCase());

  for (const [path, render] of allPaths) {
    for (const [shape, fallback] of shapes) {
      it(`${path}: a ${shape} crash in the fallback does not activate the boundary`, () => {
        const scope = scopeOf();
        const host = mount(
          render(`<div @error="err"><i>ok</i>${fallback}</div>`, scope)
        );

        expect(scope.err()).toBeNull();
        expect(strip(host)).toContain('<i>ok</i>');
      });

      it(`${path}: a ${shape} crash in the fallback goes to the outer boundary`, () => {
        const scope = scopeOf();
        mount(
          render(
            `<div @error="outer"><div @error="err"><i>ok</i>${fallback}</div><p @fallback>OUT</p></div>`,
            scope
          )
        );

        expect(scope.err()).toBeNull();
        expect((scope.outer() as Error | null)?.message).toBe('boom');
      });

      it(`${path} (static): a ${shape} crash in the fallback with no outer boundary is recorded`, () => {
        ssr();
        const scope = scopeOf();
        mount(render(`<div @error="err"><i>ok</i>${fallback}</div>`, scope));

        expect(scope.err()).toBeNull();
        expect(recordedTags()).toEqual(['boom']);
      });

      it(`${path} (static): a ${shape} crash in the fallback goes to the outer boundary`, () => {
        ssr();
        const scope = scopeOf();
        mount(
          render(
            `<div @error="outer"><div @error="err"><i>ok</i>${fallback}</div><p @fallback>OUT</p></div>`,
            scope
          )
        );

        expect(scope.err()).toBeNull();
        expect((scope.outer() as Error | null)?.message).toBe('boom');
        expect(recordedTags()).toEqual([]);
      });
    }

    for (const [kind, fallback, selector] of [
      ['component root', '<Styled @fallback><b>FB</b></Styled>', 'section'],
      ['plain element', '<p @fallback style="display: flex">FB</p>', 'p'],
    ] as const) {
      it(`${path}: a ${kind} @fallback keeps its own inline display when shown`, () => {
        const scope = scopeOf();
        const host = mount(
          render(`<div @error="err"><i>ok</i>${fallback}</div>`, scope)
        );
        const root = () => host.querySelector(selector) as HTMLElement;

        expect(root().style.display).toBe('none');
        scope.err.set(new Error('later'));
        expect(root().style.display).toBe('flex');
        scope.err.set(null);
        expect(root().style.display).toBe('none');
      });

      it(`${path}: a ${kind} @fallback keeps its own inline display when its boundary crashed first`, () => {
        const scope = scopeOf();
        const host = mount(
          render(`<div @error="err"><Bad></Bad>${fallback}</div>`, scope)
        );

        expect((scope.err() as Error | null)?.message).toBe('bad');
        expect(
          (host.querySelector(selector) as HTMLElement).style.display
        ).toBe('flex');
      });
    }

    it(`${path}: a @fallback authored hidden still shows on error`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><p @fallback style="display: none">FB</p></div>',
          scope
        )
      );
      scope.err.set(new Error('later'));

      expect((host.querySelector('p') as HTMLElement).style.display).toBe('');
    });

    it(`${path}: a shown @fallback follows its live [style] binding`, () => {
      const layout = sig('display: grid');
      const scope: Scope = { ...scopeOf(), layout };
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><p @fallback style="display: flex" [style]="layout()">FB</p></div>',
          scope
        )
      );
      const fallback = () => host.querySelector('p') as HTMLElement;

      scope.err.set(new Error('later'));
      expect(fallback().style.display).toBe('grid');
      layout.set('display: inline-grid');
      expect(fallback().style.display).toBe('inline-grid');
      scope.err.set(null);
      expect(fallback().style.display).toBe('none');
    });

    it(`${path}: a component root authored hidden, with a [style] binding, shows on error`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><NoneRoot @fallback><b>FB</b></NoneRoot></div>',
          scope
        )
      );
      const root = () => host.querySelector('section') as HTMLElement;

      expect(root().style.display).toBe('none');
      scope.err.set(new Error('later'));
      expect(root().style.display).not.toBe('none');
      expect(root().style.color).toBe('red');
      noneTone.set('color: blue');
      expect(root().style.display).not.toBe('none');
      expect(root().style.color).toBe('blue');
      noneTone.set('color: red');
    });

    it(`${path}: a component root shows its authored display once its binding stops setting one`, () => {
      rootLayout.set('display: grid');
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><LayoutRoot @fallback></LayoutRoot></div>',
          scope
        )
      );
      const root = () => host.querySelector('p') as HTMLElement;

      rootLayout.set('color: blue');
      scope.err.set(new Error('later'));
      expect(root().style.display).toBe('flex');
      rootLayout.set('color: red');
      expect(root().style.display).toBe('flex');
    });

    it(`${path}: a @fallback keeps its authored display beside a [style] binding that sets other properties`, () => {
      const scope: Scope = { ...scopeOf(), layout: sig('color: red') };
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><p @fallback style="display: flex" [style]="layout()">FB</p></div>',
          scope
        )
      );
      const fallback = () => host.querySelector('p') as HTMLElement;

      scope.err.set(new Error('later'));
      expect(fallback().style.display).toBe('flex');
      expect(fallback().style.color).toBe('red');
      scope.layout.set('color: blue');
      expect(fallback().style.display).toBe('flex');
    });

    for (const [kind, fallback, selector] of [
      [
        'plain element',
        '<p @fallback style="display: flex !important">FB</p>',
        'p',
      ],
      [
        'component root',
        '<ImportantRoot @fallback><b>FB</b></ImportantRoot>',
        'section',
      ],
    ] as const)
      it(`${path}: a ${kind} @fallback keeps the priority of its inline display`, () => {
        const scope = scopeOf();
        const host = mount(
          render(`<div @error="err"><i>ok</i>${fallback}</div>`, scope)
        );
        const style = () => (host.querySelector(selector) as HTMLElement).style;

        scope.err.set(new Error('later'));
        expect(style().display).toBe('flex');
        expect(style().getPropertyPriority('display')).toBe('important');
      });

    it(`${path}: a fragment from another document as @fallback is hidden and shown`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><FrameFallback @fallback></FrameFallback></div>',
          scope
        )
      );
      const fallback = () => host.querySelector('p') as HTMLElement;

      expect(fallback().style.display).toBe('none');
      scope.err.set(new Error('later'));
      expect(fallback().style.display).toBe('');
      expect(host.querySelector('i')).toBeNull();
      scope.err.set(null);
      expect(fallback().style.display).toBe('none');
    });

    it(`${path}: a component tag as @fallback with @if is hidden, and shown on error`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><Card @if="on()" @fallback><b>FB</b></Card></div>',
          scope
        )
      );
      const fallback = () => host.querySelector('article') as HTMLElement;

      expect(fallback().style.display).toBe('none');
      scope.err.set(new Error('later'));
      expect(strip(host)).toBe('<div><article><b>FB</b></article></div>');
    });

    for (const [kind, toggles] of [
      ['shown later', [true]],
      ['removed and shown again', [false, true]],
    ] as const)
      it(`${path}: a component tag as @fallback with @if ${kind} is hidden, and shown on error`, () => {
        const scope: Scope = {
          ...scopeOf(),
          on: sig(!toggles.length || toggles[0] !== true),
        };
        const host = mount(
          render(
            '<div @error="err"><i>ok</i><Card @if="on()" @fallback><b>FB</b></Card></div>',
            scope
          )
        );
        for (const on of toggles) scope.on.set(on);
        const fallback = () => host.querySelector('article') as HTMLElement;

        expect(fallback().style.display).toBe('none');
        expect(host.querySelector('i')?.textContent).toBe('ok');
        scope.err.set(new Error('later'));
        expect(strip(host)).toBe('<div><article><b>FB</b></article></div>');
      });

    it(`${path}: a @fallback whose display a binding sets warns`, async () => {
      const warn = vi.mocked(console.warn);
      mount(
        render(
          '<div @error="err"><i>ok</i><p @fallback [style.display]="d()">F</p></div>',
          { ...scopeOf(), d: sig('grid') }
        )
      );
      await Promise.resolve();

      expect(warn.mock.calls.flat().join(' ')).toContain(
        'overrides the boundary'
      );
    });

    it(`${path}: a component tag as @fallback is hidden, and shown when the boundary takes an error`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="err"><i>ok</i><Card @fallback><b>FB</b></Card></div>',
          scope
        )
      );
      const fallback = () => host.querySelector('article') as HTMLElement;

      expect(fallback().style.display).toBe('none');
      scope.err.set(new Error('later'));
      expect(strip(host)).toBe('<div><article><b>FB</b></article></div>');
      scope.err.set(null);
      expect(fallback().style.display).toBe('none');
      expect(host.querySelector('i')?.textContent).toBe('ok');
    });

    for (const [inner, recorded] of [
      ['<Bad></Bad>', ['boom']],
      ['<i>ok</i>', []],
    ] as const)
      it(`${path} (static): a branch crash in the fallback of a ${recorded.length ? 'shown' : 'hidden'} nested boundary inside an active one is ${recorded.length ? '' : 'not '}recorded`, () => {
        ssr();
        const scope: Scope = { ...scopeOf(), inner: sig(null) };
        mount(
          render(
            `<main @error="outer"><div @error="inner">${inner}<p @fallback><span @if="on()"><Boom></Boom></span></p></div><Bad></Bad><p @fallback>OUTER</p></main>`,
            scope
          )
        );

        expect((scope.outer() as Error | null)?.message).toBe('bad');
        expect(recordedTags()).toEqual(recorded);
      });

    it(`${path}: a component in a branch as @fallback whose root is a boundary is hidden, shown and hidden again`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<main @error="err"><i>OK</i><BoundaryCard @if="on()" @fallback></BoundaryCard></main>',
          scope
        )
      );
      const fallback = () => host.querySelector('article') as HTMLElement;

      expect(fallback().style.display).toBe('none');
      expect(host.querySelector('i')?.textContent).toBe('OK');
      scope.err.set(new Error('later'));
      expect(fallback().style.display).not.toBe('none');
      expect(host.querySelector('b')?.textContent).toBe('FB');
      expect(host.querySelector('i')).toBeNull();
      scope.err.set(null);
      expect(fallback().style.display).toBe('none');
      expect(host.querySelector('i')?.textContent).toBe('OK');
    });

    it(`${path}: a component in a branch as @fallback whose root is a boundary shows for a crash in the content`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<main @error="err"><Boom></Boom><i>OK</i><BoundaryCard @if="on()" @fallback></BoundaryCard></main>',
          scope
        )
      );

      expect((scope.err() as Error | null)?.message).toBe('boom');
      expect(
        (host.querySelector('article') as HTMLElement).style.display
      ).not.toBe('none');
      expect(host.querySelector('b')?.textContent).toBe('FB');
    });

    for (const [tag, reason] of [
      ['IfRoot', 'a root that @if/@for can replace'],
      ['TextOnly', 'renders no element'],
      ['TwoRoots', 'renders more than one root'],
    ] as const)
      for (const cond of ['', ' @if="on()"'])
        it(`${path}: a <${tag}${cond} @fallback> whose root cannot be hidden warns`, () => {
          const warn = vi.mocked(console.warn);
          mount(
            render(
              `<div @error="err"><i>ok</i><${tag}${cond} @fallback></${tag}></div>`,
              scopeOf()
            )
          );

          expect(warn.mock.calls.flat().join(' ')).toContain(reason);
        });

    it(`${path}: a <Card @fallback> does not warn`, () => {
      const warn = vi.mocked(console.warn);
      mount(
        render(
          '<div @error="err"><i>ok</i><Card @fallback><b>FB</b></Card></div>',
          scopeOf()
        )
      );

      expect(warn.mock.calls.flat().join(' ')).not.toContain('@fallback>');
    });

    it(`${path}: a boundary in a component's own template hands its fallback crash out`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="outer"><u>o</u><Sentry></Sentry><p @fallback>OUT</p></div>',
          scope
        )
      );

      expect((scope.outer() as Error | null)?.message).toBe('boom');
      expect(strip(host)).toBe('<div><p>OUT</p></div>');
    });

    it(`${path}: <ErrorBoundary> hands a crash in its fallback slot out`, () => {
      const scope = scopeOf();
      mount(
        render(
          '<div @error="outer"><ErrorBoundary><i>ok</i><div slot="fallback"><Boom></Boom></div></ErrorBoundary><p @fallback>OUT</p></div>',
          scope
        )
      );

      expect((scope.outer() as Error | null)?.message).toBe('boom');
    });

    it(`${path} (static): a crash in a component-owned fallback with no outer boundary is recorded`, () => {
      ssr();
      mount(render('<div><Sentry></Sentry></div>', scopeOf()));

      expect(recordedTags()).toEqual(['boom']);
    });

    for (const [shape, slot] of shownSlots) {
      it(`${path} (static): a ${shape} crash in a shown fallback with no outer boundary is recorded`, () => {
        ssr();
        const scope = scopeOf();
        mount(
          render(
            `<div @error="err"><Bad></Bad><div @fallback>${slot}</div></div>`,
            scope
          )
        );

        expect((scope.err() as Error | null)?.message).toBe('bad');
        expect(recordedTags()).toEqual(['boom']);
      });

      it(`${path}: a ${shape} crash in a shown fallback goes to the outer boundary`, () => {
        const scope = scopeOf();
        mount(
          render(
            `<div @error="outer"><div @error="err"><Bad></Bad><div @fallback>${slot}</div></div><p @fallback>OUT</p></div>`,
            scope
          )
        );

        expect((scope.err() as Error | null)?.message).toBe('bad');
        expect((scope.outer() as Error | null)?.message).toBe('boom');
      });
    }

    it(`${path} (static): a component-owned boundary hands its fallback crash to the outer boundary`, () => {
      ssr();
      const scope = scopeOf();
      mount(
        render(
          '<div @error="outer"><u>o</u><Sentry></Sentry><p @fallback>OUT</p></div>',
          scope
        )
      );

      expect((scope.outer() as Error | null)?.message).toBe('boom');
      expect(recordedTags()).toEqual([]);
    });

    for (const static_ of [false, true]) {
      const mode = static_ ? ' (static)' : '';

      it(`${path}${mode}: a fallback crash that skips its boundary leaves the next one free for its own crash`, () => {
        if (static_) ssr();
        const scope: Scope = {
          ...scopeOf(),
          z: sig(null),
          xo: sig(null),
          s: sig(null),
        };
        mount(
          render(
            '<div @error="z"><div @error="xo"><div @fallback><div @error="s"><i>sok</i><p @fallback><q @if="on()"><Boom></Boom></q></p></div></div><p @if="on()"><Bad></Bad></p></div><p @fallback>Z</p></div>',
            scope
          )
        );

        expect(scope.s()).toBeNull();
        expect((scope.xo() as Error | null)?.message).toBe('bad');
        expect((scope.z() as Error | null)?.message).toBe('boom');
        if (static_) expect(recordedTags()).toEqual([]);
      });

      it(`${path}${mode}: a fallback crash an outer boundary hides in the same resolution is part of its error`, () => {
        if (static_) ssr();
        const scope: Scope = { ...scopeOf(), a: sig(null), b: sig(null) };
        mount(
          render(
            '<div @error="outer"><div @error="a"><i>ok</i><p @fallback><q @if="on()"><Boom></Boom></q></p></div><div @error="b"><i>ok</i><p @fallback><q @if="on()"><Boom></Boom></q></p></div><p @fallback>OUT</p></div>',
            scope
          )
        );

        expect((scope.outer() as Error | null)?.message).toBe('boom');
        expect(scope.a()).toBeNull();
        expect(scope.b()).toBeNull();
        if (static_) expect(recordedTags()).toEqual([]);
      });
    }

    describe(`${path}: a @defer whose load fails`, () => {
      afterEach(() => deferGo.set(false));
      const deferScope = (): Scope => ({
        ...scopeOf(),
        inner: sig(null),
        go: sig(false),
        chunk: lazy(() =>
          Promise.reject(new Error('load failed'))
        ) as unknown as Signal<unknown>,
      });
      const DEFER = '<div @defer="when" @when="go()" @load="chunk"></div>';
      const settle = () => new Promise(r => setTimeout(r, 20));
      const run = async (template: string) => {
        const scope = deferScope();
        const host = mount(render(template, scope));
        scope.go.set(true);
        deferGo.set(true);
        await settle();
        return { scope, host };
      };
      const placements = [
        ['directly', DEFER],
        ['in a slot', `<Card>${DEFER}</Card>`],
        ['in a component', '<DeferW></DeferW>'],
      ] as const;

      for (const [where, defer] of placements) {
        it(`${where} in the content activates the boundary`, async () => {
          const { scope } = await run(
            `<div @error="err">${defer}<p @fallback>FB</p></div>`
          );

          expect((scope.err() as Error | null)?.message).toBe('load failed');
        });

        it(`${where} in a hidden fallback does not activate the boundary`, async () => {
          const { scope, host } = await run(
            `<div @error="err"><i>ok</i><div @fallback>${defer}</div></div>`
          );

          expect(scope.err()).toBeNull();
          expect(strip(host)).toContain('<i>ok</i>');
        });

        it(`${where} in a hidden fallback goes to the outer boundary`, async () => {
          const { scope } = await run(
            `<div @error="outer"><div @error="err"><i>ok</i><div @fallback>${defer}</div></div><p @fallback>OUT</p></div>`
          );

          expect(scope.err()).toBeNull();
          expect((scope.outer() as Error | null)?.message).toBe('load failed');
        });
      }

      it('in a nested boundary in a hidden fallback goes to that boundary', async () => {
        const { scope } = await run(
          `<div @error="err"><i>ok</i><div @fallback><div @error="inner">${DEFER}<p @fallback>IF</p></div></div></div>`
        );

        expect(scope.err()).toBeNull();
        expect((scope.inner() as Error | null)?.message).toBe('load failed');
      });

      it('in a shown fallback goes to the outer boundary', async () => {
        const { scope } = await run(
          `<div @error="outer"><div @error="err"><Bad></Bad><div @fallback>${DEFER}</div></div><p @fallback>OUT</p></div>`
        );

        expect((scope.err() as Error | null)?.message).toBe('bad');
        expect((scope.outer() as Error | null)?.message).toBe('load failed');
      });
    });

    it(`${path}: a @defer in slot content loads the handle of the template it was written in`, async () => {
      const scope: Scope = {
        go: sig(false),
        chunk: chunkOf('author') as unknown as Signal<unknown>,
      };
      const host = mount(
        render(
          '<ShadowCard><div @defer="when" @when="go()" @load="chunk"></div></ShadowCard>',
          scope
        )
      );
      scope.go.set(true);
      await new Promise(r => setTimeout(r, 20));

      expect(strip(host)).toContain('<b>author</b>');
      expect(strip(host)).not.toContain('<b>receiver</b>');
    });

    for (const static_ of [false, true])
      it(`${path}${static_ ? ' (static)' : ''}: a component crashing in a fallback inside a branch runs once`, () => {
        if (static_) ssr();
        countedCalls = 0;
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        mount(
          render(
            '<div><section @if="on()"><div @error="x"><i>ok</i><div @fallback><CountedBoom></CountedBoom></div></div></section></div>',
            { ...scopeOf(), x: sig(null) }
          )
        );
        error.mockRestore();

        expect(countedCalls).toBe(1);
      });

    describe(`${path}: a static render does not record a crash the page does not show`, () => {
      it('a direct fallback crash passing to an outer boundary that already shows its error', () => {
        ssr();
        const scope: Scope = { ...scopeOf(), z: sig(null), xo: sig(null) };
        mount(
          render(
            '<div @error="z"><div @error="xo"><i>ok</i><div @fallback><Sentry></Sentry><Boom></Boom></div></div><p @fallback>Z</p></div>',
            scope
          )
        );

        expect((scope.z() as Error | null)?.message).toBe('boom');
        expect(scope.xo()).toBeNull();
        expect(recordedTags()).toEqual([]);
      });

      for (const [shape, template] of [
        [
          'deep in the fallback',
          '<div @error="z"><div @error="xo"><div @fallback><section><section><Sentry></Sentry></section></section></div><section @if="on()"><div @error="inner"><i>ok</i><div @fallback><q @if="on()"><Bad></Bad></q></div></div></section></div><p @fallback>Z</p></div>',
        ],
        [
          'deep in the content',
          '<div @error="z"><div @error="xo"><div @fallback><Sentry></Sentry></div><section @if="on()"><section><section><div @error="inner"><i>ok</i><div @fallback><q @if="on()"><Bad></Bad></q></div></div></section></section></section></div><p @fallback>Z</p></div>',
        ],
      ] as const)
        it(`a nested boundary's fallback crash reaching a boundary another crash passed, ${shape}`, () => {
          const fresh = (): Scope => ({
            ...scopeOf(),
            z: sig(null),
            xo: sig(null),
            inner: sig(null),
          });
          const browser = fresh();
          const browserHtml = strip(mount(render(template, browser)));
          ssr();
          const staticScope = fresh();
          const staticHtml = strip(mount(render(template, staticScope)));

          expect((browser.xo() as Error | null)?.message).toBe('bad');
          expect((staticScope.xo() as Error | null)?.message).toBe('bad');
          expect((staticScope.z() as Error | null)?.message).toBe('boom');
          expect(staticHtml).toBe(browserHtml);
          expect(recordedTags()).toEqual([]);
        });
    });

    describe(`${path}: crashes that pass boundaries in one resolution`, () => {
      const U1 =
        '<div @error="z"><div @error="xo"><div @fallback><section><section><Sentry></Sentry></section></section></div><section @if="on()"><div @error="inner"><i>ok</i><div @fallback><q @if="on()"><Bad></Bad></q></div></div></section></div><p @fallback>Z</p></div>';
      const U3 =
        '<div @error="z"><div @error="xo"><div @fallback><section><section><Sentry></Sentry></section></section></div><Sentry></Sentry></div><p @fallback>Z</p></div>';
      const U5 =
        '<div @error="z"><div @error="xo"><div @fallback><section><section><div @error="a"><i>ok</i><div @fallback><q @if="on()"><Boom></Boom></q></div></div></section></section></div><div @error="inner"><i>ok</i><div @fallback><q @if="on()"><Bad></Bad></q></div></div></div><p @fallback>Z</p></div>';
      const T2 =
        '<div @error="z"><div @error="xo"><div @fallback><Sentry></Sentry><Sentry></Sentry></div><p @if="on()"><Bad></Bad></p></div><p @fallback>Z</p></div>';
      const T8 =
        '<div @error="z"><div @error="xo"><Bad></Bad><div @fallback><Sentry></Sentry><Sentry></Sentry></div></div><p @fallback>Z</p></div>';
      const fresh = (): Scope => ({
        ...scopeOf(),
        z: sig(null),
        xo: sig(null),
        inner: sig(null),
        a: sig(null),
      });
      const both = (template: string) => {
        const browser = fresh();
        const browserHtml = strip(mount(render(template, browser)));
        ssr();
        const staticScope = fresh();
        const staticHtml = strip(mount(render(template, staticScope)));
        return { browser, browserHtml, staticScope, staticHtml };
      };

      for (const [shape, template] of [
        ['U1', U1],
        ['U3', U3],
        ['U5', U5],
      ] as const)
        it(`${shape}: each crash is taken once and none is reported`, async () => {
          const error = vi.spyOn(console, 'error').mockImplementation(() => {});
          const scope = fresh();
          mount(render(template, scope));
          await new Promise(r => setTimeout(r, 5));
          const errors = error.mock.calls.length;
          error.mockRestore();

          expect((scope.z() as Error | null)?.message).toBe('boom');
          expect(errors).toBe(0);
        });

      it('a boundary in the fallback of a passed boundary settles with that fallback, not its content', () => {
        const { browserHtml, staticHtml } = both(T2);

        expect(staticHtml).toBe(browserHtml);
      });

      for (const [shape, template] of [
        ['T2', T2],
        ['T8', T8],
      ] as const)
        it(`${shape}: a second fallback crash in a passed boundary that shows its fallback is recorded`, () => {
          const { browser, browserHtml, staticScope, staticHtml } =
            both(template);

          expect((browser.xo() as Error | null)?.message).toBe('bad');
          expect((staticScope.xo() as Error | null)?.message).toBe('bad');
          expect((staticScope.z() as Error | null)?.message).toBe('boom');
          expect(staticHtml).toBe(browserHtml);
          expect(recordedTags()).toEqual(['boom']);
        });
    });

    it(`${path}: a fallback crash in a branch that is never placed is reported once the task ends`, async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const list = () =>
        ((globalThis as Record<string, unknown>).__pithyAttributedCrashes ??
          []) as unknown[];
      const tree = render(
        '<div><section @if="on()"><div @error="x"><i>ok</i><div @fallback><q @if="on()"><Boom></Boom></q></div></div></section></div>',
        { ...scopeOf(), x: sig(null) }
      );
      for (let i = 0; i < 20; i++) await Promise.resolve();
      const left = list().length;
      list().length = 0;
      const errors = error.mock.calls.length;
      error.mockRestore();
      tree.destroy();

      expect(left).toBe(0);
      expect(errors).toBe(1);
    });

    describe(`${path}: slot content a portal moves out of a fallback`, () => {
      const branches = [
        ['@if', '<p @if="on()"><Boom></Boom></p>'],
        ['@for', '<p @for="x of xs()"><Boom></Boom></p>'],
        [
          '@switch',
          `<div @switch="k()"><p @case="'a'"><Boom></Boom></p></div>`,
        ],
      ] as const;
      const bodies = [
        ...branches.map(
          ([name, branch]) =>
            [
              `a nested boundary's fallback ${name}`,
              `<div @error="inner"><i>inner</i><div @fallback>${branch}</div></div>`,
            ] as const
        ),
        ['an @if', '<p @if="on()"><Boom></Boom></p>'],
      ] as const;
      const fresh = (): Scope => ({
        ...scopeOf(),
        top: sig(null),
        mid: sig(null),
        inner: sig(null),
      });
      const withTop = (receiver: string, body: string) =>
        `<div @error="top"><div @error="mid"><i>healthy</i><div @fallback><${receiver}>${body}</${receiver}></div></div><p @fallback>TOP</p></div>`;
      const alone = (receiver: string, body: string) =>
        `<div @error="mid"><i>healthy</i><div @fallback><${receiver}>${body}</${receiver}></div></div>`;
      const message = (scope: Scope, key: string) =>
        (scope[key]() as Error | null)?.message ?? null;

      for (const receiver of ['Modal', 'Card', 'Forward'])
        for (const [shape, body] of bodies)
          for (const static_ of [false, true]) {
            const mode = static_ ? ' (static)' : '';

            it(`${receiver}${mode}: a crash in ${shape} goes to the outer boundary`, () => {
              if (static_) ssr();
              const scope = fresh();
              const host = mount(render(withTop(receiver, body), scope));

              expect(message(scope, 'top')).toBe('boom');
              expect(scope.mid()).toBeNull();
              expect(scope.inner()).toBeNull();
              expect(strip(host)).toBe('<div><p>TOP</p></div>');
              if (static_) expect(recordedTags()).toEqual([]);
            });

            it(`${receiver}${mode}: a crash in ${shape} with no outer boundary leaves the content and is recorded`, () => {
              if (static_) ssr();
              const scope = fresh();
              const host = mount(render(alone(receiver, body), scope));

              expect(scope.mid()).toBeNull();
              expect(scope.inner()).toBeNull();
              expect(strip(host)).toContain('<i>healthy</i>');
              if (static_) expect(recordedTags()).toEqual(['boom']);
            });
          }

      const viaInner = (receiver: string) =>
        `<Card><div @error="inner"><i>inner</i><div @fallback><${receiver}><p @if="on()"><Boom></Boom></p></${receiver}></div></div></Card>`;
      for (const receiver of ['Modal', 'Card'])
        for (const static_ of [false, true]) {
          const mode = static_ ? ' (static)' : '';

          it(`${receiver}${mode}: moved content of a nested boundary's fallback, itself in slot content of the fallback, goes out`, () => {
            if (static_) ssr();
            const scope = fresh();
            const host = mount(
              render(withTop('Card', viaInner(receiver)), scope)
            );

            expect(message(scope, 'top')).toBe('boom');
            expect(scope.mid()).toBeNull();
            expect(scope.inner()).toBeNull();
            expect(strip(host)).toBe('<div><p>TOP</p></div>');
            if (static_) expect(recordedTags()).toEqual([]);
          });

          it(`${receiver}${mode}: the same with no outer boundary leaves the content and is recorded`, () => {
            if (static_) ssr();
            const scope = fresh();
            const host = mount(
              render(
                `<div @error="mid"><i>healthy</i><div @fallback>${viaInner(receiver)}</div></div>`,
                scope
              )
            );

            expect(scope.mid()).toBeNull();
            expect(scope.inner()).toBeNull();
            expect(strip(host)).toContain('<i>healthy</i>');
            if (static_) expect(recordedTags()).toEqual(['boom']);
          });
        }

      const inBranch = [
        [
          'an @if',
          '<section @if="on()"><Modal><Boom></Boom></Modal></section>',
        ],
        [
          'an @if, held',
          '<section @if="on()"><Modal><p @if="on()"><Boom></Boom></p></Modal></section>',
        ],
        [
          'an @for',
          '<section @for="x of xs()"><Modal><p @if="on()"><Boom></Boom></p></Modal></section>',
        ],
        [
          'an @if, after a nested branch',
          '<section @if="on()"><p @if="on()">x</p><Card><b>y</b></Card><Modal><Boom></Boom></Modal></section>',
        ],
        [
          'an @if, through a slot',
          '<section @if="on()"><Card><Modal><p @if="on()"><Boom></Boom></p></Modal></Card></section>',
        ],
      ] as const;
      for (const [where, fallback] of inBranch)
        for (const static_ of [false, true]) {
          const mode = static_ ? ' (static)' : '';

          it(`portal in ${where} in the fallback${mode}: its crash goes to the outer boundary`, () => {
            if (static_) ssr();
            const scope = fresh();
            const host = mount(
              render(
                `<div @error="top"><div @error="mid"><i>healthy</i><div @fallback>${fallback}</div></div><p @fallback>TOP</p></div>`,
                scope
              )
            );

            expect(message(scope, 'top')).toBe('boom');
            expect(scope.mid()).toBeNull();
            expect(strip(host)).toBe('<div><p>TOP</p></div>');
            if (static_) expect(recordedTags()).toEqual([]);
          });

          it(`portal in ${where} in the fallback${mode}: with no outer boundary the content stays and the crash is recorded`, () => {
            if (static_) ssr();
            const scope = fresh();
            const host = mount(
              render(
                `<div @error="mid"><i>healthy</i><div @fallback>${fallback}</div></div>`,
                scope
              )
            );

            expect(scope.mid()).toBeNull();
            expect(strip(host)).toContain('<i>healthy</i>');
            if (static_) expect(recordedTags()).toEqual(['boom']);
          });
        }

      for (const [where, fallback] of [
        [
          "an <ErrorBoundary>'s fallback slot",
          '<ErrorBoundary><b>x</b><div slot="fallback"><section @if="on()"><Modal><Boom></Boom></Modal></section></div></ErrorBoundary>',
        ],
      ] as const)
        for (const static_ of [false, true])
          it(`portal in an @if in ${where} in the fallback${static_ ? ' (static)' : ''}: its crash goes to the outer boundary`, () => {
            if (static_) ssr();
            const scope = fresh();
            mount(
              render(
                `<div @error="top"><div @error="mid"><i>healthy</i><div @fallback>${fallback}</div></div><p @fallback>TOP</p></div>`,
                scope
              )
            );

            expect(message(scope, 'top')).toBe('boom');
            expect(scope.mid()).toBeNull();
            if (static_) expect(recordedTags()).toEqual([]);
          });

      const BRANCH =
        '<section @if="on()"><Modal><Boom></Boom></Modal></section>';
      for (const [shape, inside] of [
        [
          '@fallback and @error on one element',
          `<i>healthy</i><div @fallback @error="inner">${BRANCH}</div>`,
        ],
        [
          'a second @fallback',
          `<i>healthy</i><div @fallback>F</div><div @fallback>${BRANCH}</div>`,
        ],
        [
          'a nested @fallback beside the real one',
          `<i>healthy</i><div @fallback>F</div><p><span @fallback>${BRANCH}</span></p>`,
        ],
      ] as const)
        it(`a malformed fallback (${shape}): the first bind routes the crash as a late branch does`, async () => {
          const route = async (late: boolean) => {
            const scope = { ...fresh(), on: sig(!late) };
            mount(
              render(
                `<div @error="top"><div @error="mid">${inside}</div><p @fallback>TOP</p></div>`,
                scope
              )
            );
            if (late) scope.on.set(true);
            await new Promise(r => setTimeout(r, 5));
            return ['top', 'mid', 'inner'].map(key => message(scope, key));
          };

          expect(await route(false)).toEqual(await route(true));
        });

      it('a portal in an @if in the content: its crash goes to that boundary', () => {
        const scope = fresh();
        mount(
          render(
            '<div @error="top"><div @error="mid"><section @if="on()"><Modal><Boom></Boom></Modal></section><p @fallback>MF</p></div><p @fallback>TOP</p></div>',
            scope
          )
        );

        expect(message(scope, 'mid')).toBe('boom');
        expect(scope.top()).toBeNull();
      });

      it('a crash in the content of a nested boundary the portal moved goes to that boundary', () => {
        const scope = fresh();
        mount(
          render(
            withTop(
              'Modal',
              '<div @error="inner"><p @if="on()"><Boom></Boom></p><p @fallback>IF</p></div>'
            ),
            scope
          )
        );

        expect(message(scope, 'inner')).toBe('boom');
        expect(scope.mid()).toBeNull();
        expect(scope.top()).toBeNull();
      });

      for (const static_ of [false, true])
        it(`a portal in the content${static_ ? ' (static)' : ''}: its crash goes to that boundary`, () => {
          if (static_) ssr();
          const scope = fresh();
          mount(
            render(
              '<div @error="top"><div @error="mid"><Modal><p @if="on()"><Boom></Boom></p></Modal><p @fallback>MF</p></div><p @fallback>TOP</p></div>',
              scope
            )
          );

          expect(message(scope, 'mid')).toBe('boom');
          expect(scope.top()).toBeNull();
          if (static_) expect(recordedTags()).toEqual([]);
        });
    });

    describe(`${path}: a fallback crash held until its tree is placed`, () => {
      const HELD =
        '<div @error="y"><i>ok</i><div @fallback><div @error="x"><i>ok</i><div @fallback><q @if="on()"><Boom></Boom></q></div></div></div></div>';
      const held = () =>
        (
          ((globalThis as Record<string, unknown>).__pithyAttributedCrashes as
            | unknown[]
            | undefined) ?? []
        ).length;
      const tasks = async () => {
        await Promise.resolve();
        await Promise.resolve();
      };

      it('goes to the boundary it is placed in within the task', async () => {
        const scope: Scope = { ...scopeOf(), x: sig(null), y: sig(null) };
        const tree = render(HELD, scope);
        const outer = scopeOf();
        const host = mount(
          render(
            '<div @error="outer"><section></section><p @fallback>OUT</p></div>',
            outer
          )
        );
        host.querySelector('section')!.append(tree.el);
        await tasks();

        expect(held()).toBe(0);
        expect(scope.x()).toBeNull();
        expect(scope.y()).toBeNull();
        expect((outer.outer() as Error | null)?.message).toBe('boom');
      });

      it('is reported at the end of the task when the tree is never placed', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const scope: Scope = { ...scopeOf(), x: sig(null), y: sig(null) };
        const tree = render(HELD, scope);
        expect(held()).toBe(1);
        await tasks();

        expect(held()).toBe(0);
        expect(error).toHaveBeenCalled();
        expect(scope.x()).toBeNull();
        expect(scope.y()).toBeNull();
        error.mockRestore();
        tree.destroy();
      });

      it('is recorded by a static render when the tree is never placed', () => {
        ssr();
        render(HELD, { ...scopeOf(), x: sig(null), y: sig(null) });

        expect(recordedTags()).toEqual(['boom']);
        expect(held()).toBe(0);
      });
    });

    describe(`${path}: browser and static render agree`, () => {
      const shapes = [
        [
          'a component boundary',
          '<div @error="z"><XComp></XComp><p @fallback>Z</p></div>',
        ],
        [
          'a plain boundary',
          '<div @error="z"><div @error="xo"><div @fallback><Sentry></Sentry></div><p @if="on()"><Bad></Bad></p></div><p @fallback>Z</p></div>',
        ],
        [
          'an <ErrorBoundary> fallback slot',
          '<div @error="z"><div @error="xo"><div @fallback><ErrorBoundary><b>x</b><div slot="fallback"><Boom></Boom></div></ErrorBoundary></div><p @if="on()"><Bad></Bad></p></div><p @fallback>Z</p></div>',
        ],
      ] as const;

      for (const [shape, template] of shapes)
        it(`when a fallback crash in ${shape} reaches the outer boundary`, () => {
          const browser = scopeOf();
          const browserHtml = strip(
            mount(render(template, { ...browser, z: sig(null), xo: sig(null) }))
          );
          ssr();
          const staticScope = { ...scopeOf(), z: sig(null), xo: sig(null) };
          const staticHtml = strip(mount(render(template, staticScope)));

          expect(staticHtml).toBe(browserHtml);
          expect((staticScope.z() as Error | null)?.message).toBe('boom');
          expect(recordedTags()).toEqual([]);
        });
    });

    it(`${path}: the content comes back once the outer boundary recovers`, () => {
      const scope = scopeOf();
      const host = mount(
        render(
          '<div @error="outer"><div @error="err"><i>ok</i><div @fallback><Boom></Boom></div></div><p @fallback>OUT</p></div>',
          scope
        )
      );
      expect((scope.outer() as Error | null)?.message).toBe('boom');

      scope.outer.set(null);

      expect(scope.err()).toBeNull();
      expect(strip(host)).toContain('<i>ok</i>');
      expect(strip(host)).not.toContain('<p>OUT</p>');
    });
  }
});

describe('a boundary in slot content, with a slot receiver in its content', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const receivers = [
    ['a slot', '<Card><Boom></Boom></Card>'],
    ['renderChildren', '<Forward><Boom></Boom></Forward>'],
    ["a slot in a component's own template", '<CardInside></CardInside>'],
  ] as const;
  const inFallback = [
    ["a slot in a component's own template", '<CardInside></CardInside>'],
    [
      "a portal in a branch of a component's own template",
      '<PortalBranch></PortalBranch>',
    ],
    [
      "a component-owned boundary's fallback in a component's own template",
      '<InnerInside></InnerInside>',
    ],
    [
      "a component-owned boundary's slot in a component's own template",
      '<ShfInside></ShfInside>',
    ],
    [
      "an <ErrorBoundary> in a component's own template",
      '<EbInside></EbInside>',
    ],
  ] as const;
  const deepFallbacks = [
    [
      'an <ErrorBoundary>',
      '<ErrorBoundary><i>ok</i><div slot="fallback"><Boom></Boom></div></ErrorBoundary>',
    ],
    ['a component-owned boundary', '<Shf><Boom></Boom></Shf>'],
    ['a component-owned boundary in its template', '<InnerOwned></InnerOwned>'],
  ] as const;
  const ownedFallbacks = [
    ['a component-owned boundary', '<Shf2></Shf2>'],
    [
      'an <ErrorBoundary>',
      '<ErrorBoundary><i>ok</i><div slot="fallback"><EbInside></EbInside></div></ErrorBoundary>',
    ],
  ] as const;

  for (const [path, render] of [...paths, ['jit', parity.renderJit]] as const)
    for (const static_ of [false, true]) {
      const mode = static_ ? ' (static)' : '';
      for (const [kind, receiver] of receivers)
        it(`${path}${mode}: ${kind} crash goes to the boundary in slot content, not the enclosing one`, () => {
          if (static_)
            (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { err: sig(null), n: sig(null) };
          const host = mount(
            render(
              `<div @error="err"><Layout><div @error="n">${receiver}<p @fallback>N</p></div></Layout><p @fallback>E</p></div>`,
              scope
            )
          );

          expect((scope.n() as Error | null)?.message).toBe('boom');
          expect(scope.err()).toBeNull();
          expect(strip(host)).toContain('<p>N</p>');
          if (static_) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
        });

      for (const [kind, receiver] of inFallback)
        it(`${path}${mode}: ${kind} crash in that boundary's hidden fallback goes out`, () => {
          if (static_)
            (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { err: sig(null), n: sig(null) };
          mount(
            render(
              `<div @error="err"><Layout><div @error="n"><i>nok</i><div @fallback>${receiver}</div></div></Layout><p @fallback>E</p></div>`,
              scope
            )
          );

          expect(scope.n()).toBeNull();
          expect((scope.err() as Error | null)?.message).toBe('boom');
        });

      for (const [kind, owner] of ownedFallbacks)
        it(`${path}${mode}: a crash in a boundary inside ${kind}'s hidden fallback, in slot content, goes out`, () => {
          if (static_)
            (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { err: sig(null) };
          const host = mount(
            render(
              `<div @error="err"><Layout>${owner}</Layout><p @fallback>E</p></div>`,
              scope
            )
          );

          expect((scope.err() as Error | null)?.message).toBe('boom');
          expect(strip(host)).toBe('<div><p>E</p></div>');
        });

      for (const [kind, inner] of deepFallbacks)
        it(`${path}${mode}: a crash in ${kind} two fallbacks deep in a boundary in slot content goes out`, () => {
          if (static_)
            (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
          const scope: Scope = { err: sig(null), n: sig(null), b: sig(null) };
          mount(
            render(
              `<div @error="err"><Layout><div @error="n"><i>nok</i><div @fallback><div @error="b"><i>bok</i><div @fallback>${inner}</div></div></div></div></Layout><p @fallback>E</p></div>`,
              scope
            )
          );

          expect(scope.n()).toBeNull();
          expect(scope.b()).toBeNull();
          expect((scope.err() as Error | null)?.message).toBe('boom');
        });

      it(`${path}${mode}: an <ErrorBoundary> in slot content hides the @for items that crashed`, () => {
        if (static_)
          (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null), xs: sig([1, 2]) };
        const host = mount(
          render(
            '<div @error="err"><Layout><ErrorBoundary><div @for="x of xs()"><Card><Boom></Boom></Card></div><div slot="fallback">EF</div></ErrorBoundary></Layout><p @fallback>E</p></div>',
            scope
          )
        );

        expect(scope.err()).toBeNull();
        expect(strip(host)).not.toContain('<boom>');
        expect(strip(host)).toContain('EF');
        if (static_) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      });

      it(`${path}${mode}: a slot in an <ErrorBoundary>'s fallback, in a boundary in slot content, goes to that boundary`, () => {
        if (static_)
          (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { err: sig(null), n: sig(null) };
        mount(
          render(
            '<div @error="err"><Layout><div @error="n"><ErrorBoundary><i>ok</i><div slot="fallback"><Card><BoomInside></BoomInside></Card></div></ErrorBoundary><p @fallback>N</p></div></Layout><p @fallback>E</p></div>',
            scope
          )
        );

        expect((scope.n() as Error | null)?.message).toBe('boom');
        expect(scope.err()).toBeNull();
      });

      it(`${path}${mode}: a slot in that boundary's shown fallback renders`, () => {
        if (static_)
          (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        sideCalls = 0;
        const scope: Scope = { err: sig(null), n: sig(null) };
        const host = mount(
          render(
            '<div @error="err"><Layout><div @error="n"><Bad></Bad><div @fallback><SideInside></SideInside></div></div></Layout><p @fallback>E</p></div>',
            scope
          )
        );

        expect((scope.n() as Error | null)?.message).toBe('bad');
        expect(sideCalls).toBe(1);
        expect(strip(host)).toContain('<i>side</i>');
        if (static_) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      });
    }
});

describe('the log for a fallback crash no boundary takes (dev and JIT)', () => {
  for (const [path, render] of [
    ['dev', parity.renderDev],
    ['jit', parity.renderJit],
  ] as const) {
    it(`${path}: says no boundary took it, and reports the crash`, () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      mount(
        render(
          '<div @error="err"><i>ok</i><div @fallback><Boom></Boom></div></div>',
          {
            err: sig(null),
          }
        )
      );

      expect(log.mock.calls.map(call => call[0])).toContain(
        '[ErrorBoundary] No boundary took the error from <boom>:'
      );
      expect(log.mock.calls.map(call => call[0])).not.toContain(
        '[ErrorBoundary] Captured sync render error in <boom>:'
      );
      expect(error.mock.calls.map(call => call[0])).toContain(
        '❌ Component <boom> crashed during render:'
      );
      log.mockRestore();
      error.mockRestore();
    });

    it(`${path}: says the outer boundary captured it`, () => {
      const log = vi.spyOn(console, 'log').mockImplementation(() => {});
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      mount(
        render(
          '<div @error="outer"><div @error="err"><i>ok</i><div @fallback><Boom></Boom></div></div><p @fallback>OUT</p></div>',
          { err: sig(null), outer: sig(null) }
        )
      );

      expect(log.mock.calls.map(call => call[0])).toContain(
        '[ErrorBoundary] Captured sync render error in <boom>:'
      );
      expect(error).not.toHaveBeenCalled();
      log.mockRestore();
      error.mockRestore();
    });
  }
});

describe('a boundary in slot content takes a crash a nested boundary passes out (BUG-219)', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const nested = [
    ['a component-owned boundary', '<Shf><Boom></Boom></Shf>'],
    [
      'an <ErrorBoundary>',
      '<ErrorBoundary><i>ebok</i><div slot="fallback"><Boom></Boom></div></ErrorBoundary>',
    ],
  ] as const;
  const receivers = [
    ['a slot', 'Layout'],
    ['renderChildren', 'Forward'],
    ['a slot in an <article>', 'Card'],
  ] as const;
  const outerFrames = [
    ['no outer frame', (t: string) => t],
    ["a component-owned boundary's fallback", (t: string) => `<Shf>${t}</Shf>`],
    [
      'a component @fallback',
      (t: string) =>
        `<div @error="top"><i>t</i><Card @fallback>${t}</Card></div>`,
    ],
  ] as const;
  const scopeOf = () => ({
    err: sig(null),
    n: sig(null),
    top: sig(null),
  });

  for (const [path, render] of [...paths, ['jit', parity.renderJit]] as const)
    for (const [outerKind, wrap] of outerFrames)
      for (const [receiverKind, R] of receivers)
        for (const [kind, inner] of nested)
          for (const ssr of [false, true])
            it(`${path}${ssr ? ' (static)' : ''}: ${kind} in ${receiverKind}, inside ${outerKind}`, () => {
              if (ssr)
                (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
              const scope = scopeOf();
              mount(
                render(
                  wrap(
                    `<div @error="err"><${R}><div @error="n">${inner}<p @fallback>N</p></div></${R}><p @fallback>E</p></div>`
                  ),
                  scope
                )
              );

              expect((scope.n() as Error | null)?.message).toBe('boom');
              expect(scope.err()).toBeNull();
              if (ssr) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
            });
});

describe('an <ErrorBoundary> in a slot, with a nested fallback crash in a branch (BUG-220)', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const branches = [
    ['@if', (t: string) => `<section @if="yes()">${t}</section>`],
    ['@for', (t: string) => `<section @for="x of xs()">${t}</section>`],
    [
      '@switch',
      (t: string) =>
        `<section @switch="k()"><div @case="'a'">${t}</div></section>`,
    ],
  ] as const;
  const crashes = [
    ['in a component slot', '<Card><Boom></Boom></Card>'],
    ['directly', '<Boom></Boom>'],
  ] as const;

  for (const [path, render] of [...paths, ['jit', parity.renderJit]] as const)
    for (const [branchKind, branch] of branches)
      for (const [crashKind, crash] of crashes)
        for (const ssr of [false, true])
          it(`${path}${ssr ? ' (static)' : ''}: ${branchKind}, crash ${crashKind}: the <ErrorBoundary> takes it, not the receiver's boundary`, () => {
            if (ssr)
              (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
            let taken: unknown = null;
            const scope = {
              n: sig(null),
              yes: sig(true),
              xs: sig([1]),
              k: sig('a'),
              ebh: sig((e: unknown) => (taken = e)),
            };
            mount(
              render(
                `<Guard><ErrorBoundary onError="ebh()">${branch(
                  `<div @error="n"><i>ok</i><div @fallback>${crash}</div></div>`
                )}<div slot="fallback">EF</div></ErrorBoundary></Guard>`,
                scope
              )
            );

            expect((taken as Error | null)?.message).toBe('boom');
            expect(scope.n()).toBeNull();
            if (ssr) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
          });
});

describe('crashes the review of bdde450c2 found', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
    portalErr.set(null);
    document.getElementById('portal-target')?.remove();
  });

  for (const [path, render] of [...paths, ['jit', parity.renderJit]] as const) {
    it(`${path} (static): a crash portaled out of a boundary that already shows an error is recorded`, () => {
      (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
      mount(
        render(
          '<div @error="portalErr"><PortalSetsError><div @if="yes()"><Boom></Boom></div></PortalSetsError><p @fallback>Outer fallback</p></div>',
          { portalErr: portalErr as Signal<unknown>, yes: sig(true) }
        )
      );

      expect(
        collectUnhandledSSRRenderCrashes().map(c => c.tag.toLowerCase())
      ).toEqual(['boom']);
    });

    for (const ssr of [false, true])
      it(`${path}${ssr ? ' (static)' : ''}: a crash passing a boundary in a receiver's fallback slot passes the receiver too`, () => {
        if (ssr) (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
        const scope: Scope = { outer: sig(null), inner: sig(null) };
        const host = mount(
          render(
            '<div @error="outer"><OwnFb><div @error="inner"><i>Inner healthy</i><p @fallback><Boom></Boom></p></div></OwnFb><p @fallback>Outer fallback</p></div>',
            scope
          )
        );

        expect((scope.outer() as Error | null)?.message).toBe('boom');
        expect(scope.inner()).toBeNull();
        expect(host.textContent).not.toContain('Inner healthy');
        if (ssr) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
      });
  }
});

describe('a boundary in a branch in fallback-side slot content (review round 8)', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__PITHY_SSR__;
    collectUnhandledSSRRenderCrashes();
  });

  const frames = [
    ["a component boundary's fallback slot", (t: string) => `<Shf>${t}</Shf>`],
    [
      'a component @fallback',
      (t: string) =>
        `<div @error="top"><i>t</i><Card @fallback>${t}</Card></div>`,
    ],
  ] as const;
  const branches = [
    ['@if', (t: string) => `<section @if="yes()">${t}</section>`],
    ['@for', (t: string) => `<section @for="x of xs()">${t}</section>`],
  ] as const;

  for (const [path, render] of [...paths, ['jit', parity.renderJit]] as const)
    for (const [frameKind, frame] of frames)
      for (const [branchKind, branch] of branches)
        for (const ssr of [false, true])
          it(`${path}${ssr ? ' (static)' : ''}: ${branchKind} in ${frameKind} — the outer boundary in the slot takes the crash`, () => {
            if (ssr)
              (globalThis as Record<string, unknown>).__PITHY_SSR__ = true;
            const scope: Scope = {
              b1: sig(null),
              b2: sig(null),
              top: sig(null),
              yes: sig(true),
              xs: sig([1]),
            };
            const host = mount(
              render(
                frame(
                  `<div @error="b1">${branch('<div @error="b2"><i>ok2</i><div @fallback><Boom></Boom></div></div>')}<p @fallback>F1</p></div>`
                ),
                scope
              )
            );

            expect((scope.b1() as Error | null)?.message).toBe('boom');
            expect(scope.b2()).toBeNull();
            expect(scope.top()).toBeNull();
            if (ssr) expect(collectUnhandledSSRRenderCrashes()).toEqual([]);
          });
});

describe('a branch crash while a portal moves a boundary under its own recorded child', () => {
  for (const [path, render] of paths)
    for (const active of [false, true])
      it(`${path}: reaches the boundary above both${active ? ', both showing errors' : ''}`, () => {
        const scope: Scope = {
          top: sig(null),
          outer: sig(null),
          inner: sig(null),
          on: sig(false),
        };
        mount(
          render(
            '<main @error="top"><Forward><div @error="outer"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Forward><p @fallback>Top</p></main>',
            scope
          )
        );
        const o = document.querySelector('[data-error="outer"]') as Element;
        const i = o.querySelector('[data-error="inner"]') as Element;
        if (active) {
          scope.outer.set(new Error('outer'));
          scope.inner.set(new Error('inner'));
        }
        document.body.append(i);
        (active ? i : (i.querySelector('p') as Element)).append(o);
        scope.on.set(true);
        document.body.append(o);

        expect((scope.top() as Error | null)?.message).toBe('boom');
        i.remove();
        o.remove();
      });
});

describe('a branch crash while a portal moves a wrapped boundary under its own recorded child', () => {
  for (const [path, render] of paths)
    for (const active of [false, true])
      it(`${path}: reaches the boundary above both${active ? ', both showing errors' : ''}`, () => {
        const scope: Scope = {
          top: sig(null),
          outer: sig(null),
          inner: sig(null),
          on: sig(false),
        };
        mount(
          render(
            '<main @error="top"><Forward><article><div @error="outer"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></article></Forward><p @fallback>Top</p></main>',
            scope
          )
        );
        const o = document.querySelector('[data-error="outer"]') as Element;
        const i = o.querySelector('[data-error="inner"]') as Element;
        if (active) {
          scope.outer.set(new Error('outer'));
          scope.inner.set(new Error('inner'));
        }
        document.body.append(i);
        (active ? i : (i.querySelector('p') as Element)).append(o);
        scope.on.set(true);
        document.body.append(o);

        expect((scope.top() as Error | null)?.message).toBe('boom');
        i.remove();
        o.remove();
      });
});

describe('a branch crash while a portal moves a wrapped boundary out of a fallback', () => {
  for (const [path, render] of paths)
    it(`${path}: passes the boundary whose fallback held the wrapper`, () => {
      const scope: Scope = {
        above: sig(null),
        top: sig(null),
        outer: sig(null),
        inner: sig(null),
        on: sig(false),
      };
      mount(
        render(
          '<main @error="above"><section @error="top"><i>healthy</i><aside @fallback><Forward><article><div @error="outer"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></article></Forward></aside></section><p @fallback>Above</p></main>',
          scope
        )
      );
      const o = document.querySelector('[data-error="outer"]') as Element;
      const i = o.querySelector('[data-error="inner"]') as Element;
      document.body.append(i);
      (i.querySelector('p') as Element).append(o);
      scope.on.set(true);

      expect((scope.above() as Error | null)?.message).toBe('boom');
      expect(scope.top()).toBeNull();
      i.remove();
    });
});

describe('a branch crash under a slot receiver whose recorded child a portal moved below it', () => {
  for (const [path, render] of paths)
    it(`${path}: reaches the receiver the DOM places it in`, () => {
      middleErr.set(null);
      const scope: Scope = {
        top: sig(null),
        outer: sig(null),
        inner: sig(null),
        on: sig(false),
      };
      mount(
        render(
          '<main @error="top"><Forward><div @error="outer"><MiddleReceiver><div @error="inner"><p @fallback><span @if="on()"><Boom></Boom></span></p></div></MiddleReceiver><p @fallback>outer</p></div></Forward><p @fallback>Top</p></main>',
          scope
        )
      );
      const o = document.querySelector('[data-error="outer"]') as Element;
      const m = o.querySelector('[data-error="middle"]') as Element;
      const i = m.querySelector('[data-error="inner"]') as Element;
      (document.querySelector('main') as Element).append(m);
      document.body.append(i);
      i.append(o);
      scope.on.set(true);

      expect(middleErr()?.message).toBe('boom');
      expect(scope.top()).toBeNull();
      i.remove();
    });
});

describe('a branch crash under two slot receivers whose recorded child a portal moved below them', () => {
  for (const [path, render] of paths)
    it(`${path}: reaches the nearer receiver the DOM places it in`, () => {
      middleErr.set(null);
      nearErr.set(null);
      const scope: Scope = {
        top: sig(null),
        outer: sig(null),
        inner: sig(null),
        on: sig(false),
      };
      mount(
        render(
          '<main @error="top"><Forward><div @error="outer"><MiddleReceiver><NearReceiver><div @error="inner"><p @fallback><span @if="on()"><Boom></Boom></span></p></div></NearReceiver></MiddleReceiver><p @fallback>outer</p></div></Forward><p @fallback>Top</p></main>',
          scope
        )
      );
      const o = document.querySelector('[data-error="outer"]') as Element;
      const m = o.querySelector('[data-error="middle"]') as Element;
      const n = m.querySelector('[data-error="near"]') as Element;
      const i = m.querySelector('[data-error="inner"]') as Element;
      (document.querySelector('main') as Element).append(m);
      document.body.append(n, i);
      i.append(o);
      scope.on.set(true);

      expect(nearErr()?.message).toBe('boom');
      expect(middleErr()).toBeNull();
      expect(scope.top()).toBeNull();
      n.remove();
      i.remove();
    });
});

describe('a branch crash whose receiver leads into a cycle a portal made above it', () => {
  for (const [path, render] of paths)
    it(`${path}: stays with the receiver`, () => {
      receiverAErr.set(null);
      const scope: Scope = {
        top: sig(null),
        b: sig(null),
        c: sig(null),
        d: sig(null),
        on: sig(false),
      };
      mount(
        render(
          '<main @error="top"><Forward><ReceiverA><div @error="b"><Forward><div @error="c"><Forward><div @error="d"><p @fallback>D</p></div></Forward><p @fallback>C</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></ReceiverA></Forward><aside>healthy</aside><p @fallback>Top</p></main>',
          scope
        )
      );
      const [A, B, C, D] = ['a', 'b', 'c', 'd'].map(
        k => document.querySelector(`[data-error="${k}"]`) as Element
      );
      document.body.append(B, C, D);
      C.append(A);
      D.append(C);
      scope.b.set(new Error('inner'));
      scope.on.set(true);

      expect(receiverAErr()?.message).toBe('boom');
      expect(scope.top()).toBeNull();
      D.remove();
    });
});

describe('a branch crash while portals move five boundaries into crossing recorded loops', () => {
  for (const [path, render] of paths)
    it(`${path}: reaches the boundary above all five`, () => {
      const scope: Scope = { top: sig(null), on: sig(false) };
      let tpl = '';
      for (let k = 5; k > 0; k--) {
        scope[`b${k}`] = sig(null);
        const fb =
          k === 5 ? '<span @if="on()"><Boom></Boom></span>' : String(k);
        tpl = `<Forward><div @error="b${k}">${tpl}<p @fallback>${fb}</p></div></Forward>`;
      }
      mount(
        render(`<main @error="top">${tpl}<p @fallback>Top</p></main>`, scope)
      );
      const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(
        k => document.querySelector(`[data-error="b${k}"]`) as Element
      );
      document.body.append(a, b, c, d, e);
      for (let k = 1; k <= 5; k++) scope[`b${k}`].set(new Error(`b${k}`));
      d.append(a);
      c.append(b);
      e.append(d);
      scope.on.set(true);

      expect((scope.top() as Error | null)?.message).toBe('boom');
      [a, b, c, d, e].forEach(el => el.remove());
    });
});

describe('a branch crash while portals move three boundaries into a recorded loop', () => {
  for (const [path, render] of paths)
    for (const active of [false, true])
      it(`${path}: reaches the boundary above all three${active ? ', all showing errors' : ''}`, () => {
        const scope: Scope = {
          top: sig(null),
          outer: sig(null),
          middle: sig(null),
          inner: sig(null),
          on: sig(false),
        };
        mount(
          render(
            '<main @error="top"><Forward><div @error="outer"><Forward><div @error="middle"><Forward><div @error="inner"><p @fallback>inner</p></div></Forward><p @fallback>middle</p></div></Forward><p @fallback><span @if="on()"><Boom></Boom></span></p></div></Forward><p @fallback>Top</p></main>',
            scope
          )
        );
        const o = document.querySelector('[data-error="outer"]') as Element;
        const m = o.querySelector('[data-error="middle"]') as Element;
        const i = m.querySelector('[data-error="inner"]') as Element;
        document.body.append(m, i);
        scope.middle.set(new Error('middle'));
        if (active) {
          scope.outer.set(new Error('outer'));
          scope.inner.set(new Error('inner'));
        }
        (active ? i : (i.querySelector('p') as Element)).append(o);
        scope.on.set(true);

        expect((scope.top() as Error | null)?.message).toBe('boom');
        i.remove();
        m.remove();
      });
});
