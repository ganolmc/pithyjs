import { describe, it, expect, vi, afterEach } from 'vitest';
import { html } from '../src/runtime/html';
import { bindComponentTags } from '../src/compile/binds/bindComponentsTags';

describe('Class Forwarding on Component Tags', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // @codex:example pithy.runtime.components
  it('forwards class from component tag to rendered root element', () => {
    const Card = () => {
      return html`<article class="ui-card"><slot></slot></article>`;
    };

    const result = html(`<div><Card class="u-col-span-2"></Card></div>`, {
      Card,
      __importedIdentifiers: new Set(['Card']),
    });

    const article = result.el.querySelector('article');
    expect(article).not.toBeNull();
    expect(article!.classList.contains('ui-card')).toBe(true);
    expect(article!.classList.contains('u-col-span-2')).toBe(true);
  });

  // @codex:example pithy.runtime.components
  it("merges multiple forwarded classes with component's own classes", () => {
    const Box = () => {
      return html`<div class="box box--default">content</div>`;
    };

    const result = html(
      `<div><Box class="u-col-span-3 u-order-first"></Box></div>`,
      { Box, __importedIdentifiers: new Set(['Box']) }
    );

    const div = result.el.querySelector('div.box');
    expect(div).not.toBeNull();
    expect(div!.classList.contains('box')).toBe(true);
    expect(div!.classList.contains('box--default')).toBe(true);
    expect(div!.classList.contains('u-col-span-3')).toBe(true);
    expect(div!.classList.contains('u-order-first')).toBe(true);
  });

  it('does not break components without class attribute', () => {
    const Plain = () => {
      return html`<span class="plain">text</span>`;
    };

    const result = html(`<div><Plain></Plain></div>`, {
      Plain,
      __importedIdentifiers: new Set(['Plain']),
    });

    const span = result.el.querySelector('span.plain');
    expect(span).not.toBeNull();
    expect(span!.classList.length).toBe(1);
    expect(span!.classList.contains('plain')).toBe(true);
  });

  it('forwards class to first element child of DocumentFragment', () => {
    // Component that returns a fragment (e.g., via html tagged template with multiple roots)
    const Multi = () => {
      const el = document.createDocumentFragment();
      const first = document.createElement('div');
      first.className = 'first';
      const second = document.createElement('div');
      second.className = 'second';
      el.appendChild(first);
      el.appendChild(second);
      return { el, destroy: () => {} };
    };

    const result = html(`<div><Multi class="forwarded"></Multi></div>`, {
      Multi,
      __importedIdentifiers: new Set(['Multi']),
    });

    const first = result.el.querySelector('div.first');
    expect(first).not.toBeNull();
    expect(first!.classList.contains('forwarded')).toBe(true);

    // Second child should NOT get the forwarded class
    const second = result.el.querySelector('div.second');
    expect(second).not.toBeNull();
    expect(second!.classList.contains('forwarded')).toBe(false);
  });

  // @codex:example pithy.runtime.components
  it('works with nested components that both have forwarded classes', () => {
    const Inner = () => {
      return html`<span class="inner">nested</span>`;
    };

    const Outer = () => {
      return html(
        `<div class="outer"><Inner class="from-outer"></Inner></div>`,
        { Inner, __importedIdentifiers: new Set(['Inner']) }
      );
    };

    const result = html(`<div><Outer class="from-root"></Outer></div>`, {
      Outer,
      __importedIdentifiers: new Set(['Outer']),
    });

    // Outer's root div gets "from-root" forwarded
    const outerEl = result.el.querySelector('div.outer');
    expect(outerEl).not.toBeNull();
    expect(outerEl!.classList.contains('outer')).toBe(true);
    expect(outerEl!.classList.contains('from-root')).toBe(true);

    // Inner's root span gets "from-outer" forwarded
    const innerEl = result.el.querySelector('span.inner');
    expect(innerEl).not.toBeNull();
    expect(innerEl!.classList.contains('inner')).toBe(true);
    expect(innerEl!.classList.contains('from-outer')).toBe(true);
  });

  it('handles empty class attribute gracefully', () => {
    const Widget = () => {
      return html`<div class="widget">w</div>`;
    };

    const result = html(`<div><Widget class=""></Widget></div>`, {
      Widget,
      __importedIdentifiers: new Set(['Widget']),
    });

    const div = result.el.querySelector('div.widget');
    expect(div).not.toBeNull();
    expect(div!.classList.length).toBe(1);
  });

  it('forwards directive attributes (@click, [aria-expanded]) to rendered root', () => {
    const clicked = vi.fn();
    const Panel = () => {
      return html`<div class="panel">content</div>`;
    };

    const result = html(
      `<div><Panel @click="clicked" [aria-expanded]="'true'" class="extra"></Panel></div>`,
      { Panel, clicked, __importedIdentifiers: new Set(['Panel']) }
    );

    const div = result.el.querySelector('div.panel') as HTMLElement;
    expect(div).not.toBeNull();

    // Class forwarding works alongside directives
    expect(div!.classList.contains('extra')).toBe(true);

    // @click directive should have been forwarded and bound
    div!.click();
    expect(clicked).toHaveBeenCalledOnce();

    // [aria-expanded] bound attribute should have been forwarded and bound
    expect(div!.getAttribute('aria-expanded')).toBe('true');
  });
});

