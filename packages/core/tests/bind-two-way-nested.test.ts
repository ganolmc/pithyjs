import { describe, it, expect, vi, afterEach } from 'vitest';
import { html } from '../src';
import { signal } from '@pithyjs/signals';

const on = signal(false);

function Panel() {
  return html('<label><input type="checkbox" @bind="on"></label>', { on });
}

afterEach(() => {
  vi.restoreAllMocks();
  on.set(false);
});

describe('@bind inside a component rendered by another template', () => {
  it('is bound once, by the component, with no warning from the outer pass', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rendered = html('<section><Panel></Panel></section>', {
      Panel,
      __importedIdentifiers: new Set(['Panel']),
    });
    const host = document.createElement('div');
    host.append(rendered.el);
    document.body.append(host);
    const box = host.querySelector('input')!;

    expect(warn).not.toHaveBeenCalled();
    on.set(true);
    expect(box.checked).toBe(true);
    box.click();
    expect(on()).toBe(false);
    rendered.destroy();
    host.remove();
  });

  it('leaves a [attr] binding on the same element to the bound-attribute pass', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const label = signal('x');
    const rendered = html(
      '<input @bind="on" type="checkbox" [title]="label()">',
      {
        on,
        label,
      }
    );
    const host = document.createElement('div');
    host.append(rendered.el);

    expect(warn).not.toHaveBeenCalled();
    expect(host.querySelector('input')!.getAttribute('title')).toBe('x');
    rendered.destroy();
  });
});
