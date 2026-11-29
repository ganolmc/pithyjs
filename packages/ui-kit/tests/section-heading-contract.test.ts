/**
 * The section → heading-level contract that `@pithyjs/doctor` depends on.
 *
 * Doctor's `headingLevel()` (`packages/doctor/src/diagnostics.ts`) answers
 * "what level is the FIRST heading this block renders?" for every section
 * type, and feeds the answer to `a11y/heading-hierarchy`. It gets the
 * *default* level from `REGISTRY_META`, which is generated from the PIDL
 * specs — that half cannot drift, and CI enforces it.
 *
 * The other half CAN drift, because it is behaviour rather than data: WHICH
 * heading a section renders first, and WHETHER it renders one at all. Two
 * sections are conditional:
 *
 *   - `FeaturesSection` renders its section heading only when `heading` is
 *     truthy. Without it, the first heading is an *item title* at level + 1.
 *   - `FooterSection` has no section heading of its own; its `headingLevel`
 *     is the link-group title level, rendered only when `groups` is non-empty.
 *
 * Nothing in the type system connects those facts to Doctor's copy of them.
 * This file is that connection: it asserts what each section ACTUALLY renders,
 * so a change to a component's heading behaviour fails here, named, instead of
 * silently making a Doctor diagnostic wrong.
 *
 * **If a test in this file goes red, `headingLevel()` in `@pithyjs/doctor`
 * needs the same change.**
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HeroSection } from '../src/sections/hero/HeroSection';
import { FeaturesSection } from '../src/sections/features/FeaturesSection';
import { CTASection } from '../src/sections/cta/CTASection';
import { ContactSection } from '../src/sections/contact/ContactSection';
import { FaqSection } from '../src/sections/faq/FaqSection';
import { FooterSection } from '../src/sections/footer/FooterSection';
import { resetSectionIdCounter } from '../src/shared/section';
import { REGISTRY_META } from '../src/registry/registry-meta';

vi.stubGlobal(
  'IntersectionObserver',
  vi.fn(() => ({
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
    takeRecords: vi.fn(() => []),
    root: null,
    rootMargin: '',
    thresholds: [],
  }))
);

/** Level of the first `h1`-`h6` the element renders, or `null` if it has none. */
function firstHeadingLevel(el: HTMLElement | DocumentFragment): number | null {
  const h = el.querySelector('h1, h2, h3, h4, h5, h6');
  return h ? Number(h.tagName.slice(1)) : null;
}

/** The `headingLevel` default a spec declares, as Doctor reads it. */
function declaredDefault(type: string): number | undefined {
  const prop = (REGISTRY_META[type]?.props ?? []).find(
    p => p.name === 'headingLevel'
  );
  return typeof prop?.default === 'number' ? prop.default : undefined;
}

beforeEach(() => {
  resetSectionIdCounter();
});

