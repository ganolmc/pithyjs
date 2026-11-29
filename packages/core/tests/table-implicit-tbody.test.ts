import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';

describe('implicit <tbody> table content', () => {
  it('renders row/cell content and interpolation when <tbody> is omitted', () => {
    const name = signal('Ada');
    const { el } = html(`<table><tr><td>{{ name() }}</td></tr></table>`, {
      name,
    });

    const td = (el as ParentNode).querySelector('td');
    expect(td).not.toBeNull();
    expect(td!.textContent).toContain('Ada');
  });
});
