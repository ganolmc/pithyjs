import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { parseHtml } from '../src/compile/parseHtml';
import { renderChildren } from '../src/compile/renderChildren';
import { __applyBindings } from '../src/runtime/applyBindings';
import { bindTextInterpolations } from '../src/compile/binds/bindTextInterpolations';

describe("the parent's text binder and a component's rendered DOM", () => {
  let container: HTMLDivElement;
  let errors: ReturnType<typeof vi.spyOn>;

  function Code(props: { code?: string }) {
    const pre = document.createElement('pre');
    pre.textContent = props.code ?? '';
    return { el: pre, destroy() {} };
  }

  function Raw(props: { code?: string }) {
    const f = document.createDocumentFragment();
    f.append(props.code ?? '');
    return { el: f, destroy() {} };
  }

  let foreignDocument: Document;

  function Foreign(props: { code?: string }) {
    const f = foreignDocument.createDocumentFragment();
    f.appendChild(foreignDocument.createTextNode(props.code ?? ''));
    return { el: f, destroy() {} };
  }

  function Box() {
    return html(`<div class="box"><slot></slot></div>`, {});
  }

  function AotBox() {
    const f = document.createDocumentFragment();
    const div = document.createElement('div');
    div.className = 'aot-box';
    div.appendChild(document.createComment('slot:'));
    f.appendChild(div);
    return __applyBindings(f, [{ t: 'proj', pid: 'r1', name: '' }], {});
  }

  function Wrap() {
    const { el, destroy } = renderChildren();
    const div = document.createElement('div');
    div.className = 'wrap';
    div.appendChild(el);
    return { el: div, destroy };
  }

  const components = { Code, Raw, Foreign, Box, AotBox, Wrap };

  function mount(template: string, ctx: Record<string, unknown> = {}) {
    const c = html(template, {
      ...ctx,
      ...components,
      __importedIdentifiers: new Set(Object.keys(components)),
    });
    container.appendChild(c.el);
    return c;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    errors.mockRestore();
    container.remove();
  });

  it('leaves literal {{ }} in an element-rooted component as text', () => {
    mount(`<section><Code code="'{{ count() }}'"></Code></section>`);

    expect(container.querySelector('pre')!.textContent).toBe('{{ count() }}');
    expect(errors).not.toHaveBeenCalled();
  });

  it('does not substitute a name the parent happens to define', () => {
    mount(`<section><Code code="'{{ count() }}'"></Code></section>`, {
      count: () => 'parent',
    });

    expect(container.querySelector('pre')!.textContent).toBe('{{ count() }}');
  });

  it('leaves a top-level text node of a fragment-rooted component alone', () => {
    mount(`<section><Raw code="'{{ count() }}'"></Raw></section>`, {
      count: () => 'parent',
    });

    expect(container.querySelector('section')!.textContent).toBe(
      '{{ count() }}'
    );
  });

  it('leaves the text of a fragment from another document alone', () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    foreignDocument = frame.contentDocument!;
    expect(
      foreignDocument.createDocumentFragment() instanceof DocumentFragment
    ).toBe(false);

    mount(`<section><Foreign code="'{{ count() }}'"></Foreign></section>`, {
      count: () => 'parent',
    });

    expect(container.querySelector('section')!.textContent).toBe(
      '{{ count() }}'
    );
    frame.remove();
  });

  it('still binds slot content against the parent', () => {
    const n = signal(1);
    mount(`<section><Box><b>{{ n() }}</b></Box></section>`, { n });

    expect(container.querySelector('.box b')!.textContent).toBe('1');
    n.set(2);
    expect(container.querySelector('.box b')!.textContent).toBe('2');
  });

  it('still binds slot content projected into a build-compiled child', () => {
    const n = signal(1);
    mount(`<section><AotBox><b>{{ n() }}</b></AotBox></section>`, { n });

    expect(container.querySelector('.aot-box b')!.textContent).toBe('1');
    n.set(2);
    expect(container.querySelector('.aot-box b')!.textContent).toBe('2');
  });

  it('still binds renderChildren() content against the parent', () => {
    const n = signal(1);
    mount(`<section><Wrap><b>{{ n() }}</b></Wrap></section>`, { n });

    expect(container.querySelector('.wrap b')!.textContent).toBe('1');
    n.set(2);
    expect(container.querySelector('.wrap b')!.textContent).toBe('2');
  });

  it("still binds the parent's own text beside a component", () => {
    const n = signal(1);
    mount(
      `<section><i>{{ n() }}</i><Code code="'{{ n() }}'"></Code></section>`,
      {
        n,
      }
    );

    n.set(2);
    expect(container.querySelector('i')!.textContent).toBe('2');
    expect(container.querySelector('pre')!.textContent).toBe('{{ n() }}');
  });

  it("binds a root that sits inside a component's rendered DOM", () => {
    mount(`<section><Code code="''"></Code></section>`);
    const pre = container.querySelector('pre')!;
    const ctx = { n: () => 'bound' };
    pre.replaceChildren(parseHtml('<i>{{ n() }}</i>', '', ctx).fragment);

    bindTextInterpolations(pre, ctx, []);

    expect(pre.textContent).toBe('bound');
  });
});
