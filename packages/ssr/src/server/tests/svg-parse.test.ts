import { describe, it, expect, vi } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import { renderToString } from '../render.js';

const render = async (template: string, ctx: Record<string, unknown> = {}) => {
  const App: Component = () => html(template, ctx);
  return (await renderToString({ url: '/', App })).html;
};

describe('renderToString with SVG parsing (BUG-114, BUG-121)', () => {
  it.each([
    ['<svg><a [HREF]="u"><circle r="2"></circle></a></svg>', /href=/i],
    [
      '<svg><a [xlink:Href]="u"><circle r="2"></circle></a></svg>',
      /xlink:href=/i,
    ],
    ['<svg><A [href]="u"><circle r="2"></circle></A></svg>', /href=/i],
    ['<svg><set [To]="u"></set></svg>', /\sto=/i],
  ])('rejects a script URL in %s whatever its case', async (template, attr) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = await render(template, { u: 'javascript:alert(1)' });
      expect(out).not.toContain('javascript:');
      expect(out).not.toMatch(attr);
    } finally {
      warn.mockRestore();
    }
  });

  it('keeps the spelling of a bound camelCase SVG attribute', async () => {
    expect(
      await render('<svg [viewBox]="v"></svg>', { v: '0 0 1 1' })
    ).toContain('viewBox="0 0 1 1"');
  });

  it.each([
    '<svg><template><script>window.hits = 1</script><rect></rect></template></svg>',
    '<g><template><script>window.hits = 1</script></template></g>',
    '<svg><Template><script>window.hits = 1</script></Template></svg>',
  ])('emits %s as an empty template', async template => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const out = await render(template);
      expect(out).toMatch(/<template[^>]*><\/template>/);
      expect(out).not.toContain('<script');
    } finally {
      warn.mockRestore();
    }
  });

  it('keeps a leading textarea newline inside template content', async () => {
    const out = await render(
      '<div><template><textarea>\n\nx</textarea></template></div>'
    );
    expect(out).toMatch(/<textarea[^>]*>\n\nx<\/textarea>/);
  });
});

describe('renderToString with a bound non-camelCase name on SVG', () => {
  it('writes [tabIndex] as tabindex', async () => {
    const App: Component = () =>
      html('<svg><g [tabIndex]="t"></g></svg>', { t: 0 });
    const out = (await renderToString({ url: '/', App })).html;
    expect(out).toContain('tabindex="0"');
    expect(out).not.toContain('tabIndex');
  });
});