describe('Data Attribute Forwarding on Component Tags', () => {
  const Panel = () => html`<div class="panel">content</div>`;

  // @codex:example pithy.runtime.components
  it('forwards a plain data-* attribute to the rendered root', () => {
    const result = html(`<div><Panel data-testid="panel"></Panel></div>`, {
      Panel,
      __importedIdentifiers: new Set(['Panel']),
    });

    const div = result.el.querySelector('div.panel');
    expect(div!.getAttribute('data-testid')).toBe('panel');
  });

  it('forwards data-* alongside class and directive attributes', () => {
    const result = html(
      `<div><Panel class="extra" data-testid="panel" [aria-expanded]="'true'"></Panel></div>`,
      { Panel, __importedIdentifiers: new Set(['Panel']) }
    );

    const div = result.el.querySelector('div.panel')!;
    expect(div.classList.contains('extra')).toBe(true);
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.getAttribute('aria-expanded')).toBe('true');
  });

  it('lets the component tag override a data-* the component set itself, warning in DEV', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Tile = () => html`<div class="tile" data-state="idle">t</div>`;

    const result = html(`<div><Tile data-state="active"></Tile></div>`, {
      Tile,
      __importedIdentifiers: new Set(['Tile']),
    });

    expect(
      result.el.querySelector('div.tile')!.getAttribute('data-state')
    ).toBe('active');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('forwarded data-state="active"')
    );
  });

  it('forwards data-* to the first element child of a DocumentFragment', () => {
    const Multi = () => {
      const el = document.createDocumentFragment();
      const first = document.createElement('div');
      first.className = 'first';
      const second = document.createElement('div');
      second.className = 'second';
      el.appendChild(first);
      el.appendChild(second);
      return { el, destroy: () => {} };
    };

    const result = html(`<div><Multi data-testid="multi"></Multi></div>`, {
      Multi,
      __importedIdentifiers: new Set(['Multi']),
    });

    expect(
      result.el.querySelector('div.first')!.getAttribute('data-testid')
    ).toBe('multi');
    expect(
      result.el.querySelector('div.second')!.hasAttribute('data-testid')
    ).toBe(false);
  });

  it('does not forward directive-owned or runtime-owned data-* attributes', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<panel data-testid="panel" data-ref="myRef" data-pid="outer" data-scope-abc="" data-defer-state="pending"></panel>';

    bindComponentTags(root, { Panel }, []);

    const div = root.querySelector('div.panel')!;
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.hasAttribute('data-ref')).toBe(false);
    expect(div.getAttribute('data-pid')).not.toBe('outer');
    expect(div.hasAttribute('data-scope-abc')).toBe(false);
    expect(div.hasAttribute('data-defer-state')).toBe(false);
  });

  it('does not forward a non-data-* author attribute such as id', () => {
    // `isForwardableAttr` rejects everything without the `data-` prefix
    // (`forwardedAttrs.ts:26`), so `id` never reaches the rendered root — it is
    // read as a PROP, and a component that declares no `id` prop drops it.
    //
    // This is the rule that makes `[id]="'x'"` the correct idiom for putting a
    // literal id on a component tag rather than a wart to be tidied away into
    // `id="x"` the way a literal `data-testid` should be. The plain spelling is
    // worse than "does nothing" in the compiled app — but not for the reason it
    // looks like. Both bindComponentTags (packages/core/src/compile/binds/
    // bindComponentsTags.ts, ~288) and applyComponent (packages/core/src/
    // runtime/bindings/applyComponent.ts, ~130) evaluate the prop expression
    // inside try/catch and silently drop it on failure — that path never
    // crashes. The real crash comes from the Vite babel plugin
    // (packages/template-transform/src/babelPlugin/babelPlugin.ts, ~409): it scans
    // every template expression for identifiers and hoists each one into a
    // shorthand context object literal, e.g. `{ pg, xray, title }` for the raw
    // text `pg-xray-title`. `pg` and `title` have no module binding, so
    // constructing that object throws a ReferenceError inside the component's
    // own render — which is what the outer boundary reports as the component
    // having crashed, not the prop-eval try/catch above. Written here as a
    // quoted string literal so the expression is well-formed and forwarding is
    // the only thing under test.
    const root = document.createElement('div');
    root.innerHTML = `<panel id="'outer'" data-testid="panel"></panel>`;

    bindComponentTags(root, { Panel }, []);

    const div = root.querySelector('div.panel')!;
    // The control, and it is load-bearing: without it a wholesale forwarding
    // failure — or a selector that matched nothing — would satisfy the `id`
    // assertion just as well.
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.hasAttribute('id')).toBe(false);
  });

  it('does not forward a bare `data-` with no suffix', () => {
    const root = document.createElement('div');
    root.innerHTML = '<panel data- data-testid="panel"></panel>';

    bindComponentTags(root, { Panel }, []);

    const div = root.querySelector('div.panel')!;
    expect(div.getAttribute('data-testid')).toBe('panel');
    expect(div.hasAttribute('data-')).toBe(false);
  });

  it("does not warn when the forwarded value matches the component's own", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Swatch = () => {
      const el = document.createElement('div');
      el.className = 'swatch';
      el.setAttribute('data-color', 'primary');
      return { el, destroy: () => {} };
    };
    const root = document.createElement('div');
    root.innerHTML = '<swatch data-color="primary"></swatch>';

    bindComponentTags(root, { Swatch }, []);

    expect(warn).not.toHaveBeenCalled();
  });
});
