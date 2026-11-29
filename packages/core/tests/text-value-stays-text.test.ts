import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { parseHtml } from '../src/compile/parseHtml';
import { bindTextInterpolations } from '../src/compile/binds/bindTextInterpolations';

const VALUE = 'x{{ probe() }}y';

describe.each([
  ['dev', true],
  ['production', false],
])('a value containing {{ }} stays text — %s', (_, dev) => {
  let probe: ReturnType<typeof vi.fn>;
  let host: HTMLDivElement;

  function Echo(props: { text?: string }) {
    return html('<b>{{ text }}</b>', { text: props.text });
  }

  function Box() {
    return html('<div><slot></slot></div>', {});
  }

  function Written() {
    const f = document.createDocumentFragment();
    f.append(VALUE);
    return { el: f, destroy() {} };
  }

  const components = { Echo, Box, Written };

  function mount(template: string, ctx: Record<string, unknown> = {}) {
    const c = html(template, {
      probe,
      ...ctx,
      ...components,
      __importedIdentifiers: new Set(Object.keys(components)),
    });
    host.appendChild(c.el);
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

  it.each([
    ['an element child', '<p>{{ t }}</p>', VALUE],
    ['mixed text', '<p>hi {{ t }}!</p>', `hi ${VALUE}!`],
    ['two interpolations', '<p>{{ t }}{{ t }}</p>', VALUE + VALUE],
    ['loose text at the root', '{{ t }}', VALUE],
    ['loose mixed text at the root', 'hi {{ t }}', `hi ${VALUE}`],
    ['a nested element', '<ul><li><i>{{ t }}</i></li></ul>', VALUE],
    ['an @if branch', '<p @if="true">{{ t }}</p>', VALUE],
    ['loose text in an @if branch', '<div @if="true">{{ t }}</div>', VALUE],
    ['an @else branch', '<i @if="false"></i><p @else>{{ t }}</p>', VALUE],
    [
      'a @switch case',
      `<div @switch="'a'"><p @case="'a'">{{ t }}</p></div>`,
      VALUE,
    ],
    ['an @for row', '<p @for="r of [t]">{{ r() }}</p>', VALUE],
    [
      'a nested @for row',
      '<div @for="a of [[t]]"><p @for="r of a()">{{ r() }}</p></div>',
      VALUE,
    ],
    [
      'an @if inside an @for row',
      '<div @for="r of [t]"><p @if="true">{{ r() }}</p></div>',
      VALUE,
    ],
    ['projected slot content', '<Box>{{ t }}</Box>', VALUE],
    ['projected element content', '<Box><p>{{ t }}</p></Box>', VALUE],
    ['a component prop', '<Echo text="t"></Echo>', VALUE],
    ['a component that wrote text', '<div><Written></Written></div>', VALUE],
    ['a component in a slot', '<Box><Echo text="t"></Echo></Box>', VALUE],
    [
      'loose text beside a component',
      '{{ t }}<Echo text="t"></Echo>',
      VALUE + VALUE,
    ],
  ])('%s', (_name, template, shown) => {
    mount(template, { t: VALUE });

    expect(host.textContent).toBe(shown);
    expect(probe).not.toHaveBeenCalled();
  });

  it('a signal value, on first render and after an update', () => {
    const t = signal(VALUE);
    mount('<p>{{ t() }}</p>{{ t() }}', { t });
    expect(host.textContent).toBe(VALUE + VALUE);

    t.set('a{{ probe() }}b');

    expect(host.textContent).toBe('a{{ probe() }}ba{{ probe() }}b');
    expect(probe).not.toHaveBeenCalled();
  });

  it('a value that arrives when an @if branch mounts', () => {
    const open = signal(false);
    mount('<p @if="open()">{{ t }}</p>', { open, t: VALUE });

    open.set(true);

    expect(host.textContent).toBe(VALUE);
    expect(probe).not.toHaveBeenCalled();
  });

  it('a value that arrives when an @for row mounts', () => {
    const rows = signal<string[]>([]);
    mount('<p @for="r of rows()">{{ r() }}</p>', { rows });

    rows.set([VALUE]);

    expect(host.textContent).toBe(VALUE);
    expect(probe).not.toHaveBeenCalled();
  });

  it('text written into a template node before binding', () => {
    const ctx = { probe };
    const { fragment } = parseHtml('<p>{{ nothing }}</p>', '', ctx);
    fragment.querySelector('p')!.firstChild!.nodeValue = VALUE;
    host.appendChild(fragment);

    bindTextInterpolations(host, ctx, []);

    expect(host.textContent).toBe(VALUE);
    expect(probe).not.toHaveBeenCalled();
  });

  it('text an earlier interpolation writes into a later one', () => {
    const target = signal<Element | null>(null);
    const write = () => {
      target()!.firstChild!.nodeValue = VALUE;
      return '';
    };
    mount(
      '<div><i>{{ write() }}</i><p @ref="target">{{ original }}</p></div>',
      {
        target,
        write,
        original: 'template',
      }
    );

    expect(host.textContent).toBe(VALUE);
    expect(probe).not.toHaveBeenCalled();
  });

  it('still binds an expression written in the template', () => {
    mount('<p>{{ probe() }}</p>{{ probe() }}<Box>{{ probe() }}</Box>');

    expect(host.textContent).toBe('RANRANRAN');
  });

  it('still updates loose text after a parent pass walked it', () => {
    const n = signal(1);
    mount('<Box>{{ n() }}</Box>{{ n() }}', { n });

    n.set(2);

    expect(host.textContent).toBe('22');
  });
});
