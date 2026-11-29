import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { lazy } from '../src/runtime/lazy';

const VALUE = 'probe()';
const ATTRS = [
  'data-on-click',
  'data-classes',
  'data-bind-title',
  'data-class-toggle-x',
  'data-style-color',
];

describe.each([
  ['dev', true],
  ['production', false],
])('a directive attribute a template did not write — %s', (_, dev) => {
  let probe: ReturnType<typeof vi.fn>;
  let host: HTMLDivElement;

  function Box() {
    return html('<div><slot></slot></div>', {});
  }

  function Plain() {
    return html('<em>x</em>', { t: VALUE });
  }

  function mount(template: string, ctx: Record<string, unknown> = {}) {
    const components = { Box, Plain, ...ctx };
    const c = html(template, {
      probe,
      ...components,
      __importedIdentifiers: new Set(['Box', 'Plain', 'Written']),
    });
    host.appendChild(c.el);
    host.querySelectorAll('*').forEach(el => (el as HTMLElement).click());
    return c;
  }

  beforeEach(() => {
    vi.stubEnv('DEV', dev);
    probe = vi.fn(() => 'RAN');
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    vi.unstubAllEnvs();
  });

  describe.each(ATTRS)('%s', attr => {
    it.each([
      ['in an @if branch', `<div @if="true"><p [${attr}]="t"></p></div>`],
      ['in an @for row', `<div @for="r of [1]"><p [${attr}]="t"></p></div>`],
      ['in a slot', `<Box><p [${attr}]="t"></p></Box>`],
      [
        'on a component tag',
        `<div @if="true"><Plain [${attr}]="t"></Plain></div>`,
      ],
    ])('bound %s stays data', (_where, template) => {
      mount(template, { t: VALUE });

      expect(host.querySelector(`[${attr}]`)?.getAttribute(attr)).toBe(VALUE);
      expect(probe).not.toHaveBeenCalled();
    });

    it.each([
      ['in an element', '<div><Written></Written></div>'],
      ['in a slot', '<Box><Written></Written></Box>'],
      ['in an @if branch', '<div @if="true"><Written></Written></div>'],
    ])('set by a component %s stays data', (_where, template) => {
      const Written = () => {
        const b = document.createElement('b');
        b.setAttribute(attr, VALUE);
        return { el: b, destroy() {} };
      };
      mount(template, { Written });

      expect(probe).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['@click', '@click="own()"', 'data-on-click'],
    ['[classes]', `[classes]="'a'"`, 'data-classes'],
    ['[title]', `[title]="'a'"`, 'data-bind-title'],
    ['[class.x]', `[class.x]="true"`, 'data-class-toggle-x'],
    ['[style.color]', `[style.color]="'red'"`, 'data-style-color'],
  ])('a write cannot replace a declared %s', (_name, directive, attr) => {
    mount(`<div @if="true"><p ${directive} [${attr}]="t"></p></div>`, {
      t: VALUE,
      own: () => {},
    });

    expect(probe).not.toHaveBeenCalled();
  });

  describe('on a @defer element', () => {
    const handle = () => lazy(() => Promise.resolve({ default: Plain }));

    it.each([
      ['data-load', `@defer="visible" [data-load]="t"`],
      ['data-load over @load', `@defer="visible" @load="h" [data-load]="t"`],
      ['data-placeholder', `@defer="visible" @load="h" [data-placeholder]="t"`],
      [
        'data-placeholder over @placeholder',
        `@defer="visible" @load="h" @placeholder="'p'" [data-placeholder]="t"`,
      ],
      ['data-when', `@defer="when" @load="h" [data-when]="t"`],
      [
        'data-when over @when',
        `@defer="when" @load="h" @when="false" [data-when]="t"`,
      ],
    ])('%s stays data', async (_name, directives) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mount(`<div @if="true"><p ${directives}></p></div>`, {
        t: VALUE,
        h: handle(),
      });
      await new Promise(resolve => setTimeout(resolve));

      expect(probe).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('a written data-defer-timeout sets no timeout', async () => {
      const timers = vi.spyOn(globalThis, 'setTimeout');
      mount(
        `<p @defer="when" @load="h" @when="on()" [data-defer-timeout]="t"></p>`,
        { t: '7777', h: handle(), on: () => true }
      );
      await new Promise(resolve => setTimeout(resolve));
      const delays = timers.mock.calls.map(call => call[1]);
      timers.mockRestore();

      expect(delays).not.toContain(7777);
    });

    it('still reads what a template wrote', async () => {
      const load = vi.fn(() => Promise.resolve({ default: Plain }));
      mount(`<p @defer="when" @load="h" @when="on()"></p>`, {
        h: lazy(load),
        on: () => true,
      });
      await new Promise(resolve => setTimeout(resolve));

      expect(load).toHaveBeenCalled();
    });
  });

  describe('a bound attribute on a component tag the receiver left raw', () => {
    function Foo(props: { title?: string }) {
      return html('<i>{{ title }}</i>', { title: props.title });
    }

    function Collides() {
      return html('<div><slot></slot></div>', { foo: 'local' });
    }

    function render(template: string) {
      const c = html(template, {
        t: VALUE,
        probe,
        Foo,
        Collides,
        Box,
        Lazy: { default: Foo },
        __importedIdentifiers: new Set(['Foo', 'Collides', 'Box', 'Lazy']),
      });
      host.appendChild(c.el);
    }

    it.each([
      ['a name collision', '<Collides><Foo [title]="t"></Foo></Collides>'],
      ['an object default', '<Box><Lazy [title]="t"></Lazy></Box>'],
    ])('never becomes a prop, with %s', (_name, inner) => {
      render(`<div @if="true">${inner}</div>`);
      render(`<div @switch="'a'"><div @case="'a'">${inner}</div></div>`);

      expect(host.textContent).not.toContain('RAN');
      expect(probe).not.toHaveBeenCalled();
    });

    it.each(['data-classes', 'data-on-click', 'data-bind-title'])(
      'never becomes a forwarded %s',
      attr => {
        render(
          `<div @if="true"><Collides><Foo [${attr}]="t"></Foo></Collides></div>`
        );
        host.querySelectorAll('*').forEach(el => (el as HTMLElement).click());

        expect(probe).not.toHaveBeenCalled();
      }
    );

    it('a prop the template wrote still reaches it', () => {
      render(
        `<div @if="true"><Collides><Foo title="'x'"></Foo></Collides></div>`
      );

      expect(host.textContent).toBe('x');
    });
  });

  describe('a lookup directive', () => {
    const count = () => signal<unknown>(0);

    it('[data-ref] selects no context entry', () => {
      const target = count();
      mount(`<div @if="true"><input [data-ref]="t"></div>`, {
        t: 'target',
        target,
      });

      expect(target()).toBe(0);
    });

    it('[data-bind] selects no context entry', () => {
      const target = count();
      mount(`<div @if="true"><input [data-bind]="t"></div>`, {
        t: 'target',
        target,
      });
      const input = host.querySelector('input')!;
      input.value = 'typed';
      input.dispatchEvent(new Event('input'));

      expect(target()).toBe(0);
    });

    it('[data-error] looks up no boundary signal', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mount(`<div @if="true"><p [data-error]="t"></p></div>`, { t: 'missing' });
      const looked = warn.mock.calls.some(c =>
        String(c[0]).includes('missing')
      );
      warn.mockRestore();

      expect(looked).toBe(false);
    });

    it('still reads what a template wrote', () => {
      const target = count();
      mount('<input @ref="target">', { target });

      expect(target()).toBe(host.querySelector('input'));
    });
  });

  it('still binds what a template wrote, on an element and forwarded', () => {
    const own = vi.fn();
    mount(
      `<div @if="true">
        <p data-testid="p" @click="own()" [title]="'t'" [class.a]="true" [classes]="'b'" [style.color]="'red'"></p>
        <Box><Plain data-testid="c" @click="own()" [title]="'t'" [class.a]="true" [classes]="'b'" [style.color]="'red'"></Plain></Box>
      </div>`,
      { own }
    );

    expect(own).toHaveBeenCalledTimes(2);
    for (const id of ['p', 'c']) {
      const el = host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      expect(el.title).toBe('t');
      expect(el.className).toBe('a b');
      expect(el.style.color).toBe('red');
    }
  });

  it('still binds a static directive attribute written in a template', () => {
    const own = vi.fn();
    mount('<p data-on-click="own()"></p>', { own });

    expect(own).toHaveBeenCalledTimes(1);
  });
});
