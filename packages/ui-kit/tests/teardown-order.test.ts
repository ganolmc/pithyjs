import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, onDestroy, renderChildren } from '@pithyjs/core';
import {
  createParity,
  mount,
  unmount,
  type Form,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

let destroyed: string[] = [];

function Card(props: Record<string, unknown>): Rendered {
  onDestroy(() => destroyed.push(String(props.title)));
  return html(
    '<article><slot></slot><footer><slot name="footer"></slot></footer></article>',
    {}
  );
}

/** Writes `props.write` from its cleanup, as a child may on teardown. */
function Writer(props: Record<string, unknown>): Rendered {
  onDestroy(() => {
    destroyed.push('writer');
    (props.write as () => void)();
  });
  return html('<b></b>', {});
}

function Wrap(): Rendered {
  return html('<article><slot></slot></article>', {});
}

/** Its own component comes before the slot content. */
function InnerFirst(): Rendered {
  return html('<article><Card title="\'inner\'" /><slot></slot></article>', {
    Card,
    __importedIdentifiers: new Set(['Card']),
  });
}

/** Returns its children as is: the AST path in dev. */
const Bare = () => renderChildren();

const { renderAot, renderDev } = createParity({
  Card,
  Writer,
  Wrap,
  Bare,
  InnerFirst,
});

// BUG-107: later siblings first, children before parents, on both paths.
const CASES: [string, () => Scope, string[]][] = [
  [
    `<div @if="on()"><Card title="'a'" /><Card title="'b'" /></div>`,
    () => ({ on: signal(true) }),
    ['b', 'a'],
  ],
  [
    `<div><p @switch="m()"><span @case="1"><Card title="'a'" /><Card title="'b'" /></span></p></div>`,
    () => ({ m: signal(1) }),
    ['b', 'a'],
  ],
  [
    `<div><i @for="u of users()"><Card title="u()" /></i></div>`,
    () => ({ users: signal(['one', 'two']) }),
    ['two', 'one'],
  ],
  [
    `<div><i @for="u of users()"><Card title="u()" /><Card title="u() + 'x'" /></i></div>`,
    () => ({ users: signal(['one', 'two']) }),
    ['twox', 'two', 'onex', 'one'],
  ],
  [
    `<Card title="'o'"><i @for="u of users()"><Card title="u()" /></i></Card>`,
    () => ({ users: signal(['one', 'two']) }),
    ['two', 'one', 'o'],
  ],
  [
    `<div><Card title="'a'" /><p @if="on()"><Card title="'b'" /></p><Card title="'c'" /></div>`,
    () => ({ on: signal(true) }),
    ['c', 'b', 'a'],
  ],
  [
    `<Card title="'o'"><Card title="'a'" /><small slot="footer"><Card title="u()" @for="u of users()" /></small></Card>`,
    () => ({ users: signal(['one', 'two']) }),
    ['two', 'one', 'a', 'o'],
  ],
  [`<InnerFirst><Card title="'a'" /></InnerFirst>`, () => ({}), ['a', 'inner']],
  [
    `<Bare><Card title="'a'" /><p @if="on()"><Card title="'b'" /></p><Card title="'c'" /></Bare>`,
    () => ({ on: signal(true) }),
    ['c', 'b', 'a'],
  ],
  // A cleanup that writes the block's own condition must not re-enter it.
  [
    `<div><Card title="'before'" /><p @if="on()"><Writer write="() => on.set(false)" /></p></div>`,
    () => ({ on: signal(true) }),
    ['writer', 'before'],
  ],
  [
    `<div><Card title="'before'" /><p @switch="m()"><span @case="1"><Writer write="() => m.set(2)" /></span><span @case="2"><Card title="'two'" /></span></p></div>`,
    () => ({ m: signal(1) }),
    ['writer', 'before'],
  ],
  [
    `<div><Card title="'before'" /><i @for="u of users()"><Writer write="() => users.set([])" /></i></div>`,
    () => ({ users: signal(['one']) }),
    ['writer', 'before'],
  ],
];

/** The cases with control flow, rendered on the server. */
const SSR_CASES = CASES.filter(([template]) =>
  /@(if|for|switch)=/.test(template)
);

describe.each(['tagged', 'call'] as Form[])('teardown order, %s form', form => {
  it.each(CASES)('%s', (template, scope, order) => {
    for (const render of [renderDev, renderAot]) {
      destroyed = [];
      unmount(mount(render(template, scope(), undefined, form)));
      expect(destroyed, render === renderDev ? 'dev' : 'build').toEqual(order);
    }
  });
});

describe.each(['tagged', 'call'] as Form[])(
  'teardown order under SSR, %s form',
  form => {
    it.each(SSR_CASES)('%s', (template, scope, order) => {
      const g = globalThis as Record<string, unknown>;
      const wasSSR = g.__PITHY_SSR__;
      g.__PITHY_SSR__ = true;
      try {
        for (const render of [renderDev, renderAot]) {
          destroyed = [];
          unmount(mount(render(template, scope(), undefined, form)));
          expect(destroyed, render === renderDev ? 'dev' : 'build').toEqual(
            order
          );
        }
      } finally {
        if (wasSSR === undefined) delete g.__PITHY_SSR__;
        else g.__PITHY_SSR__ = wasSSR;
      }
    });
  }
);

describe.each(['tagged', 'call'] as Form[])(
  'teardown order after a reorder, %s form',
  form => {
    it.each([
      `<div><i @for="u of users()" track="u"><Card title="u()" /></i></div>`,
      `<Wrap><i @for="u of users()" track="u"><Card title="u()" /></i></Wrap>`,
    ])('%s', template => {
      for (const render of [renderDev, renderAot]) {
        destroyed = [];
        const users = signal(['one', 'two']);
        const host = mount(render(template, { users }, undefined, form));
        users.set(['two', 'one']);
        unmount(host);
        expect(destroyed, render === renderDev ? 'dev' : 'build').toEqual([
          'one',
          'two',
        ]);
      }
    });
  }
);
