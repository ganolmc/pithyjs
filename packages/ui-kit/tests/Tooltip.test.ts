// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  Tooltip,
  resetTooltipIdCounter,
  type TooltipProps,
} from '../src/atoms/feedback/tooltip/Tooltip';

// Typed view of the projection global (avoids `any` — lint-clean).
const projected = globalThis as typeof globalThis & {
  __pithyProjectedChildren?: DocumentFragment;
};

function render(props: TooltipProps, children?: HTMLElement[]) {
  if (children?.length) {
    // renderChildren() single-consumes a projected fragment from globalThis.
    const frag = document.createDocumentFragment();
    for (const child of children) frag.appendChild(child);
    projected.__pithyProjectedChildren = frag;
  }
  const result = Tooltip(props);
  document.body.appendChild(result.el);
  projected.__pithyProjectedChildren = undefined;
  return result;
}

describe('<Tooltip> Feedback Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    projected.__pithyProjectedChildren = undefined;
  });
  afterEach(() => {
    document.body.innerHTML = '';
    projected.__pithyProjectedChildren = undefined;
  });

  it('renders a role=tooltip bubble with the label text', () => {
    const { el } = render({ label: 'Save changes' });
    const bubble = el.querySelector('.ui-tooltip-bubble')!;
    expect(bubble.getAttribute('role')).toBe('tooltip');
    expect(bubble.textContent).toBe('Save changes');
  });

  it('applies a passthrough class to the wrapper', () => {
    const { el } = render({ label: 'Undo', class: 'studio-hide-below-lg' });
    expect(el.classList.contains('ui-tooltip')).toBe(true);
    expect(el.classList.contains('studio-hide-below-lg')).toBe(true);
  });

  it('leaves the bubble empty when the label is empty (hidden via :empty)', () => {
    const { el } = render({ label: '' });
    const bubble = el.querySelector('.ui-tooltip-bubble')!;
    expect(bubble.textContent).toBe('');
  });

  it('updates the bubble text reactively', () => {
    const label = signal('First');
    const { el } = render({ label: () => label() });
    const bubble = el.querySelector('.ui-tooltip-bubble')!;
    expect(bubble.textContent).toBe('First');
    label.set('Second');
    expect(bubble.textContent).toBe('Second');
  });

  it('defaults to bottom placement and honors an explicit placement', () => {
    expect(render({ label: 'x' }).el.getAttribute('data-placement')).toBe(
      'bottom'
    );
    document.body.innerHTML = '';
    expect(
      render({ label: 'x', placement: 'top' }).el.getAttribute('data-placement')
    ).toBe('top');
  });

  it('associates aria-describedby with the wrapper AND the projected trigger', () => {
    const btn = document.createElement('button');
    btn.textContent = 'Go';
    const { el } = render({ label: 'Hint' }, [btn]);
    const bubble = el.querySelector('.ui-tooltip-bubble')!;
    expect(el.getAttribute('aria-describedby')).toBe(bubble.id);
    const trigger = el.querySelector('button');
    expect(trigger?.getAttribute('aria-describedby')).toBe(bubble.id);
  });

  it('produces deterministic bubble IDs after resetTooltipIdCounter()', () => {
    resetTooltipIdCounter();
    const first = render({ label: 'a' }).el.querySelector(
      '.ui-tooltip-bubble'
    )!.id;
    document.body.innerHTML = '';
    resetTooltipIdCounter();
    const second = render({ label: 'b' }).el.querySelector(
      '.ui-tooltip-bubble'
    )!.id;
    expect(second).toBe(first);
  });

  it('makes the wrapper focusable when the trigger is disabled (keyboard reach)', () => {
    const btn = document.createElement('button');
    btn.disabled = true;
    const { el } = render({ label: 'Why disabled' }, [btn]);
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('keeps the wrapper out of the tab order when focusableWhenDisabled=false', () => {
    const btn = document.createElement('button');
    btn.disabled = true;
    const { el } = render({ label: 'Undo', focusableWhenDisabled: false }, [
      btn,
    ]);
    expect(el.hasAttribute('tabindex')).toBe(false);
  });

  it('does not add tabindex when the trigger is enabled (no double tab stop)', () => {
    const btn = document.createElement('button');
    const { el } = render({ label: 'Hint' }, [btn]);
    expect(el.hasAttribute('tabindex')).toBe(false);
  });

  it("treats the boolean data-disabled='' pattern as disabled (Input/Checkbox/…)", () => {
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-disabled', ''); // boolean-attribute convention
    const { el } = render({ label: 'Disabled field' }, [wrapper]);
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it("treats data-disabled='false' as enabled (IconGroup convention)", () => {
    const group = document.createElement('div');
    group.setAttribute('data-disabled', 'false');
    const { el } = render({ label: 'x' }, [group]);
    expect(el.hasAttribute('tabindex')).toBe(false);
  });

  it("tracks the trigger's disabled state reactively (data-disabled)", async () => {
    const group = document.createElement('div');
    group.dataset.disabled = 'false';
    const { el } = render({ label: 'Locked' }, [group]);
    expect(el.hasAttribute('tabindex')).toBe(false);

    group.dataset.disabled = 'true';
    // MutationObserver callbacks run on a microtask.
    await Promise.resolve();
    expect(el.getAttribute('tabindex')).toBe('0');
  });

  it('appends to an existing aria-describedby on the trigger (keeps helper text)', () => {
    const btn = document.createElement('button');
    btn.setAttribute('aria-describedby', 'help-1');
    const { el } = render({ label: 'Hint' }, [btn]);
    const bubbleId = el.querySelector('.ui-tooltip-bubble')!.id;
    const trigger = el.querySelector('button')!;
    const ids = (trigger.getAttribute('aria-describedby') ?? '').split(/\s+/);
    expect(ids).toContain('help-1'); // existing reference preserved
    expect(ids).toContain(bubbleId); // tooltip appended
    expect(ids.filter(id => id === bubbleId)).toHaveLength(1); // no dupes
  });

  it('cleans up without throwing and clears its DOM subtree', () => {
    const { el, destroy } = render({ label: 'x' });
    expect(() => destroy()).not.toThrow();
    expect(el.childElementCount).toBe(0);
  });

  it('has no axe violations (role=tooltip + aria-describedby wiring)', async () => {
    const btn = document.createElement('button');
    btn.textContent = 'Go';
    const { el } = render({ label: 'Helpful hint' }, [btn]);
    const container = document.createElement('div');
    container.appendChild(el);
    document.body.appendChild(container);
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });

  it('defaults align to center and reflects the align prop on the root', () => {
    const { el } = render({ label: 'Hint' });
    expect(el.dataset.align).toBe('center');
    const { el: endEl } = render({ label: 'Hint', align: 'end' });
    expect(endEl.dataset.align).toBe('end');
  });

  it('drops aria-describedby entirely when the label is empty', () => {
    const btn = document.createElement('button');
    const { el } = render({ label: '' }, [btn]);
    expect(el.hasAttribute('aria-describedby')).toBe(false);
    expect(el.querySelector('button')!.hasAttribute('aria-describedby')).toBe(
      false
    );
  });

  it('preserves a pre-existing aria-describedby when its own label is empty', () => {
    const btn = document.createElement('button');
    btn.setAttribute('aria-describedby', 'help-1');
    const { el } = render({ label: '' }, [btn]);
    expect(el.querySelector('button')!.getAttribute('aria-describedby')).toBe(
      'help-1'
    );
  });

  it('toggles aria-describedby as a reactive label goes empty <-> non-empty', () => {
    const hint = signal('');
    const btn = document.createElement('button');
    const { el } = render({ label: () => hint() }, [btn]);
    const bubbleId = el.querySelector('.ui-tooltip-bubble')!.id;
    const trigger = el.querySelector('button')!;
    expect(trigger.hasAttribute('aria-describedby')).toBe(false);
    hint.set('Now shown');
    expect(
      (trigger.getAttribute('aria-describedby') ?? '').split(/\s+/)
    ).toContain(bubbleId);
    hint.set('');
    expect(trigger.hasAttribute('aria-describedby')).toBe(false);
  });
});
