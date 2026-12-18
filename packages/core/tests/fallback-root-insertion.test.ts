import { afterEach, describe, expect, it } from 'vitest';
import { signal } from '@pithyjs/signals';
import { registerBoundary } from '../src/compile/binds/bindErrorBoundary';
import { bindComponentTags } from '../src/compile/binds/bindComponentsTags';
import { setStyleProp } from '../src/compile/binds/bindBoundAttributes';
import { html } from '../src/runtime/html';

let errors: ReturnType<typeof signal<Error | null>>;

customElements.define(
  'x-activate',
  class extends HTMLElement {
    connectedCallback() {
      errors.set(new Error('activated'));
    }
  }
);

function Activator() {
  const el = document.createElement('x-activate');
  el.textContent = 'FB';
  return { el, destroy() {} };
}

describe('a component @fallback whose root activates the boundary on insertion', () => {
  const disposers: (() => void)[] = [];
  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    document.body.innerHTML = '';
  });

  it('shows the root, bound on a connected tree', () => {
    errors = signal<Error | null>(null);
    document.body.innerHTML =
      '<div data-error="errors"><i>ok</i><activator data-fallback></activator></div>';
    const boundary = document.body.firstElementChild as Element;
    registerBoundary(boundary, { errors }, disposers);
    bindComponentTags(boundary, { Activator, errors }, disposers);

    const root = boundary.querySelector('x-activate') as HTMLElement | null;
    expect(errors()?.message).toBe('activated');
    expect(root?.isConnected).toBe(true);
    expect(root?.style.display).toBe('');
    expect(boundary.querySelector('i')).toBeNull();
    expect(boundary.querySelector('activator')).toBeNull();

    errors.set(null);
    expect(root?.style.display).toBe('none');
    expect(boundary.querySelector('i')?.textContent).toBe('ok');
    errors.set(new Error('again'));
    expect(root?.style.display).toBe('');
    expect(boundary.querySelector('i')).toBeNull();
  });

  it('leaves a mounted element as it was when replacing with it fails', () => {
    errors = signal<Error | null>(null);
    document.body.innerHTML =
      '<section style="display: flex"><div data-error="errors"><i>ok</i><ancestor data-fallback></ancestor></div></section>';
    const section = document.body.firstElementChild as HTMLElement;
    const boundary = section.firstElementChild as Element;
    const Ancestor = () => ({ el: section, destroy() {} });
    registerBoundary(boundary, { errors }, disposers);
    bindComponentTags(boundary, { Ancestor, errors }, disposers);

    expect(section.style.display).toBe('flex');
    expect(section.hasAttribute('data-fallback')).toBe(false);
    errors.set(new Error('later'));
    expect(section.style.display).toBe('flex');
  });

  it('keeps the mark a mounted element had when replacing with it fails', () => {
    errors = signal<Error | null>(null);
    document.body.innerHTML =
      '<section data-fallback="original"><div data-error="errors"><i>ok</i><ancestor data-fallback></ancestor></div></section>';
    const section = document.body.firstElementChild as HTMLElement;
    const boundary = section.firstElementChild as Element;
    const Ancestor = () => ({ el: section, destroy() {} });
    registerBoundary(boundary, { errors }, disposers);
    bindComponentTags(boundary, { Ancestor, errors }, disposers);

    expect(section.getAttribute('data-fallback')).toBe('original');
  });

  it('keeps the authored display under an owned one when replacing with it fails', () => {
    errors = signal<Error | null>(new Error('early'));
    const tone = signal('color: red');
    document.body.append(
      html('<section style="display: flex" [style]="tone()"></section>', {
        tone,
      }).el as Node
    );
    const section = document.body.firstElementChild as HTMLElement;
    section.innerHTML =
      '<div data-error="errors"><i>ok</i><ancestor data-fallback></ancestor></div>';
    setStyleProp(section, 'display', 'grid');
    const boundary = section.firstElementChild as Element;
    const Ancestor = () => ({ el: section, destroy() {} });
    registerBoundary(boundary, { errors }, disposers);
    bindComponentTags(boundary, { Ancestor, errors }, disposers);

    expect(section.style.display).toBe('grid');
    setStyleProp(section, 'display', null);
    expect(section.style.display).toBe('flex');
  });
});
