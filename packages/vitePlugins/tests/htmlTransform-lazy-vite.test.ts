import { describe, expect, it, vi } from 'vitest';

vi.mock('vite', () => {
  throw new Error('vite was loaded');
});

vi.mock('@babel/traverse', async importOriginal => {
  const mod: any = await importOriginal();
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

describe('htmlTransformPlugin without Vite at runtime', () => {
  it('transforms a .ts template without loading vite', async () => {
    const { htmlTransformPlugin } = await import(
      '../src/htmlTransform/htmlTransform'
    );
    const plugin = htmlTransformPlugin() as any;
    plugin.configResolved({ command: 'build', plugins: [] });
    const result = plugin.transform(
      "import { html } from '@pithyjs/core';\nexport const view = () => html`<p>{{ 1 }}</p>`;",
      '/src/view.ts'
    );
    expect(result.code).toContain('function __f_');
  });
});
