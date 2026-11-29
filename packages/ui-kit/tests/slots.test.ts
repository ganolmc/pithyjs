import { describe, it, expect } from 'vitest';
import { captureSlot, extractSlot } from '../src/shared/slots';

describe('captureSlot', () => {
  it('sets data-slot attribute on the element', () => {
    const el = document.createElement('div');
    captureSlot(el, 'media');
    expect(el.getAttribute('data-slot')).toBe('media');
  });

  it('returns the same element for chaining', () => {
    const el = document.createElement('div');
    const result = captureSlot(el, 'footer');
    expect(result).toBe(el);
  });

  it('works with different HTML element types', () => {
    const header = captureSlot(document.createElement('header'), 'header');
    const footer = captureSlot(document.createElement('footer'), 'footer');
    expect(header.getAttribute('data-slot')).toBe('header');
    expect(footer.getAttribute('data-slot')).toBe('footer');
  });

  it('overwrites existing data-slot value', () => {
    const el = document.createElement('div');
    el.setAttribute('data-slot', 'old');
    captureSlot(el, 'new');
    expect(el.getAttribute('data-slot')).toBe('new');
  });
});

describe('extractSlot + captureSlot interop', () => {
  it('extractSlot finds elements marked by captureSlot', () => {
    const fragment = document.createDocumentFragment();
    const media = document.createElement('div');
    captureSlot(media, 'media');
    media.textContent = 'image here';
    fragment.appendChild(media);

    const result = extractSlot(fragment, 'media');
    expect(result).not.toBeNull();
    expect(result!.firstElementChild?.textContent).toBe('image here');
  });

  it('extractSlot returns null for unmatched captureSlot names', () => {
    const fragment = document.createDocumentFragment();
    const el = document.createElement('div');
    captureSlot(el, 'header');
    fragment.appendChild(el);

    expect(extractSlot(fragment, 'footer')).toBeNull();
  });
});
