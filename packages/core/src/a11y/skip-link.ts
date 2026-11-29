/** @codex
{
  "id": "pithy.a11y.skip-link",
  "title": "Skip Link Component - WCAG 2.4.1 Bypass Blocks",
  "category": "feature"
}
*/

/**
 * Return type for skip link components
 */
export interface SkipLinkResult {
  /** The rendered DOM element or fragment */
  el: HTMLElement | DocumentFragment;
  /** Cleanup function to dispose event listeners and bindings */
  destroy: () => void;
}

/**
 * Skip Link Configuration
 */
export interface SkipLinkOptions {
  /** ID of the target element to skip to (default: "main-content") */
  targetId?: string;
  /** Text to display in the skip link (default: "Skip to main content") */
  text?: string;
  /** CSS class name for styling (default: "skip-link") */
  className?: string;
}

/** Base styles shared between SkipLink and SkipLinks */
const SKIP_LINK_BASE_CSS = `
  .skip-link {
    position: absolute;
    top: -40px;
    left: 0;
    z-index: 10000;
    padding: 8px 16px;
    background: #000;
    color: #fff;
    text-decoration: none;
    border-radius: 0 0 4px 0;
    font-size: 14px;
    font-weight: 600;
    transition: top 0.2s ease-in-out;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  }

  .skip-link:focus {
    top: 0;
    outline: 2px solid #fff;
    outline-offset: 2px;
  }

  .skip-link:hover {
    background: #222;
  }

  .skip-link:focus-visible {
    top: 0;
  }
`;

// =============================================================================
// Internal helper — creates an anchor with click handler, no <style> element
// =============================================================================

function createSkipAnchor(
  targetId: string,
  text: string,
  className: string
): { anchor: HTMLAnchorElement; cleanup: () => void } {
  let timerId: ReturnType<typeof setTimeout> | null = null;

  function handleClick(event: Event) {
    event.preventDefault();
    const target = document.getElementById(targetId);
    if (target) {
      const originalTabIndex = target.getAttribute('tabindex');
      if (originalTabIndex === null) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus();
      if (timerId !== null) clearTimeout(timerId);
      timerId = setTimeout(() => {
        timerId = null;
        if (originalTabIndex === null) {
          target.removeAttribute('tabindex');
        }
      }, 1000);
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  const anchor = document.createElement('a');
  anchor.href = `#${targetId}`;
  anchor.className = className;
  anchor.textContent = text;
  anchor.addEventListener('click', handleClick);

  return {
    anchor,
    cleanup: () => {
      anchor.removeEventListener('click', handleClick);
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    },
  };
}

// =============================================================================
// Public API
// =============================================================================

/** @codexApi {"parent":"pithy.a11y.skip-link","name":"SkipLink","stability":"stable","signature":"(options?: SkipLinkOptions) => SkipLinkResult"} */
/**
 * Skip Link Component
 * Provides a keyboard-accessible way to bypass repeated content
 * Meets WCAG 2.4.1 Level A requirement
 *
 * @example
 * ```typescript
 * const skipLink = SkipLink({ targetId: 'main-content' });
 * document.body.insertBefore(skipLink.el, document.body.firstChild);
 * ```
 */
export function SkipLink(options: SkipLinkOptions = {}): SkipLinkResult {
  const {
    targetId = 'main-content',
    text = 'Skip to main content',
    className = 'skip-link',
  } = options;

  const { anchor, cleanup } = createSkipAnchor(targetId, text, className);

  const fragment = document.createDocumentFragment();
  fragment.appendChild(anchor);

  const style = document.createElement('style');
  style.textContent = SKIP_LINK_BASE_CSS;
  fragment.appendChild(style);

  return {
    el: fragment,
    destroy: cleanup,
  };
}

/** @codexApi {"parent":"pithy.a11y.skip-link","name":"SkipLinks","stability":"stable","signature":"(links: SkipLinkOptions[]) => SkipLinkResult"} */
/**
 * Create multiple skip links for different page sections
 *
 * @example
 * ```typescript
 * const skipLinks = SkipLinks([
 *   { targetId: 'main-content', text: 'Skip to main content' },
 *   { targetId: 'navigation', text: 'Skip to navigation' },
 *   { targetId: 'footer', text: 'Skip to footer' },
 * ]);
 * ```
 */
export function SkipLinks(links: SkipLinkOptions[]): SkipLinkResult {
  const destroyers: (() => void)[] = [];

  const fragment = document.createDocumentFragment();

  const nav = document.createElement('nav');
  nav.className = 'skip-links';
  nav.setAttribute('aria-label', 'Skip links');
  fragment.appendChild(nav);

  const style = document.createElement('style');
  style.textContent =
    SKIP_LINK_BASE_CSS +
    `
    .skip-links {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 10000;
    }
    .skip-links .skip-link {
      display: block;
      margin-bottom: 4px;
    }
    .skip-links .skip-link:not(:focus) {
      top: -40px;
    }
    .skip-links .skip-link:focus {
      top: var(--skip-offset, 0);
    }
  `;
  fragment.appendChild(style);

  links.forEach((options, index) => {
    const { anchor, cleanup } = createSkipAnchor(
      options.targetId ?? 'main-content',
      options.text ?? 'Skip to main content',
      `skip-link skip-link-${index}`
    );
    anchor.style.setProperty('--skip-offset', `${index * 36}px`);
    nav.appendChild(anchor);
    destroyers.push(cleanup);
  });

  return {
    el: fragment,
    destroy: () => {
      destroyers.forEach(d => d());
    },
  };
}
