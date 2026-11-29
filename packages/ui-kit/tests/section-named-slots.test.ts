import { describe, it, expect, beforeAll } from 'vitest';
import { clearRegistry } from '../src/registry/index';
import { registerAll } from '../src/registry/components';
import { renderPage, type PageDef } from '../src/registry/renderer';

// A section that appends its whole projected fragment into one named slot
// must unwrap the registry's `<template data-slot>` wrappers, or the slot
// children exist only as inert template content.
describe('sections render named-slot children live', () => {
  beforeAll(() => {
    clearRegistry();
    registerAll();
  });

  const cases: Array<[string, string, Record<string, unknown>]> = [
    ['ui.hero-section', 'actions', { heading: 'Hi' }],
    ['ui.cta-section', 'actions', { heading: 'Go' }],
    ['ui.contact-section', 'form', { heading: 'Contact' }],
    ['ui.footer-section', 'extras', {}],
    ['ui.faq-section', 'extras', { items: [] }],
    ['ui.features-section', 'extras', { items: [] }],
  ];

  it.each(cases)('%s → %s', async (type, slot, props) => {
    const child =
      slot === 'form'
        ? { type: 'ui.form', props: { ariaLabel: 'Contact form' } }
        : { type: 'ui.button', props: { text: 'Go', as: 'a', href: '/x' } };
    const pageDef: PageDef = {
      schema: 'test/0.1',
      blocks: {
        s: { type, props, slots: { [slot]: ['c'] } },
        c: child,
      },
      pages: [{ id: 'main', title: 'Test', blocks: ['s'] }],
    };
    const root = document.createElement('div');
    document.body.appendChild(root);
    const destroyers = await renderPage(pageDef, 'main', root);
    const live = root.querySelectorAll(slot === 'form' ? 'form' : 'a');
    expect(live.length).toBe(1);
    expect(root.querySelector(`template[data-slot="${slot}"]`)).toBeNull();
    for (const d of destroyers) d();
    root.remove();
  });
});
