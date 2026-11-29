import { describe, it, expect } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import {
  createParity,
  mount,
  unmount,
  type Rendered,
} from './helpers/aotParity';

// BUG-053: a binding written on a component tag reads the template that wrote
// the tag. Every child below defines the names the page uses, with other values.
const childScope = () => ({
  extra: 'CHILD',
  flag: false,
  c: 'blue',
  lbl: 'child',
  u: () => ({ on: false }),
  hit: () => clicks.push('child'),
});
const clicks: string[] = [];

const childParity = createParity({});
const LINK = '<a class="l" [class.own]="!flag" @click="hit()">x</a>';
const JitLink = (): Rendered => html(LINK, childScope());
const AotLink = (): Rendered => childParity.renderAot(LINK, childScope());

const outerParity = createParity({ JitLink });
/** Renders another component as its root, and forwards its own binding to it. */
const Outer = (): Rendered =>
  outerParity.renderAot('<JitLink [class.mid]="flag" @click="hit()" />', {
    flag: true,
    hit: () => clicks.push('outer'),
  });

/** A dev middle level, whose forwarded `@click` text the page does not write. */
const JitOuter = (): Rendered =>
  outerParity.renderJit('<JitLink @click="mid()" />', {
    mid: () => clicks.push('outer'),
  });

const pages = createParity({ JitLink, AotLink, Outer, JitOuter });
const PAGES = ['renderJit', 'renderAot'] as const;
// A build root carries no `__pithyCtx`, so AotLink rows passed before the fix
// too, except the same-text @click on a build page. They guard, not witness.
const CHILDREN = ['JitLink', 'AotLink'] as const;

const shapes: [
  name: string,
  attr: string,
  scope: () => Record<string, unknown>,
  check: (a: HTMLElement) => void,
][] = [
  [
    '[classes] reading a plain value',
    '[classes]="{ [extra]: true }"',
    () => ({ extra: 'outer' }),
    a => {
      expect(a.classList.contains('outer')).toBe(true);
      expect(a.classList.contains('CHILD')).toBe(false);
    },
  ],
  [
    '[class.x] reading a plain value',
    '[class.on]="flag"',
    () => ({ flag: true }),
    a => {
      expect(a.classList.contains('on')).toBe(true);
    },
  ],
  [
    '[class.x] reading a signal',
    '[class.on]="flag()"',
    () => ({ flag: signal(true) }),
    a => {
      expect(a.classList.contains('on')).toBe(true);
    },
  ],
  [
    '[style.x] reading a plain value',
    '[style.color]="c"',
    () => ({ c: 'red' }),
    a => {
      expect(a.style.color).toBe('red');
    },
  ],
  [
    '[attr] reading a plain value',
    '[aria-label]="lbl"',
    () => ({ lbl: 'outer' }),
    a => {
      expect(a.getAttribute('aria-label')).toBe('outer');
    },
  ],
  [
    '@click calling a function with a plain argument',
    '@click="hit(tag)"',
    () => ({ tag: 'T', hit: (t: string) => clicks.push(t) }),
    a => {
      clicks.length = 0;
      a.click();
      expect(clicks).toEqual(['child', 'T']);
    },
  ],
  [
    "@click with the same text as the child's own handler",
    '@click="hit()"',
    () => ({ hit: () => clicks.push('page') }),
    a => {
      clicks.length = 0;
      a.click();
      expect(clicks).toEqual(['child', 'page']);
    },
  ],
];

describe('a binding on a component tag reads the template that wrote it (BUG-053)', () => {
  for (const render of PAGES) {
    for (const child of CHILDREN) {
      describe(`${render} page, ${child}`, () => {
        it.each(shapes)('%s', (_name, attr, scope, check) => {
          const host = mount(
            pages[render](`<div><${child} ${attr} /></div>`, scope())
          );
          const a = host.querySelector<HTMLElement>('a')!;
          check(a);
          // The child's own binding on the same root still reads the child.
          expect(a.classList.contains('own')).toBe(true);
          unmount(host);
        });

        it('updates when the outer signal changes', () => {
          const flag = signal(true);
          const host = mount(
            pages[render](`<div><${child} [class.on]="flag()" /></div>`, {
              flag,
            })
          );
          const a = host.querySelector('a')!;
          expect(a.classList.contains('on')).toBe(true);
          flag.set(false);
          expect(a.classList.contains('on')).toBe(false);
          unmount(host);
        });

        it('reads the loop row of an @for item', () => {
          const host = mount(
            pages[render](
              `<ul><li @for="u of us()"><${child} [class.on]="u().on" /></li></ul>`,
              { us: signal([{ on: true }, { on: false }]) }
            )
          );
          const links = [...host.querySelectorAll('a')];
          expect(links.map(a => a.classList.contains('on'))).toEqual([
            true,
            false,
          ]);
          unmount(host);
        });
      });
    }

    it(`${render} page: each level of a nested root reads its own template`, () => {
      const host = mount(
        pages[render]('<div><Outer [class.top]="top" @click="hit()" /></div>', {
          flag: false,
          top: true,
          hit: () => clicks.push('page'),
        })
      );
      const a = host.querySelector('a')!;
      expect(a.classList.contains('top')).toBe(true);
      expect(a.classList.contains('mid')).toBe(true);
      expect(a.classList.contains('own')).toBe(true);
      clicks.length = 0;
      a.click();
      expect(clicks).toEqual(['child', 'outer', 'page']);
      unmount(host);
    });

    it(`${render} page: an inner level's forwarded @click is not rebound by the page`, () => {
      const host = mount(
        pages[render]('<div><JitOuter [class.top]="top" /></div>', {
          top: true,
        })
      );
      const a = host.querySelector('a')!;
      expect(a.classList.contains('top')).toBe(true);
      clicks.length = 0;
      a.click();
      expect(clicks).toEqual(['child', 'outer']);
      unmount(host);
    });
  }
});

// BUG-138: a build forwarded only onto an HTMLElement root.
describe('a component that returns a bare SVG element', () => {
  const Ico = (): Rendered => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('class', 's');
    return { el, destroy() {} };
  };
  const svgPages = createParity({ Ico });

  it.each(PAGES)('%s page forwards the tag onto it', render => {
    const host = mount(
      svgPages[render](
        '<div><Ico class="extra" data-x="1" [class.on]="flag" /></div>',
        { flag: true }
      )
    );
    const svg = host.querySelector('svg')!;
    expect([...svg.classList]).toEqual(['s', 'extra', 'on']);
    expect(svg.getAttribute('data-x')).toBe('1');
    unmount(host);
  });
});

// Two tags in one template forwarding onto one root are two bindings.
describe('a slot-only wrapper around a component, both with the same @click', () => {
  const Inner = (): Rendered => html('<button>x</button>', {});
  const wrapperParity = createParity({});
  const JitWrapper = (): Rendered => html('<slot></slot>', {});
  const AotWrapper = (): Rendered =>
    wrapperParity.renderAot('<slot></slot>', {});
  const slotPages = createParity({ Inner, JitWrapper, AotWrapper });

  for (const render of PAGES) {
    it.each(['JitWrapper', 'AotWrapper'])(`${render} page, %s`, wrapper => {
      const host = mount(
        slotPages[render](
          `<div><${wrapper} @click="hit()"><Inner @click="hit()" /></${wrapper}></div>`,
          { hit: () => clicks.push('page') }
        )
      );
      clicks.length = 0;
      host.querySelector('button')!.click();
      expect(clicks).toEqual(['page', 'page']);
      unmount(host);
    });
  }
});
