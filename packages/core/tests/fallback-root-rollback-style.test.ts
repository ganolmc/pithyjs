// @vitest-environment jsdom
// Happy DOM drops an empty style attribute; a browser and jsdom keep it.
import { afterEach, expect, it } from 'vitest';
import { signal } from '@pithyjs/signals';
import { registerBoundary } from '../src/compile/binds/bindErrorBoundary';
import { bindComponentTags } from '../src/compile/binds/bindComponentsTags';

const disposers: (() => void)[] = [];
afterEach(() => {
  for (const dispose of disposers.splice(0)) dispose();
  document.body.innerHTML = '';
});

it('leaves no style attribute on a mounted element that had none when replacing with it fails', () => {
  const errors = signal<Error | null>(null);
  document.body.innerHTML =
    '<section><div data-error="errors"><i>ok</i><ancestor data-fallback></ancestor></div></section>';
  const section = document.body.firstElementChild as HTMLElement;
  const boundary = section.firstElementChild as Element;
  const Ancestor = () => ({ el: section, destroy() {} });
  registerBoundary(boundary, { errors }, disposers);
  bindComponentTags(boundary, { Ancestor, errors }, disposers);

  expect(section.getAttribute('style')).toBeNull();
});
