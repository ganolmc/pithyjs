import { describe, it, expect, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { onDestroy, readChildPayload, compileNodes } from '@pithyjs/core';
import { componentScopes } from '../src/compiler';
import { For } from '../src/structural/For';
import { createParity, mount, unmount, type Scope } from './helpers/aotParity';

const parity = createParity({});

const paths = {
  dev: parity.renderDev,
  build: parity.renderAot,
} as const;

const branches = [
  {
    name: 'a static @if branch',
    template: '<div><p @if="on()">static</p></div>',
    scope: () => ({ on: signal(false), n: signal(1) }),
    mountIt: (s: Scope) =>
      (s.on as ReturnType<typeof signal<boolean>>).set(true),
  },
  {
    name: 'a bound @if branch',
    template: '<div><p @if="on()">{{ n() }}</p></div>',
    scope: () => ({ on: signal(false), n: signal(1) }),
    mountIt: (s: Scope) =>
      (s.on as ReturnType<typeof signal<boolean>>).set(true),
  },
  {
    name: 'a static @for item',
    template: '<ul><li @for="x of xs()">row</li></ul>',
    scope: () => ({ xs: signal<string[]>([]) }),
    mountIt: (s: Scope) =>
      (s.xs as ReturnType<typeof signal<string[]>>).set(['a']),
  },
];

describe('onDestroy() stays with the component that registered it', () => {
  for (const [path, render] of Object.entries(paths)) {
    for (const branch of branches) {
      it(`${path}: ${branch.name} mounted before the component's template`, () => {
        const scope = branch.scope();
        const other = mount(render(branch.template, scope));

        const spy = vi.fn();
        onDestroy(spy);
        branch.mountIt(scope);
        const own = render('<i>own</i>', {});

        own.destroy();
        expect(spy).toHaveBeenCalledOnce();
        unmount(other);
        expect(spy).toHaveBeenCalledOnce();
      });
    }
  }
});

describe('an item a mounted <For> adds later', () => {
  const forParity = createParity({ For });
  const forPaths = {
    dev: (t: string, s: Scope) => forParity.renderDev(t, s, componentScopes),
    build: (t: string, s: Scope) => forParity.renderAot(t, s, componentScopes),
  } as const;

  for (const [path, render] of Object.entries(forPaths)) {
    for (const [kind, item] of [
      ['static', '<p>static</p>'],
      ['bound', '<p>{{ item() }}</p>'],
    ] as const) {
      it(`${path}: a ${kind} item leaves the callback with its owner`, () => {
        const xs = signal<string[]>([]);
        const other = mount(
          render(`<div><For list="xs">${item}</For></div>`, { xs })
        );

        const spy = vi.fn();
        onDestroy(spy);
        xs.set(['a']);
        const own = render('<i>own</i>', {});

        own.destroy();
        expect(spy).toHaveBeenCalledOnce();
        unmount(other);
        expect(spy).toHaveBeenCalledOnce();
      });
    }
  }
});

describe('a component that returns its children factory as its template', () => {
  const spy = vi.fn();
  const n = signal(1);

  function Box() {
    onDestroy(spy);
    const { factory, astNodes } = readChildPayload();
    const ctx = { n };
    return factory ? factory(ctx) : compileNodes(astNodes ?? [], ctx);
  }

  const boxParity = createParity({ Box });
  const scopes = { ...componentScopes, Box: { vars: [] } };
  const boxPaths = {
    dev: (t: string, s: Scope) => boxParity.renderDev(t, s, scopes),
    build: (t: string, s: Scope) => boxParity.renderAot(t, s, scopes),
  } as const;

  for (const [path, render] of Object.entries(boxPaths)) {
    for (const [kind, children] of [
      ['bound', '<p>{{ n() }}</p>'],
      ['static', '<p>x</p>'],
    ] as const) {
      it(`${path}: keeps its own callback with ${kind} children`, () => {
        spy.mockClear();
        const host = mount(render(`<div><Box>${children}</Box></div>`, { n }));

        unmount(host);
        expect(spy).toHaveBeenCalledOnce();
        render('<i>{{ n() }}</i>', { n }).destroy();
        expect(spy).toHaveBeenCalledOnce();
      });
    }
  }
});
