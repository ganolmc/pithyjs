import { describe, it, expect, vi, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { computed, signal } from '@pithyjs/signals';
import { Popover, type PopoverProps } from '../src/organisms/feedback/Popover';
import { captureMountFailure } from './mount-failure';

const flush = () => Promise.resolve();

function menuContent(menuWidth = 200) {
  const el = document.createElement('div');
  el.className = 'pop-content';
  const input = document.createElement('input');
  input.type = 'text';
  input.setAttribute('aria-label', 'Search');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Action';
  el.append(input, btn);
  Object.defineProperty(el, 'offsetWidth', {
    value: menuWidth,
    configurable: true,
  });
  for (const node of [input, btn]) {
    Object.defineProperty(node, 'offsetWidth', {
      value: 20,
      configurable: true,
    });
    Object.defineProperty(node, 'offsetHeight', {
      value: 20,
      configurable: true,
    });
  }
  return { el, destroy: vi.fn() };
}

function mockAnchor(rect: Partial<DOMRect>) {
  const el = document.createElement('div');
  el.getBoundingClientRect = () =>
    ({
      top: 0,
      bottom: 40,
      left: 0,
      right: 0,
      width: 0,
      height: 40,
      x: 0,
      y: 0,
      ...rect,
    }) as DOMRect;
  return el;
}

function setInnerWidth(value: number) {
  Object.defineProperty(window, 'innerWidth', {
    value,
    configurable: true,
    writable: true,
  });
}

const originalInnerWidth = window.innerWidth;
const handles: Array<{ destroy: () => void }> = [];

function mount(overrides: Partial<PopoverProps> = {}) {
  const open = signal(false);
  const onClose = vi.fn(() => open.set(false));
  const anchor = overrides.anchorRef
    ? undefined
    : mockAnchor({ bottom: 40, left: 100, right: 300, width: 100 });
  const handle = Popover({
    open: () => open(),
    anchorRef: () => anchor ?? null,
    onClose,
    content: () => menuContent(),
    ...overrides,
  });
  handles.push(handle);
  return { open, onClose, anchor, handle };
}

const menu = () => document.querySelector<HTMLElement>('.pop-content');

describe('<Popover> content setup ownership', () => {
  it('disposes what the content factory created outside its own teardown', async () => {
    const source = signal(0);
    let recomputes = 0;

    const { open } = mount({
      content: () => {
        computed(() => {
          recomputes += 1;
          return source();
        }).subscribe(() => {});
        return menuContent();
      },
    });

    open.set(true);
    await flush();

    source.set(1);
    const afterOpen = recomputes;
    expect(afterOpen, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    open.set(false);
    await flush();

    source.set(2);
    expect(recomputes, 'the content setup outlived the popover').toBe(
      afterOpen
    );
  });
});
const backdrop = () =>
  document.querySelector<HTMLElement>('.ui-popover-backdrop');

afterEach(() => {
  while (handles.length) handles.pop()!.destroy();
  document.body.innerHTML = '';
  setInnerWidth(originalInnerWidth);
});

describe('<Popover> Anchored Overlay Component', () => {
  it('is not mounted while closed and mounts backdrop + content on open', async () => {
    const { open } = mount();
    await flush();
    expect(menu()).toBeNull();
    expect(backdrop()).toBeNull();

    open.set(true);
    await flush();
    expect(menu()).not.toBeNull();
    expect(backdrop()).not.toBeNull();
    expect(menu()!.classList.contains('ui-popover')).toBe(true);

    open.set(false);
    await flush();
    expect(menu()).toBeNull();
    expect(backdrop()).toBeNull();
  });

  it('sets menuId as id on the content element', async () => {
    const { open } = mount({ menuId: 'overflow-menu' });
    open.set(true);
    await flush();
    expect(menu()!.id).toBe('overflow-menu');
  });

  it('positions with align="right" anchoring to the anchor right edge', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, right: 300 });
    const { open } = mount({ align: 'right', anchorRef: () => anchor });
    open.set(true);
    await flush();
    const m = menu()!;
    expect(m.style.top).toBe('48px');
    expect(m.style.right).toBe('90px');
    expect(m.style.left).toBe('auto');
  });

  it('positions with align="center" centered on the anchor', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, left: 100, width: 100 });
    const { open } = mount({ align: 'center', anchorRef: () => anchor });
    open.set(true);
    await flush();
    const m = menu()!;
    expect(m.style.left).toBe('50px');
    expect(m.style.right).toBe('auto');
  });

  it('positions with align="start" at the anchor left edge', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, left: 40 });
    const { open } = mount({ align: 'start', anchorRef: () => anchor });
    open.set(true);
    await flush();
    expect(menu()!.style.left).toBe('40px');
  });

  it('clamps to the viewport gutter when the anchor is off-screen left', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, left: -50 });
    const { open } = mount({ align: 'start', anchorRef: () => anchor });
    open.set(true);
    await flush();
    expect(menu()!.style.left).toBe('8px');
  });

  it('clamps to the max-left when the anchor is off-screen right', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, left: 380 });
    const { open } = mount({ align: 'start', anchorRef: () => anchor });
    open.set(true);
    await flush();
    expect(menu()!.style.left).toBe('182px');
  });

  it('clamps align="right" so an off-screen-left anchor keeps the menu on-screen', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, right: -100 });
    const { open } = mount({ align: 'right', anchorRef: () => anchor });
    open.set(true);
    await flush();
    expect(menu()!.style.right).toBe('182px');
  });

  it('clamps align="right" to the viewport gutter when the anchor is near the edge', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, right: 388 });
    const { open } = mount({ align: 'right', anchorRef: () => anchor });
    open.set(true);
    await flush();
    expect(menu()!.style.right).toBe('8px');
  });

  it('does not lock body scroll while open (reposition-on-scroll must work)', async () => {
    const { open } = mount();
    open.set(true);
    await flush();
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('repositions on scroll without closing', async () => {
    setInnerWidth(390);
    let right = 300;
    const anchor = mockAnchor({ bottom: 40, right });
    anchor.getBoundingClientRect = () =>
      ({ bottom: 40, right, left: 0, width: 0, top: 0, height: 40 }) as DOMRect;
    const { open, onClose } = mount({
      align: 'right',
      anchorRef: () => anchor,
    });
    open.set(true);
    await flush();
    expect(menu()!.style.right).toBe('90px');

    right = 350;
    window.dispatchEvent(new Event('scroll'));
    expect(menu()!.style.right).toBe('40px');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('repositions on resize without closing', async () => {
    setInnerWidth(390);
    const anchor = mockAnchor({ bottom: 40, right: 300 });
    const { open, onClose } = mount({
      align: 'right',
      anchorRef: () => anchor,
    });
    open.set(true);
    await flush();
    expect(menu()!.style.right).toBe('90px');

    setInnerWidth(500);
    window.dispatchEvent(new Event('resize'));
    expect(menu()!.style.right).toBe('200px');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const { open, onClose } = mount();
    open.set(true);
    await flush();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    await flush();
    expect(menu()).toBeNull();
  });

  it('consumes Escape so it does not reach other document handlers', async () => {
    const other = vi.fn();
    document.addEventListener('keydown', other);
    const { open, onClose } = mount();
    open.set(true);
    await flush();
    menu()!
      .querySelector('input')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    document.removeEventListener('keydown', other);
  });

  it('traps focus: Tab on the last focusable wraps back to the first', async () => {
    const { open } = mount();
    open.set(true);
    await flush();
    const input = menu()!.querySelector('input')!;
    const button = menu()!.querySelector('button')!;
    button.focus();
    expect(document.activeElement).toBe(button);
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })
    );
    expect(document.activeElement).toBe(input);
  });

  it('closes on backdrop pointerdown', async () => {
    const { open, onClose } = mount();
    open.set(true);
    await flush();
    backdrop()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('focuses initialFocus target on open and restores focus on close', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { open } = mount({
      initialFocus: menuEl => menuEl.querySelector<HTMLInputElement>('input'),
    });
    open.set(true);
    await flush();
    expect(document.activeElement).toBe(menu()!.querySelector('input'));

    open.set(false);
    await flush();
    expect(document.activeElement).toBe(trigger);
  });

  it('focuses the first focusable when no initialFocus is given', async () => {
    const { open } = mount();
    open.set(true);
    await flush();
    expect(document.activeElement).toBe(menu()!.querySelector('input'));
  });

  it('destroy() unmounts and removes listeners without throwing', async () => {
    const { open, onClose, handle } = mount();
    open.set(true);
    await flush();
    expect(menu()).not.toBeNull();

    expect(() => handle.destroy()).not.toThrow();
    expect(menu()).toBeNull();
    expect(backdrop()).toBeNull();

    expect(() => {
      window.dispatchEvent(new Event('scroll'));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    }).not.toThrow();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('mounts once a late-populating anchor becomes available (anchorRef is tracked)', async () => {
    const open = signal(true);
    const anchorSig = signal<HTMLElement | null>(null);
    const onClose = vi.fn();
    const handle = Popover({
      open: () => open(),
      anchorRef: () => anchorSig(),
      onClose,
      content: () => menuContent(),
    });
    handles.push(handle);

    await flush();
    expect(menu()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);

    anchorSig.set(
      mockAnchor({ bottom: 40, left: 100, right: 300, width: 100 })
    );
    await flush();

    expect(menu()).not.toBeNull();
    expect(backdrop()).not.toBeNull();
  });

  it('unmounts and closes when the anchor disappears while open', async () => {
    const open = signal(true);
    const anchorSig = signal<HTMLElement | null>(
      mockAnchor({ bottom: 40, left: 100, right: 300, width: 100 })
    );
    const onClose = vi.fn();
    const handle = Popover({
      open: () => open(),
      anchorRef: () => anchorSig(),
      onClose,
      content: () => menuContent(),
    });
    handles.push(handle);

    await flush();
    expect(menu()).not.toBeNull();

    anchorSig.set(null);
    await flush();

    expect(menu()).toBeNull();
    expect(backdrop()).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  describe('Accessibility (axe-core)', () => {
    it('open popover passes axe', async () => {
      const { open } = mount();
      open.set(true);
      await flush();
      const results = await axe(document.body, {
        rules: { region: { enabled: false } },
      });
      expect(results.violations).toEqual([]);
    });
  });
});

describe('<Popover> mount is a transaction', () => {
  it('releases content and its setup root when a mount step throws', async () => {
    const source = signal(0);
    let recomputes = 0;
    const destroy = vi.fn();

    const { open, handle } = mount({
      content: () => {
        computed(() => {
          recomputes += 1;
          return source();
        }).subscribe(() => {});
        const el = document.createElement('div');
        // The first thing mount touches after the factory returns.
        Object.defineProperty(el, 'classList', {
          get() {
            throw new Error('classList blew up');
          },
        });
        return { el, destroy };
      },
    });

    const escaped = await captureMountFailure(() => open.set(true));
    handles.splice(handles.indexOf(handle), 1);

    expect(escaped).toHaveLength(1);
    expect(
      destroy,
      'content destroy was dropped on the failed mount'
    ).toHaveBeenCalledTimes(1);

    source.set(1);
    const afterFailure = recomputes;
    source.set(2);
    expect(recomputes, 'the content setup root outlived the failed mount').toBe(
      afterFailure
    );
  });
});
