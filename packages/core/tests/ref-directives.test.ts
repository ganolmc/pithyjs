import { describe, it, expect, afterEach } from 'vitest';
import { html } from '../src/runtime/html';
import { refSignal } from '../src/utilities/ref-signal.utility';
import { signal } from '@pithyjs/signals';

describe('bindRefDirectives', () => {
  afterEach(() => {
    (globalThis as any).__pithyComponentContext = undefined;
    document.body.innerHTML = '';
  });

  it('binds @ref and consumes the data-ref attribute', () => {
    const rootRef = refSignal<HTMLDivElement>();
    const result = html(`<div class="target" @ref="rootRef"></div>`, {
      rootRef,
    });

    document.body.appendChild(result.el);
    const target = document.querySelector<HTMLDivElement>('.target');

    expect(rootRef()).toBe(target);
    expect(target?.hasAttribute('data-ref')).toBe(false);

    result.destroy();
    expect(rootRef()).toBe(null);
  });

  it('does not clobber a parent ref with a same-named ref inside a nested component', () => {
    function Child() {
      const rootRef = refSignal<HTMLDivElement>();
      return html(`<div class="child-root" @ref="rootRef"></div>`, {
        rootRef,
      });
    }

    const parentRef = refSignal<HTMLDivElement>();
    const expanded = signal(true);
    const result = html(
      `<div class="parent-root" @ref="rootRef">
        <div class="branch" @if="expanded()"><Child></Child></div>
      </div>`,
      {
        rootRef: parentRef,
        expanded,
        Child,
        __importedIdentifiers: new Set(['Child']),
      }
    );

    document.body.appendChild(result.el);

    expect(document.querySelector('.child-root')).not.toBe(null);
    expect(parentRef()?.className).toBe('parent-root');

    // Rebuilding the @if branch re-materializes Child — the parent ref
    // must survive the rebuild and stay on the live parent element.
    expanded.set(false);
    expect(document.querySelector('.child-root')).toBe(null);
    expect(parentRef()?.className).toBe('parent-root');

    expanded.set(true);
    expect(document.querySelector('.child-root')).not.toBe(null);
    expect(parentRef()?.className).toBe('parent-root');
    expect(parentRef()?.isConnected).toBe(true);

    result.destroy();
  });
});
