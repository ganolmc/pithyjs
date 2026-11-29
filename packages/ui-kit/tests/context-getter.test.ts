import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';
import { __applyBindings } from '../../core/src/runtime/applyBindings';
import { htmlTransformPlugin } from '../../vitePlugins/src/htmlTransform/htmlTransform';
import {
  loadModule,
  mount,
  normalize,
  type Rendered,
} from './helpers/aotParity';

type TransformPlugin = {
  configResolved: (config: { command: string }) => void;
  transform: (code: string, id: string) => { code: string } | undefined;
};

function load(body: string, aot: boolean) {
  const plugin = htmlTransformPlugin({ aot }) as unknown as TransformPlugin;
  plugin.configResolved({ command: 'build' });
  const source = `import { html } from '@pithyjs/core';\nexport default function render(c) {\n${body}\n}`;
  const { code } = plugin.transform(source, '/getter/component.ts')!;
  expect(/\bhtml\s*[`(]/.test(code), 'compiled in a build').toBe(!aot);
  return loadModule<(c: () => number) => Rendered>(code, {
    html,
    __applyBindings,
  });
}

// BUG-056: a spread of the context read the getter once.
describe.each([
  ['dev', false],
  ['build', true],
] as const)('a getter in a call-form html() context, %s', (_side, aot) => {
  it('stays live', () => {
    const c = signal(1);
    const render = load(
      `return html("<p>{{ count }}</p>", { get count() { return c(); } });`,
      aot
    );
    const host = mount(render(c));
    c.set(2);
    expect(normalize(host)).toBe('<p>2</p>');
  });

  it('stays live in a component, where the parent context is merged in', () => {
    const c = signal(1);
    const render = load(
      `function Child() { return html("<i>{{ count }}</i>", { get count() { return c(); } }); }
return html("<div><Child /></div>", { Child, __importedIdentifiers: new Set(["Child"]) });`,
      aot
    );
    const host = mount(render(c));
    c.set(2);
    expect(normalize(host)).toBe('<div><i>2</i></div>');
  });

  it("keeps the getter's receiver", () => {
    const c = signal(1);
    const render = load(
      `return html("<p>{{ count }}</p>", { __proto__: { read() { return c(); } }, get count() { return this.read(); } });`,
      aot
    );
    const host = mount(render(c));
    expect(normalize(host)).toBe('<p>1</p>');
    c.set(2);
    expect(normalize(host)).toBe('<p>2</p>');
  });

  it("keeps the getter's receiver in a component", () => {
    const c = signal(1);
    const render = load(
      `function Child() { return html("<i>{{ count }}</i>", { __proto__: { read() { return c(); } }, get count() { return this.read(); } }); }
return html("<div><Child /></div>", { Child, __importedIdentifiers: new Set(["Child"]) });`,
      aot
    );
    const host = mount(render(c));
    c.set(2);
    expect(normalize(host)).toBe('<div><i>2</i></div>');
  });
});

// Reads go through the source, so a Proxy's `get` trap still applies.
describe('a Proxy context', () => {
  it.each([
    ['a data property', { count: 0 }],
    [
      'a getter',
      {
        get count() {
          return 0;
        },
      },
    ],
    [
      'a getter and setter',
      {
        get count() {
          return 0;
        },
        set count(_v: number) {},
      },
    ],
    [
      'a setter only',
      Object.defineProperty({}, 'count', {
        set() {},
        enumerable: true,
        configurable: true,
      }),
    ],
  ])('is read through its get trap, on %s', (_name, target) => {
    const n = signal(1);
    const context = new Proxy(target as Record<string, unknown>, {
      get: (t, key, receiver) =>
        key === 'count' ? n() : Reflect.get(t, key, receiver),
    });
    const host = mount(html('<p>{{ count }}</p>', context));
    expect(normalize(host)).toBe('<p>1</p>');
  });
});
