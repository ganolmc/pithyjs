import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

function Card(_props: { label?: unknown }) {
  return html(`<span class="card">card</span>`, {});
}

function mountLoop(template: string, extra: Record<string, unknown> = {}) {
  let forRuns = 0;
  const source = signal([{ id: 1 }, { id: 2 }]);
  const items = () => {
    forRuns++;
    return source();
  };
  const probe = signal('a');

  const result = html(template, {
    items,
    probe,
    Card,
    ...extra,
    __importedIdentifiers: new Set(['Card']),
  });
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);

  return { runsAfterMount: () => forRuns, probe, container };
}

describe('component prop expressions are evaluated untracked', () => {
  it('does not subscribe the enclosing @for effect to a prop-only signal', () => {
    const loop = mountLoop(
      `<div><div @for="(item, i) of items()" track="item.id"><Card label="probe()"></Card></div></div>`
    );

    const before = loop.runsAfterMount();
    loop.probe.set('b');

    expect(loop.runsAfterMount()).toBe(before);
  });

  it('holds when a nested structural directive precedes the component tag', () => {
    const flag = signal(true);
    const loop = mountLoop(
      `<div><div @for="(item, i) of items()" track="item.id"><em @if="flag()">y</em><Card label="probe()"></Card></div></div>`,
      { flag }
    );

    const before = loop.runsAfterMount();
    loop.probe.set('b');

    expect(loop.runsAfterMount()).toBe(before);
  });
});