describe('section heading contract (consumed by @pithyjs/doctor)', () => {
  describe('the declared default IS the level rendered', () => {
    const cases: Array<{
      type: string;
      expected: number;
      render: () => { el: HTMLElement | DocumentFragment; destroy: () => void };
    }> = [
      {
        type: 'ui.hero-section',
        expected: 1,
        render: () => HeroSection({ heading: 'Hero' }),
      },
      {
        type: 'ui.features-section',
        expected: 2,
        render: () => FeaturesSection({ heading: 'Features', items: [] }),
      },
      {
        type: 'ui.cta-section',
        expected: 2,
        render: () => CTASection({ heading: 'CTA' }),
      },
      {
        type: 'ui.contact-section',
        expected: 2,
        render: () => ContactSection({ heading: 'Contact' }),
      },
      {
        type: 'ui.faq-section',
        expected: 2,
        render: () => FaqSection({ heading: 'FAQ', items: [] }),
      },
    ];

    for (const { type, expected, render } of cases) {
      it(`${type} renders h${expected}, and its spec declares ${expected}`, () => {
        // Both halves must agree: what the component renders, and what Doctor
        // will read out of the registry. A mismatch means one of them moved.
        expect(declaredDefault(type)).toBe(expected);

        const { el, destroy } = render();
        try {
          expect(firstHeadingLevel(el)).toBe(expected);
        } finally {
          destroy();
        }
      });
    }
  });

  describe('conditional sections — the part Doctor hardcodes', () => {
    it('features WITH a heading renders the section heading at its own level', () => {
      const { el, destroy } = FeaturesSection({
        heading: 'Features',
        items: [{ title: 'One', description: 'First' }],
      });
      try {
        expect(firstHeadingLevel(el)).toBe(2);
      } finally {
        destroy();
      }
    });

    it('features WITHOUT a heading falls through to an item title at level + 1', () => {
      const { el, destroy } = FeaturesSection({
        items: [{ title: 'One', description: 'First' }],
      });
      try {
        expect(firstHeadingLevel(el)).toBe(3);
      } finally {
        destroy();
      }
    });

    it('features with neither a heading nor items renders no heading at all', () => {
      const { el, destroy } = FeaturesSection({ items: [] });
      try {
        expect(firstHeadingLevel(el)).toBeNull();
      } finally {
        destroy();
      }
    });

    it('footer has no section heading — its first heading is a group title', () => {
      const { el, destroy } = FooterSection({
        brandName: 'Acme',
        groups: [{ title: 'Product', links: [{ label: 'Docs', href: '/d' }] }],
      });
      try {
        // 3 is the group-title level, not a section heading. The distinction
        // matters: Doctor must not treat a footer as opening an h3 section.
        expect(declaredDefault('ui.footer-section')).toBe(3);
        expect(firstHeadingLevel(el)).toBe(3);
      } finally {
        destroy();
      }
    });

    it('footer without groups renders no heading at all', () => {
      const { el, destroy } = FooterSection({ brandName: 'Acme' });
      try {
        expect(firstHeadingLevel(el)).toBeNull();
      } finally {
        destroy();
      }
    });
  });

  describe('invalid headingLevel — the default does NOT apply', () => {
    // Sections destructure `headingLevel: rawLevel = D`, which fires only for
    // `undefined`, then call clampHeadingLevel, which tests Number.isFinite
    // and does NOT coerce. So anything that is not a finite number renders
    // h2 — not the per-type default, and not a parsed numeric string.
    // Doctor's sectionLevelFromProps() has to agree with this exactly.
    const invalid: Array<[string, unknown]> = [
      ['a bogus string', 'bogus'],
      ['a NUMERIC string', '3'],
      ['null', null],
      ['a boolean', true],
      ['NaN', Number.NaN],
    ];

    for (const [label, value] of invalid) {
      it(`hero with ${label} renders h2, not h1 from its default`, () => {
        const { el, destroy } = HeroSection({
          heading: 'Hero',
          headingLevel: value as number,
        });
        try {
          expect(firstHeadingLevel(el)).toBe(2);
        } finally {
          destroy();
        }
      });
    }

    it('footer with a bogus level renders h2, not h3 from its default', () => {
      const { el, destroy } = FooterSection({
        brandName: 'Acme',
        groups: [{ title: 'Product', links: [{ label: 'Docs', href: '/d' }] }],
        headingLevel: 'nope' as unknown as number,
      });
      try {
        expect(firstHeadingLevel(el)).toBe(2);
      } finally {
        destroy();
      }
    });

    it('an out-of-range level clamps rather than falling back', () => {
      const { el, destroy } = HeroSection({
        heading: 'Hero',
        headingLevel: 99,
      });
      try {
        expect(firstHeadingLevel(el)).toBe(6);
      } finally {
        destroy();
      }
    });
  });

  it('every section spec declares a headingLevel default', () => {
    // Doctor returns null for a section whose spec declares no `headingLevel`,
    // making it invisible to a11y/heading-hierarchy — the exact bug this work
    // fixed. A new section that forgets the prop reintroduces it, so assert
    // the whole domain rather than the six known ids.
    const sections = Object.values(REGISTRY_META).filter(
      m => m.domain === 'sections'
    );
    expect(sections.length).toBeGreaterThan(0);

    const missing = sections
      .filter(m => declaredDefault(m.id) === undefined)
      .map(m => m.id);
    expect(missing).toEqual([]);
  });
});
