import { expect } from 'vitest';
import { axe } from 'vitest-axe';

/**
 * Assert that the given element has no axe-core accessibility violations.
 *
 * Runs axe-core on the element and fails the test if any violations are found,
 * with a detailed report of each violation.
 *
 * **Requires `// @vitest-environment jsdom`** at the top of the test file
 * (axe-core is not compatible with happy-dom).
 *
 * @param el - The DOM element to check (must be attached to document.body).
 *   For multi-root DocumentFragments, only the first child element is checked —
 *   wrap in a container and pass that instead to ensure full coverage.
 *
 * @example
 * ```ts
 * test('has no a11y violations', async () => {
 *   const { el } = Button({ variant: 'solid' });
 *   document.body.appendChild(el);
 *   await expectNoA11yViolations(el);
 * });
 * ```
 */
export async function expectNoA11yViolations(
  el: Element | DocumentFragment
): Promise<void> {
  // axe.run needs a concrete Element, not a DocumentFragment.
  // After a DocumentFragment is appended to the DOM its children move out,
  // leaving it empty. Callers should pass the container element instead.
  let target: Element;
  if (el instanceof DocumentFragment) {
    const child = el.firstElementChild;
    if (!child) {
      throw new Error(
        'expectNoA11yViolations: received an empty DocumentFragment — ' +
          'if the fragment was already mounted, pass the container element instead'
      );
    }
    target = child;
  } else {
    target = el;
  }

  const results = await axe(target);
  expect(results).toHaveNoViolations();
}
