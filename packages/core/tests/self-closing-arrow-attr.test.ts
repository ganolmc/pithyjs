import { describe, it, expect } from 'vitest';
import { html } from '../src/runtime/html';

const Dot = () => html(`<i class="dot"></i>`, {});

function render(template: string): HTMLElement {
  const host = document.createElement('div');
  const out = html(template, {
    Dot,
    pick: () => 'danger',
    __importedIdentifiers: new Set(['Dot']),
  });
  host.appendChild((out as { el?: Node }).el ?? (out as unknown as Node));
  return host;
}

describe('a self-closing component tag with `>` inside a quoted attribute', () => {
  it('keeps the siblings after an arrow-function prop', () => {
    const host = render(
      `<div><Dot color="() => pick()" /><span class="after">TEXT</span></div>`
    );
    expect(host.querySelector('.after')?.textContent).toBe('TEXT');
    expect(host.querySelector('.dot')).not.toBeNull();
  });

  it('keeps them after a single-quoted comparison', () => {
    const host = render(
      `<div><Dot when='2 > 1' /><span class="after">TEXT</span></div>`
    );
    expect(host.querySelector('.after')?.textContent).toBe('TEXT');
  });
});
