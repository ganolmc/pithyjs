import { describe, it, expect, vi } from 'vitest';

import { signal } from '@pithyjs/signals';
import { html, readChildPayload } from '@pithyjs/core';
import { For } from '../src/structural/For';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import { Text } from '../src/atoms/content/text/Text';
import { componentScopes } from '../src/compiler';
import {
  createParity,
  mount,
  texts,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

function Boom(): Rendered {
  throw new Error('boom');
}

let onPeek: () => void = () => {};

function Peek(): Rendered {
  onPeek();
  return { el: document.createDocumentFragment(), destroy: () => {} };
}

let wrapItems = signal<string[]>([]);

function Wrap(): Rendered {
  return html(
    '<ul><For list="items"><li class="row">{{ item() }}</li></For></ul>',
    { items: wrapItems, For, __importedIdentifiers: new Set(['For']) }
  );
}

const { transform, renderAot, renderJit } = createParity({
  For,
  ErrorBoundary,
  Text,
  Boom,
  Peek,
  Wrap,
});

const PATHS = [
  ['JIT', renderJit],
  ['AOT', renderAot],
] as const;

describe.each(PATHS)('structural components — %s', (_path, render) => {
  it('<For> renders one copy of its children per item', () => {
    const items = signal(['a', 'b', 'c']);
    const host = mount(
      render(
        `<ul><For list="items"><li>{{ index() }}:{{ item() }}</li></For></ul>`,
        {
          items,
        }
      )
    );

    expect(texts(host, 'li')).toEqual(['0:a', '1:b', '2:c']);
  });

  it('<For> follows the list', async () => {
    const items = signal(['a', 'b']);
    const host = mount(
      render(`<ul><For list="items"><li>{{ item() }}</li></For></ul>`, {
        items,
      })
    );

    items.set(['a', 'b', 'c']);
    await Promise.resolve();
    expect(texts(host, 'li')).toEqual(['a', 'b', 'c']);

    items.set([]);
    await Promise.resolve();
    expect(texts(host, 'li')).toEqual([]);
  });

  it('<For trackBy> moves a keyed item instead of rebuilding it', async () => {
    const items = signal([
      { id: 1, name: 'one' },
      { id: 2, name: 'two' },
      { id: 3, name: 'three' },
    ]);
    const host = mount(
      render(
        `<ul><For list="items" trackBy="'id'"><li>{{ item().name }}</li></For></ul>`,
        { items }
      )
    );
    const first = host.querySelector('li');

    items.set([...items()].reverse());
    await Promise.resolve();

    expect(texts(host, 'li')).toEqual(['three', 'two', 'one']);
    expect(host.querySelector('li:last-of-type')).toBe(first);
  });

  it('<For> binds events and aliases inside each item', () => {
    const picked: string[] = [];
    const items = signal(['x', 'y']);
    const host = mount(
      render(
        `<For list="items" as="'letter'"><button @click="pick(letter())">{{ letter() }}</button></For>`,
        { items, pick: (value: string) => picked.push(value) }
      )
    );

    host.querySelectorAll('button')[1].click();
    expect(picked).toEqual(['y']);
  });

  it('nested <For> reads both loops', () => {
    const groups = signal([
      { name: 'g1', members: ['a', 'b'] },
      { name: 'g2', members: ['c'] },
    ]);
    const host = mount(
      render(
        `<For list="groups" as="'group'"><For list="group().members" as="'member'" allowShadow="true"><i>{{ group().name }}/{{ member() }}</i></For></For>`,
        { groups }
      )
    );

    expect(texts(host, 'i')).toEqual(['g1/a', 'g1/b', 'g2/c']);
  });

  it('@if inside <For> reads the loop variable and index', async () => {
    const items = signal([{ id: 'a' }, { id: 'b' }]);
    const host = mount(
      render(
        `<ul><For list="items" trackBy="'id'"><li @if="index() === 0">first {{ item().id }}</li><li @else>other {{ item().id }}</li></For></ul>`,
        { items }
      )
    );
    expect(texts(host, 'li')).toEqual(['first a', 'other b']);

    items.set([{ id: 'b' }, { id: 'a' }, { id: 'c' }]);
    await Promise.resolve();
    expect(texts(host, 'li')).toEqual(['first b', 'other a', 'other c']);
  });

  it('@if inside <For> follows a kept item whose value changes', async () => {
    const items = signal([{ id: 'a', on: true }]);
    const host = mount(
      render(
        `<ul><For list="items" trackBy="'id'"><li @if="item().on">on</li><li @else>off</li></For></ul>`,
        { items }
      )
    );
    expect(texts(host, 'li')).toEqual(['on']);

    items.set([{ id: 'a', on: false }]);
    await Promise.resolve();
    expect(texts(host, 'li')).toEqual(['off']);
  });

  it('@if on a component tag inside nested <For> reads both loops', () => {
    const groups = signal([{ id: 'g', kids: [{ k: 'x' }, { k: 'y' }] }]);
    const host = mount(
      render(
        `<div><For list="groups" trackBy="'id'"><For list="item().kids" as="'kid'" trackBy="'k'" allowShadow="true"><Text @if="kid().k === 'x'">X</Text><Text @else-if="kid().k === 'y'">Y{{ item().id }}</Text></For></For></div>`,
        { groups }
      )
    );
    expect(host.textContent).toBe('XYg');
  });

  it('destroying the template removes every item', () => {
    const items = signal(['a', 'b']);
    const rendered = render(
      `<ul><For list="items"><li>{{ item() }}</li></For></ul>`,
      { items }
    );
    const host = document.createElement('div');
    host.appendChild(rendered.el);

    rendered.destroy();
    expect(texts(host, 'li')).toEqual([]);
  });

  it('<For> binds text that is a direct child', async () => {
    const items = signal(['a', 'b']);
    const host = mount(
      render(
        `<div><For list="items">{{ item() }}|<b>{{ index() }}</b>;</For></div>`,
        { items }
      )
    );

    expect(host.textContent).toBe('a|0;b|1;');

    items.set(['c']);
    await Promise.resolve();
    expect(host.textContent).toBe('c|0;');
  });

  it('<ErrorBoundary> binds text that is a direct child', async () => {
    const label = signal('one');
    const host = mount(
      render(
        `<ErrorBoundary>hi {{ label() }}<p>{{ label() }}</p></ErrorBoundary>`,
        {
          label,
        }
      )
    );
    const content = () =>
      Array.from(host.querySelector('[data-error]')?.childNodes ?? [])
        .filter(
          node =>
            node.nodeType !== Node.COMMENT_NODE &&
            !(node as Element).hasAttribute?.('data-fallback')
        )
        .map(node => node.textContent)
        .join('');

    expect(content()).toBe('hi oneone');

    label.set('two');
    await Promise.resolve();
    expect(content()).toBe('hi twotwo');
  });

  it('<ErrorBoundary> keeps the fallback bound when direct text sits beside a throwing child', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const host = mount(
        render(
          `<ErrorBoundary>{{ a() }}<Boom></Boom><em slot="fallback">[{{ error() ? error().message : '' }}]</em></ErrorBoundary>`,
          { a: signal('AAA') }
        )
      );
      await Promise.resolve();

      expect(host.querySelector('[data-fallback] em')?.textContent).toBe(
        '[boom]'
      );
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('<For> binds several direct text children around an element', () => {
    const host = mount(
      render(
        `<div><For list="items">{{ index() }}:<b>{{ item() }}</b>/{{ count() }};</For></div>`,
        { items: signal(['a', 'b']) }
      )
    );

    expect(host.textContent).toBe('0:a/2;1:b/2;');
  });

  it('<ErrorBoundary> routes a conditional fallback child to the fallback', async () => {
    const detailed = signal(true);
    const host = mount(
      render(
        `<ErrorBoundary><p>ok</p><em @if="detailed()" slot="fallback">long</em><i @else slot="fallback">short</i></ErrorBoundary>`,
        { detailed }
      )
    );
    const root = host.querySelector('[data-error]');
    const fallback = host.querySelector('[data-fallback]');

    expect(fallback?.textContent).toBe('long');
    expect(fallback?.querySelector('[slot]')).toBeNull();
    expect(
      Array.from(root?.children ?? []).map(child => child.tagName)
    ).toEqual(['P', 'DIV']);

    detailed.set(false);
    await Promise.resolve();
    expect(fallback?.textContent).toBe('short');
  });

  it('<ErrorBoundary> routes a repeated fallback child to the fallback', () => {
    const host = mount(
      render(
        `<ErrorBoundary><p>ok</p><em @for="hint of hints()" slot="fallback">{{ hint() }}</em></ErrorBoundary>`,
        { hints: signal(['x', 'y']) }
      )
    );

    expect(host.querySelector('[data-fallback]')?.textContent).toBe('xy');
    expect(texts(host, '[data-error] > em')).toEqual([]);
  });

  it('<ErrorBoundary> shows its children while nothing throws', () => {
    const host = mount(
      render(
        `<ErrorBoundary><p>{{ label }}</p><em slot="fallback">failed</em></ErrorBoundary>`,
        { label: 'fine' }
      )
    );

    expect(texts(host, 'p')).toEqual(['fine']);
    const fallback = host.querySelector<HTMLElement>('[data-fallback]');
    expect(fallback?.style.display).toBe('none');
    expect(fallback?.querySelector('em')?.hasAttribute('slot')).toBe(false);
  });

  it('<ErrorBoundary> swaps to the fallback when a child component throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const caught: Error[] = [];
    try {
      const host = mount(
        render(
          `<ErrorBoundary onError="onError"><Boom></Boom><em slot="fallback">caught {{ error() ? error().message : '' }}</em></ErrorBoundary>`,
          { onError: (err: Error) => caught.push(err) }
        )
      );
      await Promise.resolve();

      const fallback = host.querySelector<HTMLElement>('[data-fallback]');
      expect(fallback?.style.display).not.toBe('none');
      expect(fallback?.textContent?.trim()).toBe('caught boom');
      expect(caught.map(err => err.message)).toEqual(['boom']);
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('<ErrorBoundary> without a fallback slot falls back to the default text', () => {
    const host = mount(render(`<ErrorBoundary><p>ok</p></ErrorBoundary>`, {}));

    expect(host.querySelector('[data-fallback]')?.textContent).toBe(
      'Something went wrong.'
    );
  });
});

describe('structural components — AOT without componentScopes', () => {
  it.each([
    ['For', `<For list="items"><li>x</li></For>`],
    ['ErrorBoundary', `<ErrorBoundary><p>x</p></ErrorBoundary>`],
  ])('<%s> fails loudly instead of rendering nothing', (tag, template) => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const host = mount(
        renderAot(`<div>${template}</div>`, { items: signal(['a']) }, null)
      );

      expect(errorSpy).toHaveBeenCalledWith(
        `[AOT] Component <${tag}> crashed:`,
        expect.objectContaining({
          message: expect.stringContaining('componentScopes'),
        })
      );
      expect(host.querySelector(tag.toLowerCase())).not.toBeNull();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe('structural components — an AOT template inside a JIT-bound component', () => {
  const renderInJitParent = (template: string, scope: Scope) => {
    function Panel(): Rendered {
      return renderAot(template, scope);
    }
    return mount(
      html(
        '<section><Panel><span class="projected">PROJECTED</span></Panel></section>',
        { Panel, __importedIdentifiers: new Set(['Panel']) }
      )
    );
  };

  it("<For> repeats its own children, not the JIT parent's", () => {
    const host = renderInJitParent(
      `<ul><For list="items"><li class="row">{{ item() }}</li></For></ul>`,
      { items: signal(['a', 'b']) }
    );

    expect(texts(host, 'li.row')).toEqual(['a', 'b']);
    expect(host.querySelectorAll('ul .projected')).toHaveLength(0);
  });

  it("<ErrorBoundary> wraps its own children, not the JIT parent's", () => {
    const host = renderInJitParent(
      `<div><ErrorBoundary><p class="own">own</p></ErrorBoundary></div>`,
      {}
    );

    expect(texts(host, '[data-error] p.own')).toEqual(['own']);
    expect(host.querySelectorAll('[data-error] .projected')).toHaveLength(0);
  });

  it('a component bound by AOT sees no AST children from the JIT parent', () => {
    let seen: unknown = 'unset';
    onPeek = () => {
      seen = readChildPayload().astNodes;
    };
    try {
      renderInJitParent(`<div><Peek></Peek></div>`, {});
      expect(seen).toBeUndefined();
    } finally {
      onPeek = () => {};
    }
  });
});

describe('structural components — call-form html() in a build', () => {
  it('compiles <For> children to a sub-factory', () => {
    const code = transform(
      `<ul><For list="items"><li>{{ item() }}</li></For></ul>`,
      ['items'],
      componentScopes,
      'call'
    );

    expect(code).toContain('_tpl_');
    expect(code).not.toMatch(/\bhtml\(/);
  });

  it('<For> renders and updates', () => {
    const items = signal(['a', 'b']);
    const host = mount(
      renderAot(
        `<ul><For list="items"><li>{{ item() }}</li></For></ul>`,
        { items },
        componentScopes,
        'call'
      )
    );

    expect(texts(host, 'li')).toEqual(['a', 'b']);
    items.set(['c']);
    expect(texts(host, 'li')).toEqual(['c']);
  });

  it('<ErrorBoundary> swaps to its fallback when a child throws', () => {
    const host = mount(
      renderAot(
        `<div><ErrorBoundary><Boom></Boom><em slot="fallback">fb</em></ErrorBoundary></div>`,
        {},
        componentScopes,
        'call'
      )
    );

    expect(texts(host, '[data-fallback] em')).toEqual(['fb']);
  });
});

describe('structural components — a JIT template rendered by an AOT-bound template component', () => {
  it("<For> repeats its own children, not the wrapper's", () => {
    wrapItems = signal(['a', 'b']);
    const host = mount(
      renderAot(
        `<div><Wrap><b class="wrapkid">K</b></Wrap></div>`,
        {},
        {
          ...componentScopes,
          Wrap: { vars: [] },
        }
      )
    );

    expect(texts(host, 'li.row')).toEqual(['a', 'b']);
    expect(host.querySelectorAll('ul .wrapkid')).toHaveLength(0);
  });
});
