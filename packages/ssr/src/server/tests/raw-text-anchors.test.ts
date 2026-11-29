import { describe, it, expect } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { renderToString } from '../render.js';

const render = async (template: string, ctx: Record<string, unknown> = {}) => {
  const App: Component = () => html(template, ctx);
  return (await renderToString({ url: '/', App })).html;
};

describe('renderToString with {{ }} in a raw-text element (BUG-139)', () => {
  it('writes the value without text anchors', async () => {
    expect(await render('<textarea>{{ t }}</textarea>', { t: 'line' })).toMatch(
      /<textarea[^>]*>line<\/textarea>/
    );
  });

  it('writes a signal value and the static text around it', async () => {
    expect(
      await render('<textarea>a {{ t() }} b</textarea>', { t: signal('x') })
    ).toMatch(/<textarea[^>]*>a x b<\/textarea>/);
  });

  it('keeps a leading newline that the value starts with', async () => {
    expect(await render('<textarea>{{ t }}</textarea>', { t: '\nx' })).toMatch(
      /<textarea[^>]*>\n\nx<\/textarea>/
    );
  });

  it.each([
    ['<title>{{ t }}</title>', /<title[^>]*>x<\/title>/],
    ['<style>.a{}{{ t }}</style>', /<style[^>]*>\.a\{\}x<\/style>/],
  ])('writes %s without text anchors', async (template, expected) => {
    expect(await render(template, { t: 'x' })).toMatch(expected);
  });

  it('strips the anchors in a <textarea> inside <foreignObject>', async () => {
    expect(
      await render(
        '<svg><foreignObject><textarea>{{ t }}</textarea></foreignObject></svg>',
        { t: 'x' }
      )
    ).toMatch(/<textarea[^>]*>x<\/textarea>/);
  });

  it.each([
    '<svg><foreignObject><textarea [value]="t"></textarea></foreignObject></svg>',
    '<svg><desc><textarea [value]="t"></textarea></desc></svg>',
    '<svg><title><textarea [value]="t"></textarea></title></svg>',
    '<math><mtext><textarea [value]="t"></textarea></mtext></math>',
    '<math><annotation-xml encoding="text/html"><textarea [value]="t"></textarea></annotation-xml></math>',
  ])(
    'keeps a leading newline at the HTML integration point in %s',
    async template => {
      expect(await render(template, { t: '\nx' })).toMatch(
        /<textarea[^>]*>\n\nx<\/textarea>/
      );
    }
  );

  it('strips the anchors in a <title> inside an SVG <desc>', async () => {
    expect(
      await render('<svg><desc><title>{{ t }}</title></desc></svg>', { t: 'x' })
    ).toMatch(/<desc[^>]*><title[^>]*>x<\/title>/);
  });

  it('keeps the anchors in an SVG <title>, which is not raw text', async () => {
    expect(
      await render('<svg><title>{{ t }}</title></svg>', { t: 'x' })
    ).toContain('<!--t-->x<!--/t-->');
  });

  it('keeps the anchors of text outside a textarea', async () => {
    expect(await render('<p>{{ t }}</p>', { t: 'line' })).toContain(
      '<!--t-->line<!--/t-->'
    );
  });
});
