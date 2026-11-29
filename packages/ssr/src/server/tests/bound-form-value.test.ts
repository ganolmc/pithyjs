import { describe, it, expect } from 'vitest';
import { html, type Component } from '@pithyjs/core';
import { renderToString } from '../render.js';

describe('renderToString with a bound form value', () => {
  it('writes the content of a textarea', async () => {
    const App: Component = () =>
      html('<textarea [value]="text"></textarea>', { text: 'hello' });

    const result = await renderToString({ url: '/', App });

    expect(result.html).toMatch(/<textarea[^>]*>hello<\/textarea>/);
  });

  it('keeps the leading newline of a textarea value', async () => {
    const App: Component = () =>
      html('<textarea [value]="text"></textarea>', { text: '\nhello' });

    const result = await renderToString({ url: '/', App });

    expect(result.html).toMatch(/<textarea[^>]*>\n\nhello<\/textarea>/);
  });

  it.each([
    ['CRLF', '\r\nhello'],
    ['CR', '\rhello'],
  ])('keeps a leading %s newline of a textarea value', async (_, text) => {
    const App: Component = () =>
      html('<textarea [value]="text"></textarea>', { text });

    const result = await renderToString({ url: '/', App });

    expect(result.html).toMatch(/<textarea[^>]*>\n\r/);
  });

  it('marks the bound option of a select as selected', async () => {
    const App: Component = () =>
      html(
        '<select [value]="pick"><option value="a">A</option><option value="b">B</option></select>',
        { pick: 'b' }
      );

    const result = await renderToString({ url: '/', App });

    const options = result.html.match(/<option[^>]*>/g) ?? [];

    expect(options).toHaveLength(2);
    expect(options[0]).not.toMatch(/\sselected/);
    expect(options[1]).toMatch(/\sselected/);
  });

  it('leaves out the value attribute of an input bound to null', async () => {
    const App: Component = () =>
      html('<input [value]="text" />', { text: null });

    const result = await renderToString({ url: '/', App });

    expect(result.html).toMatch(/<input/);
    expect(result.html).not.toMatch(/\svalue=/);
  });
});
