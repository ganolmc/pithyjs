import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';
import { __applyBindings } from '../../core/src/runtime/applyBindings';
import {
  createParity,
  loadModule,
  mount,
  type Rendered,
  type Scope,
} from './helpers/aotParity';

const parity = createParity({});

const paths: Array<[string, (template: string, scope: Scope) => Rendered]> = [
  ['runtime', parity.renderJit],
  ['dev', parity.renderDev],
  ['build', parity.renderAot],
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(paths)('a bound boolean (%s)', (_, render) => {
  it('writes "true" and "false" into an aria attribute', () => {
    const open = signal(false);
    const host = mount(
      render('<div><button [aria-expanded]="open()">x</button></div>', { open })
    );
    const button = host.querySelector('button')!;

    expect(button.getAttribute('aria-expanded')).toBe('false');
    open.set(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    open.set(false);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('writes "false" into contenteditable, draggable and spellcheck', () => {
    const on = signal(false);
    const host = mount(
      render(
        '<div><p [contenteditable]="on()" [draggable]="on()" [spellcheck]="on()">x</p></div>',
        { on }
      )
    );
    const p = host.querySelector('p')!;

    for (const name of ['contenteditable', 'draggable', 'spellcheck']) {
      expect(p.getAttribute(name)).toBe('false');
    }
    on.set(true);
    for (const name of ['contenteditable', 'draggable', 'spellcheck']) {
      expect(p.getAttribute(name)).toBe('true');
    }
  });

  it('still toggles presence on a boolean attribute', () => {
    const shut = signal(false);
    const host = mount(
      render('<div><p [hidden]="shut()">x</p></div>', { shut })
    );
    const p = host.querySelector('p')!;

    expect(p.hasAttribute('hidden')).toBe(false);
    shut.set(true);
    expect(p.getAttribute('hidden')).toBe('');
  });
});

describe.each(paths)('a bound null or undefined (%s)', (_, render) => {
  it('removes the attribute and writes it back for a string', () => {
    const label = signal<string | null | undefined>('Close');
    const host = mount(
      render('<div><button [aria-label]="label()">x</button></div>', { label })
    );
    const button = host.querySelector('button')!;

    expect(button.getAttribute('aria-label')).toBe('Close');
    label.set(null);
    expect(button.hasAttribute('aria-label')).toBe(false);
    label.set('Open');
    expect(button.getAttribute('aria-label')).toBe('Open');
    label.set(undefined);
    expect(button.hasAttribute('aria-label')).toBe(false);
  });

  it('keeps an implicit live region by removing aria-live', () => {
    const host = mount(
      render('<div><p role="alert" [aria-live]="live">x</p></div>', {
        live: null,
      })
    );

    expect(host.querySelector('p')!.hasAttribute('aria-live')).toBe(false);
  });

  it('empties the value of an input', () => {
    const text = signal<string | null>('a');
    const host = mount(
      render('<div><input [value]="text()" /></div>', { text })
    );
    const input = host.querySelector('input')!;

    text.set(null);
    expect(input.hasAttribute('value')).toBe(false);
    expect(input.value).toBe('');
  });
});

describe.each(paths)('a bound value on a form control (%s)', (_, render) => {
  it('selects the option of a select', () => {
    const pick = signal('b');
    const host = mount(
      render(
        '<div><select [value]="pick()"><option value="a">A</option><option value="b">B</option></select></div>',
        { pick }
      )
    );
    const select = host.querySelector('select')!;

    expect(select.value).toBe('b');
    expect(
      select.querySelector<HTMLOptionElement>('option[selected]')!.value
    ).toBe('b');
    pick.set('a');
    expect(select.value).toBe('a');
    expect(select.querySelectorAll('option[selected]')).toHaveLength(1);
    expect(
      select.querySelector<HTMLOptionElement>('option[selected]')!.value
    ).toBe('a');
  });

  it('selects an option an @for row rendered', () => {
    const pick = signal('b');
    const opts = signal(['a', 'b']);
    const host = mount(
      render(
        '<div><select [value]="pick()"><option @for="o of opts()" [value]="o()">{{ o() }}</option></select></div>',
        { pick, opts }
      )
    );
    const select = host.querySelector('select')!;

    expect(select.value).toBe('b');
    expect(
      select.querySelector<HTMLOptionElement>('option[selected]')!.value
    ).toBe('b');
  });

  it('selects an option whose own value is bound', () => {
    const rendered = render(
      '<div><select [value]="pick()"><option [value]="a">A</option><option [value]="b">B</option></select></div>',
      { pick: signal('b'), a: 'a', b: 'b' }
    );
    const select = (rendered.el as ParentNode).querySelector('select')!;

    expect(select.value).toBe('b');
    expect(select.selectedIndex).toBe(1);
  });

  it('clears an option the user added to a multiple select', () => {
    const pick = signal('b');
    const host = mount(
      render(
        '<div><select multiple [value]="pick()"><option value="a">A</option><option value="b">B</option></select></div>',
        { pick }
      )
    );
    const select = host.querySelector('select')!;

    select.options[0].selected = true;
    pick.set('a');
    expect([...select.selectedOptions].map(o => o.value)).toEqual(['a']);
  });

  it('selects every option of a multiple select bound to an array', () => {
    const picks = signal<string | string[]>(['a', 'c']);
    const host = mount(
      render(
        '<div><select multiple [value]="picks()"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select></div>',
        { picks }
      )
    );
    const select = host.querySelector('select')!;
    const selected = () => [...select.selectedOptions].map(o => o.value);

    expect(selected()).toEqual(['a', 'c']);
    select.options[1].selected = true;
    picks.set(['b']);
    expect(selected()).toEqual(['b']);
    picks.set('c');
    expect(selected()).toEqual(['c']);
  });

  it('syncs the select once when only an unselected option changes', () => {
    const opts = signal(Array.from({ length: 50 }, (_, i) => `o${i}`));
    const host = mount(
      render(
        '<div><select [value]="pick()"><option @for="o of opts()" [value]="o()">x</option></select></div>',
        { pick: signal('o5'), opts }
      )
    );
    const toggle = vi.spyOn(Element.prototype, 'toggleAttribute');

    opts.set(Array.from({ length: 50 }, (_, i) => `n${i}`));
    expect(toggle.mock.calls.length).toBeLessThanOrEqual(150);
    expect(host.querySelector('select')!.selectedIndex).toBe(-1);
  });

  it('selects an array once [multiple] is bound after [value]', () => {
    const many = signal(true);
    const host = mount(
      render(
        '<div><select [value]="picks()" [multiple]="many()"><option value="a">A</option><option value="b">B</option><option value="c">C</option></select></div>',
        { picks: signal(['a', 'b']), many }
      )
    );
    const select = host.querySelector('select')!;
    const selected = () => [...select.selectedOptions].map(o => o.value);

    expect(selected()).toEqual(['a', 'b']);
    many.set(false);
    many.set(true);
    expect(selected()).toEqual(['a', 'b']);
  });

  it('selects an array when [multiple] is bound before [value]', () => {
    const host = mount(
      render(
        '<div><select [multiple]="true" [value]="picks"><option value="a">A</option><option value="b">B</option></select></div>',
        { picks: ['a', 'b'] }
      )
    );
    const select = host.querySelector('select')!;

    expect([...select.selectedOptions].map(o => o.value)).toEqual(['a', 'b']);
  });

  it('selects only the first duplicate for a string on a multiple select', () => {
    const host = mount(
      render(
        '<div><select multiple [value]="pick"><option value="b">B1</option><option value="b">B2</option></select></div>',
        { pick: 'b' }
      )
    );
    const select = host.querySelector('select')!;

    expect([...select.selectedOptions].map(o => o.textContent)).toEqual(['B1']);
  });

  it('selects every duplicate for an array on a multiple select', () => {
    const host = mount(
      render(
        '<div><select multiple [value]="picks"><option value="b">B1</option><option value="b">B2</option></select></div>',
        { picks: ['b'] }
      )
    );

    expect(host.querySelector('select')!.selectedOptions).toHaveLength(2);
  });

  it('updates each option once when many options of a multiple select are selected', () => {
    const list = Array.from({ length: 50 }, (_, i) => `o${i}`);
    const opts = signal(list);
    const host = mount(
      render(
        '<div><select multiple [value]="picks()"><option @for="o of opts()" [value]="o()">x</option></select></div>',
        { picks: signal(list), opts }
      )
    );
    const toggle = vi.spyOn(Element.prototype, 'toggleAttribute');

    opts.set([...list].reverse());
    expect(toggle.mock.calls.length).toBeLessThanOrEqual(150);
    expect(host.querySelector('select')!.selectedOptions).toHaveLength(50);
  });

  it('marks only the first of two options with the bound value', () => {
    const host = mount(
      render(
        '<div><select [value]="pick"><option value="a">A</option><option value="b">B1</option><option value="b">B2</option></select></div>',
        { pick: 'b' }
      )
    );
    const select = host.querySelector('select')!;
    const marked = select.querySelectorAll('option[selected]');

    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toBe('B1');
    expect(select.selectedIndex).toBe(1);
  });

  it('fills a textarea', () => {
    const text = signal('hello');
    const host = mount(
      render('<div><textarea [value]="text()"></textarea></div>', { text })
    );
    const area = host.querySelector('textarea')!;

    expect(area.value).toBe('hello');
    expect(area.textContent).toBe('hello');
    text.set('bye');
    expect(area.value).toBe('bye');
    expect(area.textContent).toBe('bye');
  });

  it('replaces what the user typed into an input', () => {
    const text = signal('a');
    const host = mount(
      render('<div><input [value]="text()" /></div>', { text })
    );
    const input = host.querySelector('input')!;

    input.value = 'typed';
    text.set('b');
    expect(input.value).toBe('b');
    expect(input.getAttribute('value')).toBe('b');
  });

  it('applies the text form to a select', () => {
    const pick = signal('b');
    const host = mount(
      render(
        '<div><select value="{{ pick() }}"><option value="a">A</option><option value="b">B</option></select></div>',
        { pick }
      )
    );

    expect(host.querySelector('select')!.value).toBe('b');
  });

  it('leaves the value of a file input alone', () => {
    const host = mount(
      render('<div><input type="file" [value]="path" /></div>', {
        path: 'C:\\fakepath\\a.txt',
      })
    );
    const input = host.querySelector('input')!;

    expect(input.value).toBe('');
    expect(input.getAttribute('value')).toBe('C:\\fakepath\\a.txt');
  });
});

describe.each(paths)('a bound expression that fails (%s)', (_, render) => {
  it('warns and removes the attribute', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const boom = () => {
      throw new Error('boom');
    };
    const host = mount(
      render('<div><p title="static" [title]="boom()">x</p></div>', { boom })
    );

    expect(host.querySelector('p')!.hasAttribute('title')).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Failed to evaluate: boom()'),
      expect.any(Error)
    );
  });

  it('does not turn a boolean attribute on', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const boom = () => {
      throw new Error('boom');
    };
    const host = mount(
      render(
        '<div><p [hidden]="boom()">x</p><button [disabled]="boom()">b</button></div>',
        { boom }
      )
    );

    expect(host.querySelector('p')!.hasAttribute('hidden')).toBe(false);
    expect(host.querySelector('button')!.hasAttribute('disabled')).toBe(false);
  });

  it('keeps what the user typed into an input', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = signal(false);
    const read = () => {
      if (fail()) throw new Error('boom');
      return 'a';
    };
    const host = mount(
      render('<div><input [value]="read()" /></div>', { read })
    );
    const input = host.querySelector('input')!;

    input.value = 'typed';
    fail.set(true);
    expect(input.value).toBe('typed');
  });

  it('keeps the last value of an input the user did not edit', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = signal(false);
    const read = () => {
      if (fail()) throw new Error('boom');
      return 'a';
    };
    const host = mount(
      render('<div><input [value]="read()" /></div>', { read })
    );
    const input = host.querySelector('input')!;

    fail.set(true);
    expect(input.hasAttribute('value')).toBe(false);
    expect(input.value).toBe('a');
  });

  it('warns when the value cannot become text', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const bad = {
      toString() {
        throw new Error('no text');
      },
    };
    const host = mount(render('<div><p [title]="bad">x</p></div>', { bad }));

    expect(host.querySelector('p')!.hasAttribute('title')).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Failed to evaluate: bad'),
      expect.any(Error)
    );
  });

  it('removes the attribute for an expression that does not compile', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = mount(render('<div><p [title]="label(">x</p></div>', {}));

    expect(host.querySelector('p')!.hasAttribute('title')).toBe(false);
  });

  it('writes the value again once the expression recovers', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fail = signal(true);
    const label = () => {
      if (fail()) throw new Error('boom');
      return 'ok';
    };
    const host = mount(
      render('<div><p [title]="label()">x</p></div>', { label })
    );
    const p = host.querySelector('p')!;

    expect(p.hasAttribute('title')).toBe(false);
    fail.set(false);
    expect(p.getAttribute('title')).toBe('ok');
  });
});

describe.each(paths)('an empty bound expression (%s)', (_, render) => {
  it('warns and removes the attribute', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const host = mount(
      render('<div><p title="static" [title]="">x</p></div>', {})
    );

    expect(host.querySelector('p')!.hasAttribute('title')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('a bound expression that does not compile in a build', () => {
  it('warns once', () => {
    const code = parity.transform('<div><p [title]="label(">x</p></div>', []);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const render = loadModule<(scope: Scope) => Rendered>(code, {
      html,
      __applyBindings,
    });
    const host = mount(render({}));

    expect(host.querySelector('p')!.hasAttribute('title')).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
