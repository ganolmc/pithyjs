// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import { IconButton } from '../src/atoms/actions/icon-button/IconButton';

function render(props: Parameters<typeof IconButton>[0]) {
  const result = IconButton(props);
  document.body.appendChild(result.el);
  return result;
}

describe('<IconButton> Action Component', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a <button> with the accessible name', () => {
    const { el } = render({
      icon: 'palette',
      ariaLabel: 'Design system',
      onClick: () => {},
    });
    expect(el.tagName).toBe('BUTTON');
    expect(el.getAttribute('aria-label')).toBe('Design system');
    expect(el.classList.contains('ui-icon-button')).toBe(true);
  });

  it('warns in DEV when ariaLabel is empty (icon-only button)', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render({ icon: 'palette', ariaLabel: '', onClick: () => {} });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('omits aria-pressed / [data-active] for a plain action button (no pressed prop)', () => {
    const { el } = render({
      icon: 'palette',
      ariaLabel: 'Reset',
      onClick: () => {},
    });
    expect(el.hasAttribute('aria-pressed')).toBe(false);
    expect(el.dataset.active).toBeUndefined();
  });

  it('reflects a static pressed state via aria-pressed + [data-active]', () => {
    const { el } = render({
      icon: 'palette',
      ariaLabel: 'X',
      pressed: true,
      onClick: () => {},
    });
    expect(el.getAttribute('aria-pressed')).toBe('true');
    expect(el.dataset.active).toBe('true');
  });

  it('updates pressed reactively', () => {
    const open = signal(false);
    const { el } = render({
      icon: 'palette',
      ariaLabel: 'X',
      pressed: () => open(),
      onClick: () => {},
    });
    expect(el.getAttribute('aria-pressed')).toBe('false');
    expect(el.dataset.active).toBe('false');
    open.set(true);
    expect(el.getAttribute('aria-pressed')).toBe('true');
    expect(el.dataset.active).toBe('true');
  });

  it('fires onClick on click', () => {
    const onClick = vi.fn();
    const { el } = render({ icon: 'palette', ariaLabel: 'X', onClick });
    el.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('removes its click listener and clears its subtree on destroy', () => {
    const onClick = vi.fn();
    const { el, destroy } = render({
      icon: 'palette',
      ariaLabel: 'X',
      onClick,
    });
    destroy();
    el.click();
    expect(onClick).not.toHaveBeenCalled();
    expect(el.childElementCount).toBe(0);
  });

  it('has no axe violations (icon-only button has an accessible name)', async () => {
    const { el } = render({
      icon: 'palette',
      ariaLabel: 'Design system',
      onClick: () => {},
    });
    const container = document.createElement('div');
    container.appendChild(el);
    document.body.appendChild(container);
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
