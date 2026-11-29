import { describe, it, expect, afterEach } from 'vitest';
import { SkipLink, SkipLinks } from '../src/a11y/skip-link';

describe('SkipLink', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should render a skip link with default options', () => {
    const result = SkipLink();
    document.body.appendChild(result.el);

    const link = document.querySelector('a.skip-link') as HTMLAnchorElement;
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('#main-content');
    expect(link.textContent?.trim()).toBe('Skip to main content');
  });

  it('should render a skip link with custom options', () => {
    const result = SkipLink({
      targetId: 'nav',
      text: 'Skip to nav',
      className: 'custom-skip',
    });

    document.body.appendChild(result.el);
    const link = document.querySelector('a.custom-skip') as HTMLAnchorElement;

    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('#nav');
    expect(link.textContent?.trim()).toBe('Skip to nav');
  });

  // @codex:example pithy.a11y.skip-link
  it('should focus target element on click', () => {
    // Create a target element
    const target = document.createElement('div');
    target.id = 'main-content';
    document.body.appendChild(target);

    const result = SkipLink();
    document.body.appendChild(result.el);

    const link = document.querySelector('a.skip-link') as HTMLAnchorElement;
    expect(link).not.toBeNull();

    // Click the skip link
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
    });
    link.dispatchEvent(clickEvent);

    // Target should have received focus (tabindex set temporarily)
    expect(target.getAttribute('tabindex')).toBe('-1');
  });
});

describe('SkipLinks', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  // @codex:example pithy.a11y.skip-link
  it('should render multiple skip links with working event handlers', () => {
    // Create target elements
    const main = document.createElement('div');
    main.id = 'main-content';
    document.body.appendChild(main);

    const nav = document.createElement('nav');
    nav.id = 'navigation';
    document.body.appendChild(nav);

    const result = SkipLinks([
      { targetId: 'main-content', text: 'Skip to main' },
      { targetId: 'navigation', text: 'Skip to nav' },
    ]);
    document.body.appendChild(result.el);

    const links = document.querySelectorAll('nav.skip-links a');
    expect(links.length).toBe(2);

    // Verify text content is rendered (not raw {{ text }})
    expect(links[0].textContent?.trim()).toBe('Skip to main');
    expect(links[1].textContent?.trim()).toBe('Skip to nav');

    // Verify hrefs
    expect(links[0].getAttribute('href')).toBe('#main-content');
    expect(links[1].getAttribute('href')).toBe('#navigation');

    // Verify event handlers work (not dropped by outerHTML serialization)
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
    });
    links[0].dispatchEvent(clickEvent);
    expect(main.getAttribute('tabindex')).toBe('-1');
  });

  it('should apply correct CSS classes per index', () => {
    const result = SkipLinks([
      { targetId: 'a', text: 'A' },
      { targetId: 'b', text: 'B' },
    ]);
    document.body.appendChild(result.el);

    const links = document.querySelectorAll('nav.skip-links a');
    expect(links[0].classList.contains('skip-link-0')).toBe(true);
    expect(links[1].classList.contains('skip-link-1')).toBe(true);
  });

  it('should dispose event listeners on destroy', () => {
    const target = document.createElement('div');
    target.id = 'main-content';
    document.body.appendChild(target);

    const result = SkipLinks([{ targetId: 'main-content', text: 'A' }]);
    document.body.appendChild(result.el);

    const link = document.querySelector(
      'nav.skip-links a'
    ) as HTMLAnchorElement;
    expect(link).not.toBeNull();

    // Click should work before destroy
    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );
    expect(target.getAttribute('tabindex')).toBe('-1');
    target.removeAttribute('tabindex');

    // After destroy, bindings are disposed
    result.destroy();

    // DOM nodes remain (destroy only disposes bindings, not DOM)
    expect(document.querySelectorAll('nav.skip-links a').length).toBe(1);

    // Click after destroy should no longer trigger the handler
    link.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true })
    );
    expect(target.getAttribute('tabindex')).toBeNull();
  });

  it('should not inject duplicate style tags per link', () => {
    const result = SkipLinks([
      { targetId: 'a', text: 'A' },
      { targetId: 'b', text: 'B' },
      { targetId: 'c', text: 'C' },
    ]);
    document.body.appendChild(result.el);

    // Only the wrapper's style block should exist, not one per child
    const navStyles = document.querySelectorAll('nav.skip-links style');
    expect(navStyles.length).toBe(0);
  });

  it('should wrap links in a nav element with proper aria-label', () => {
    const result = SkipLinks([{ targetId: 'main', text: 'Main' }]);
    document.body.appendChild(result.el);

    const nav = document.querySelector('nav.skip-links');
    expect(nav).not.toBeNull();
    expect(nav?.getAttribute('aria-label')).toBe('Skip links');
  });
});
