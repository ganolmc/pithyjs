import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';
import { For as RealFor } from '../src/structural/For';
import { ErrorBoundary as RealErrorBoundary } from '../src/structural/ErrorBoundary';
import { createParity, mount } from './helpers/aotParity';

const calls = { For: 0, ErrorBoundary: 0 };

const For: typeof RealFor = props => {
  calls.For++;
  return RealFor(props);
};
const ErrorBoundary: typeof RealErrorBoundary = props => {
  calls.ErrorBoundary++;
  return RealErrorBoundary(props);
};

/** Runtime-compiled, as every ui-kit `<slot>` wrapper is in a production app. */
function Box() {
  return html('<div class="box"><slot></slot></div>', {});
}

const parity = createParity({ Box, For, ErrorBoundary });

const strip = (node: Element) =>
  node.innerHTML.replace(/ data-[\w-]+="[^"]*"|<!--[^>]*-->/g, '');

afterEach(() => {
  calls.For = 0;
  calls.ErrorBoundary = 0;
  vi.restoreAllMocks();
});

describe('a build projects a child-factory component into a runtime-compiled <slot>', () => {
  for (const [path, render] of [
    ['dev', parity.renderDev],
    ['build', parity.renderAot],
  ] as const) {
    it(`${path}: <For> renders once, without a crash, and stays reactive`, () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const items = signal(['a', 'b']);
      const host = mount(
        render(
          '<section><Box><For list="items"><i>{{ item() }}</i></For></Box></section>',
          { items }
        )
      );

      expect(strip(host)).toBe(
        '<section><div class="box"><i>a</i><i>b</i></div></section>'
      );
      items.set(['a', 'b', 'c']);
      expect(strip(host)).toBe(
        '<section><div class="box"><i>a</i><i>b</i><i>c</i></div></section>'
      );
      expect(calls.For).toBe(1);
      expect(error).not.toHaveBeenCalled();
    });

    it(`${path}: <ErrorBoundary> renders once, without a crash`, () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const host = mount(
        render(
          '<section><Box><ErrorBoundary><i>ok</i></ErrorBoundary></Box></section>',
          {}
        )
      );

      expect(host.querySelector('.box i')?.textContent).toBe('ok');
      expect(calls.ErrorBoundary).toBe(1);
      expect(error).not.toHaveBeenCalled();
    });
  }
});
