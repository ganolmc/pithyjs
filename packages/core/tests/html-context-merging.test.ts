import { describe, it, expect, afterEach } from 'vitest';
import { html } from '../src/runtime/html';

/**
 * Tests for html() context merging — specifically the fix where
 * __pithyComponentContext (parent component references) are passed
 * as low-priority fallbacks so nested components can be resolved.
 *
 * This covers the root cause of the nested <Show> bug: Show.ts doesn't
 * import itself, so its html() call had no way to resolve inner <Show>
 * tags in projected content — until the fix merged the parent page's
 * context as a fallback.
 */
describe('html() context merging via __pithyComponentContext', () => {
  afterEach(() => {
    (globalThis as any).__pithyComponentContext = undefined;
    document.body.innerHTML = '';
  });

  it('resolves components from __pithyComponentContext when not in explicit context', () => {
    // Simulates nested component resolution: a component's html() call
    // doesn't have InnerComp in its explicit context, but the parent
    // page set __pithyComponentContext which includes InnerComp.
    let rendered = false;
    function InnerComp() {
      rendered = true;
      const el = document.createElement('div');
      el.className = 'from-inner';
      el.textContent = 'inner rendered';
      return { el, destroy: () => {} };
    }

    // Simulate bindComponentTags setting __pithyComponentContext before
    // calling the outer component, which then calls html()
    (globalThis as any).__pithyComponentContext = { InnerComp };

    // Call html() as a function (not tagged template) to bypass Babel.
    // InnerComp is NOT in the explicit context — only in __pithyComponentContext.
    const result = html(`<div><InnerComp></InnerComp></div>`, {
      __importedIdentifiers: new Set(['InnerComp']),
    });

    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);

    expect(rendered).toBe(true);
    expect(container.querySelector('.from-inner')?.textContent).toBe(
      'inner rendered'
    );

    result.destroy();
  });

  it('explicit context takes precedence over __pithyComponentContext', () => {
    function ParentVersion() {
      const el = document.createElement('div');
      el.className = 'parent-version';
      return { el, destroy: () => {} };
    }

    function ExplicitVersion() {
      const el = document.createElement('div');
      el.className = 'explicit-version';
      return { el, destroy: () => {} };
    }

    (globalThis as any).__pithyComponentContext = { MyComp: ParentVersion };

    // MyComp is in BOTH contexts — explicit should win
    const result = html(`<div><MyComp></MyComp></div>`, {
      MyComp: ExplicitVersion,
      __importedIdentifiers: new Set(['MyComp']),
    });

    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);

    expect(container.querySelector('.explicit-version')).not.toBeNull();
    expect(container.querySelector('.parent-version')).toBeNull();

    result.destroy();
  });

  it('does not break when __pithyComponentContext is not set', () => {
    // Ensure normal rendering works when there's no parent context
    (globalThis as any).__pithyComponentContext = undefined;

    function Simple() {
      const el = document.createElement('span');
      el.className = 'simple';
      el.textContent = 'ok';
      return { el, destroy: () => {} };
    }

    const result = html(`<div><Simple></Simple></div>`, {
      Simple,
      __importedIdentifiers: new Set(['Simple']),
    });

    const container = document.createElement('div');
    container.appendChild(result.el);
    document.body.appendChild(container);

    expect(container.querySelector('.simple')?.textContent).toBe('ok');

    result.destroy();
  });
});
