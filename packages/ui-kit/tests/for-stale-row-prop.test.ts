import { afterEach, describe, expect, it, vi } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { For } from '../src/structural/For';

const settled = () => Promise.resolve();

function Card(_props: Record<string, unknown>) {
  return html(`<b>card</b>`, {});
}

describe('<For> inside an @for row', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('warns about a component prop reading the outer item', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const gs = signal(['a']);
    const ns = signal([1]);
    const { el } = html(
      `<section @for="g of gs()"><For list="ns"><Card title="g()"></Card></For></section>`,
      { gs, ns, For, Card, __importedIdentifiers: new Set(['For', 'Card']) }
    );
    document.body.appendChild(el);

    gs.set(['z']);
    await settled();

    const stale = warn.mock.calls.filter(call =>
      String(call[0]).includes('in an @for row')
    );
    expect(stale).toHaveLength(1);
  });
});
