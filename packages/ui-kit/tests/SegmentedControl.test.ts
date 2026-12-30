// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  SegmentedControl,
  type SegmentedItem,
} from '../src/atoms/actions/segmented-control/SegmentedControl';
import { REGISTRY_META } from '../src/registry/registry-meta';

type Filter = 'all' | 'section';

const FILTER_ITEMS: ReadonlyArray<SegmentedItem<Filter>> = [
  { value: 'all', label: 'All' },
  { value: 'section', label: 'Sections' },
];

function render(props: {
  value: Filter | (() => Filter);
  onChange?: (v: Filter) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  items?: ReadonlyArray<SegmentedItem<Filter>>;
  loading?: boolean | (() => boolean);
}) {
  const result = SegmentedControl<Filter>({
    items: props.items ?? FILTER_ITEMS,
    value: props.value,
    onChange: props.onChange ?? (() => {}),
    ariaLabel: props.ariaLabel ?? 'Component scope',
    size: props.size,
    loading: props.loading,
  });
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getButtons(root: HTMLElement): HTMLButtonElement[] {
  return Array.from(
    root.querySelectorAll<HTMLButtonElement>('.ui-segmented-control-option')
  );
}

describe('<SegmentedControl> Action Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ================================================================
  // Basic rendering
  // ================================================================
  describe('Basic rendering', () => {
    it("renders a role='radiogroup' container", () => {
      const { el } = render({ value: 'all' });
      expect(el.tagName).toBe('DIV');
      expect(el.classList.contains('ui-segmented-control')).toBe(true);
      expect(el.getAttribute('role')).toBe('radiogroup');
    });

    it('sets the aria-label on the container', () => {
      const { el } = render({ value: 'all', ariaLabel: 'Filter scope' });
      expect(el.getAttribute('aria-label')).toBe('Filter scope');
    });

    it("renders one role='radio' button per item with correct labels", () => {
      const { el } = render({ value: 'all' });
      const buttons = getButtons(el);
      expect(buttons.length).toBe(2);
      expect(buttons[0].getAttribute('role')).toBe('radio');
      expect(buttons[0].textContent).toBe('All');
      expect(buttons[1].textContent).toBe('Sections');
    });

    it('defaults size to md', () => {
      const { el } = render({ value: 'all' });
      expect(el.dataset.size).toBe('md');
    });

    it('applies a custom size', () => {
      const { el } = render({ value: 'all', size: 'sm' });
      expect(el.dataset.size).toBe('sm');
    });
  });

  // ================================================================
  // Active state
  // ================================================================
  describe('Active state', () => {
    it('marks the matching item as active', () => {
      const { el } = render({ value: 'section' });
      const [first, second] = getButtons(el);
      expect(first.getAttribute('aria-checked')).toBe('false');
      expect(first.dataset.active).toBe('false');
      expect(second.getAttribute('aria-checked')).toBe('true');
      expect(second.dataset.active).toBe('true');
    });

    it('reactive value updates active item without remount', () => {
      const v = signal<Filter>('all');
      const { el } = render({ value: () => v() });
      let [first, second] = getButtons(el);
      expect(first.dataset.active).toBe('true');
      v.set('section');
      [first, second] = getButtons(el);
      expect(first.dataset.active).toBe('false');
      expect(second.dataset.active).toBe('true');
      expect(second.getAttribute('aria-checked')).toBe('true');
    });

    it('applies roving tabindex (active=0, others=-1)', () => {
      const { el } = render({ value: 'section' });
      const [first, second] = getButtons(el);
      expect(first.tabIndex).toBe(-1);
      expect(second.tabIndex).toBe(0);
    });

    it('falls back to first item tabbable when value matches none', () => {
      const { el } = render({ value: 'ghost' as Filter });
      const [first, second] = getButtons(el);
      expect(first.tabIndex).toBe(0);
      expect(second.tabIndex).toBe(-1);
      expect(first.dataset.active).toBe('false');
      expect(second.dataset.active).toBe('false');
    });
  });

  // ================================================================
  // Click activation
  // ================================================================
  describe('Click activation', () => {
    it('calls onChange with the clicked value', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'all', onChange });
      const [, second] = getButtons(el);
      second.click();
      expect(onChange).toHaveBeenCalledWith('section');
    });
  });

  // ================================================================
  // Keyboard navigation
  // ================================================================
  describe('Keyboard navigation', () => {
    function keydown(btn: HTMLButtonElement, key: string) {
      btn.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }

    it('ArrowRight moves focus + activates the next item', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'all', onChange });
      const [first, second] = getButtons(el);
      first.focus();
      keydown(first, 'ArrowRight');
      expect(document.activeElement).toBe(second);
      expect(onChange).toHaveBeenCalledWith('section');
    });

    it('ArrowLeft wraps from first to last', () => {
      const onChange = vi.fn();
      const items: SegmentedItem<Filter>[] = [
        { value: 'all', label: 'All' },
        { value: 'section', label: 'Sections' },
      ];
      const { el } = render({ value: 'all', onChange, items });
      const [first, second] = getButtons(el);
      first.focus();
      keydown(first, 'ArrowLeft');
      expect(document.activeElement).toBe(second);
      expect(onChange).toHaveBeenCalledWith('section');
    });

    it('Home jumps to the first item', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'section', onChange });
      const [first, second] = getButtons(el);
      second.focus();
      keydown(second, 'Home');
      expect(document.activeElement).toBe(first);
      expect(onChange).toHaveBeenCalledWith('all');
    });

    it('End jumps to the last item', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'all', onChange });
      const [first, second] = getButtons(el);
      first.focus();
      keydown(first, 'End');
      expect(document.activeElement).toBe(second);
      expect(onChange).toHaveBeenCalledWith('section');
    });
  });

  // ================================================================
  // Loading
  // ================================================================
  describe('Loading', () => {
    const busy = (el: HTMLElement) =>
      getButtons(el).map(b => b.getAttribute('aria-busy'));

    it('is not busy by default', () => {
      const { el } = render({ value: 'all' });
      expect(busy(el)).toEqual([null, null]);
    });

    it('marks only the selected option busy, not the group', () => {
      const { el } = render({ value: 'section', loading: true });
      expect(busy(el)).toEqual([null, 'true']);
      expect(el.hasAttribute('aria-busy')).toBe(false);
    });

    it('follows an accessor, with a static value too', () => {
      const loading = signal(false);
      const { el } = render({ value: 'all', loading: () => loading() });
      expect(busy(el)).toEqual([null, null]);
      loading.set(true);
      expect(busy(el)).toEqual(['true', null]);
      loading.set(false);
      expect(busy(el)).toEqual([null, null]);
    });

    it('moves with the selection while loading', () => {
      const v = signal<Filter>('all');
      const { el } = render({ value: () => v(), loading: true });
      v.set('section');
      expect(busy(el)).toEqual([null, 'true']);
    });

    it('marks nothing when the value matches no option', () => {
      const { el } = render({ value: 'ghost' as Filter, loading: true });
      expect(busy(el)).toEqual([null, null]);
    });

    it('drops the busy mark when the selection stops matching', () => {
      const v = signal<Filter>('all');
      const { el } = render({ value: () => v(), loading: true });
      v.set('ghost' as Filter);
      expect(busy(el)).toEqual([null, null]);
      v.set('all');
      expect(busy(el)).toEqual(['true', null]);
    });

    it('writes nothing but aria-busy when only loading changes', () => {
      const loading = signal(false);
      const { el } = render({ value: 'all', loading: () => loading() });
      const observer = new MutationObserver(() => {});
      observer.observe(el, { attributes: true, subtree: true });
      loading.set(true);
      loading.set(false);
      expect(observer.takeRecords().map(r => r.attributeName)).toEqual([
        'aria-busy',
        'aria-busy',
      ]);
      observer.disconnect();
    });

    it('is marked as able to load by the prop, not by its value', () => {
      const loadable = (loading?: boolean | (() => boolean)) =>
        render({ value: 'all', loading }).el.hasAttribute('data-loadable');
      expect(loadable()).toBe(false);
      expect(loadable(false)).toBe(true);
      expect(loadable(() => false)).toBe(true);
    });

    it('stays usable by click and keyboard', () => {
      const onChange = vi.fn();
      const { el } = render({ value: 'all', onChange, loading: true });
      const [first, second] = getButtons(el);
      second.click();
      first.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'End', bubbles: true })
      );
      expect(onChange.mock.calls).toEqual([['section'], ['section']]);
    });

    it('is declared reactive, so an editor updates it in place', () => {
      const meta = REGISTRY_META['ui.segmented-control'];
      expect(meta.props.find(p => p.name === 'loading')?.reactive).toBe(true);
    });

    it('passes axe', async () => {
      const { container } = render({ value: 'all', loading: true });
      expect((await axe(container)).violations).toEqual([]);
    });
  });

  // ================================================================
  // Validation (DEV warnings)
  // ================================================================
  describe('Validation', () => {
    it('warns when ariaLabel is missing', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({ value: 'all', ariaLabel: '' });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('`ariaLabel` is required')
      );
      spy.mockRestore();
    });

    it('warns on fewer than 2 items', () => {
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({
        value: 'all',
        items: [{ value: 'all', label: 'All' }],
      });
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('at least two items')
      );
      spy.mockRestore();
    });
  });

  // ================================================================
  // Destroy contract
  // ================================================================
  describe('Destroy contract', () => {
    it('removes children on destroy', () => {
      const { el, destroy } = render({ value: 'all' });
      expect(el.children.length).toBe(2);
      destroy();
      expect(el.children.length).toBe(0);
    });

    it('disposes the reactive effect on destroy', () => {
      const v = signal<Filter>('all');
      const { el, destroy } = render({ value: () => v() });
      v.set('section');
      destroy();
      v.set('all');
      // Buttons were cleared on destroy — nothing left to assert state on,
      // but importantly no exception was thrown.
      expect(el.children.length).toBe(0);
    });
  });

  // ================================================================
  // Accessibility — axe-core
  // ================================================================
  describe('Accessibility (axe-core)', () => {
    it('default render passes axe', async () => {
      const { container } = render({ value: 'all' });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });

    it('with reactive value passes axe', async () => {
      const v = signal<Filter>('section');
      const { container } = render({ value: () => v() });
      const results = await axe(container);
      expect(results.violations).toEqual([]);
    });
  });
});
