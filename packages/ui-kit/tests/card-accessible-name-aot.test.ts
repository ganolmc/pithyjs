// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { signal } from '@pithyjs/signals';

vi.mock('@babel/traverse', async importOriginal => {
  const mod = (await importOriginal()) as Record<string, unknown>;
  const traverseFn = mod.default ?? mod;
  return { ...mod, default: { default: traverseFn } };
});

import { Card } from '../src/organisms/content/Card';
import { Heading } from '../src/atoms/content/heading/Heading';
import { createParity, mount, unmount } from './helpers/aotParity';

const { renderAot, renderDev } = createParity({ Card, Heading });

const header =
  '<header data-slot="header"><Heading level="3">Q3</Heading></header>';

const shapes = [
  { name: 'a plain card', template: `<Card>${header}</Card>` },
  {
    name: 'a clickable card',
    template: `<Card clickable="true" href="'/q3'">${header}</Card>`,
  },
  {
    name: 'a heading that is the slot element',
    template: `<Card><Heading data-slot="header" level="3">Q3</Heading></Card>`,
  },
  {
    name: 'a card inside @if',
    template: `<div><Card @if="on()">${header}</Card></div>`,
  },
];

describe.each([
  ['build', renderAot],
  ['dev', renderDev],
] as const)('<Card> named by a projected <Heading> (%s)', (_path, render) => {
  it.each(shapes)('$name', ({ template }) => {
    const host = mount(render(template, { on: signal(true) }));

    const heading = host.querySelector('article.ui-card h3');
    expect(heading?.id).toBeTruthy();
    expect(
      host.querySelector('article.ui-card')!.getAttribute('aria-labelledby')
    ).toBe(heading!.id);

    unmount(host);
  });
});
