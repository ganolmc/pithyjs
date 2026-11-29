import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  afterAll,
} from 'vitest';
import { ENTRANCE_CLASSES } from '../src/sections/entrance';
import type { EntrancePreset } from '../src/shared/entrance-config';
import { HeroSection } from '../src/sections/hero/HeroSection';
import { FeaturesSection } from '../src/sections/features/FeaturesSection';
import { CTASection } from '../src/sections/cta/CTASection';
import { ContactSection } from '../src/sections/contact/ContactSection';
import { FaqSection } from '../src/sections/faq/FaqSection';
import { FooterSection } from '../src/sections/footer/FooterSection';

/* ------------------------------------------------------------------ */
/*  BUG-010                                                            */
/*                                                                     */
/*  Every section template calls observeEntrance() on mount. Under a   */
/*  static render @pithyjs/ssr installs a happy-dom window on           */
/*  globalThis — IntersectionObserver included — so the `typeof`        */
/*  feature checks inside observeEntrance() cannot tell a server from   */
/*  a browser. The enter class (opacity: 0) is therefore serialized     */
/*  into the emitted HTML while .ui-section-visible, which only         */
/*  arrives from the observer callback, never is. On a zero-script      */
/*  page that band is permanently invisible.                           */
/*                                                                     */
/*  Symmetric code is not symmetric coverage: every section is         */
/*  asserted here, across every preset, and FeaturesSection's grid is   */
/*  asserted separately from its section root because it is a second,   */
/*  independent observeEntrance() call site.                           */
/* ------------------------------------------------------------------ */

const mockObserve = vi.fn();
const mockUnobserve = vi.fn();
const mockDisconnect = vi.fn();

vi.stubGlobal(
  'IntersectionObserver',
  vi.fn(() => ({
    observe: mockObserve,
    unobserve: mockUnobserve,
    disconnect: mockDisconnect,
  }))
);

/* ------------------------------------------------------------------ */
/*  __PITHY_SSR__ save / restore                                       */
/* ------------------------------------------------------------------ */

function setSSR(value: boolean | undefined): void {
  const g = globalThis as Record<string, unknown>;
  if (value === undefined) delete g.__PITHY_SSR__;
  else g.__PITHY_SSR__ = value;
}

const previousSSRFlag = (globalThis as Record<string, unknown>)
  .__PITHY_SSR__ as boolean | undefined;

const ALL_PRESETS: readonly EntrancePreset[] = [
  'none',
  'subtle',
  'standard',
  'expressive',
];

function setPreset(preset: EntrancePreset): void {
  document.documentElement.setAttribute('data-entrance', preset);
}

/* ------------------------------------------------------------------ */
/*  Section fixtures — one minimal mount per template                  */
/* ------------------------------------------------------------------ */

interface Mounted {
  el: HTMLElement;
  destroy: () => void;
}

interface SectionCase {
  /** Template name, used only for test titles. */
  name: string;
  /** Mounts the section with the smallest props that render real content. */
  mount: () => Mounted;
  /** A content string that MUST survive into the rendered subtree. */
  content: string;
}

const SECTION_CASES: readonly SectionCase[] = [
  {
    name: 'HeroSection',
    mount: () =>
      HeroSection({ heading: 'HeroHeadingProbe', subheading: 'HeroSubProbe' }),
    content: 'HeroHeadingProbe',
  },
  {
    name: 'FeaturesSection',
    mount: () =>
      FeaturesSection({
        heading: 'FeaturesHeadingProbe',
        items: [
          { title: 'FeatureOneProbe', description: 'FeatureOneDescProbe' },
          { title: 'FeatureTwoProbe', description: 'FeatureTwoDescProbe' },
        ],
      }),
    content: 'FeatureTwoDescProbe',
  },
  {
    name: 'CTASection',
    mount: () => CTASection({ heading: 'CtaHeadingProbe' }),
    content: 'CtaHeadingProbe',
  },
  {
    name: 'ContactSection',
    mount: () =>
      ContactSection({
        heading: 'ContactHeadingProbe',
        contacts: [
          {
            label: 'Email',
            value: 'ContactValueProbe',
            href: 'mailto:probe@example.com',
          },
        ],
      }),
    content: 'ContactValueProbe',
  },
  {
    name: 'FaqSection',
    mount: () =>
      FaqSection({
        heading: 'FaqHeadingProbe',
        items: [{ question: 'FaqQuestionProbe', answer: 'FaqAnswerProbe' }],
      }),
    content: 'FaqAnswerProbe',
  },
  {
    name: 'FooterSection',
    mount: () =>
      FooterSection({
        groups: [
          {
            title: 'FooterGroupProbe',
            links: [{ label: 'FooterLinkProbe', href: '/probe' }],
          },
        ],
      }),
    content: 'FooterLinkProbe',
  },
];

/** Every element in the subtree (root included) carrying an entrance class. */
function entranceClassedElements(root: HTMLElement): string[] {
  const hits: string[] = [];
  const visit = (node: Element): void => {
    for (const cls of ENTRANCE_CLASSES) {
      if (node.classList.contains(cls)) {
        hits.push(`${node.tagName.toLowerCase()}.${cls}`);
      }
    }
    for (const child of Array.from(node.children)) visit(child);
  };
  visit(root);
  return hits;
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

describe('section templates — static render emits no entrance classes (BUG-010)', () => {
  let mounted: Mounted | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    mockObserve.mockClear();
    mockUnobserve.mockClear();
    mockDisconnect.mockClear();
    (IntersectionObserver as unknown as ReturnType<typeof vi.fn>).mockClear();
  });

  afterEach(() => {
    mounted?.destroy();
    mounted = null;
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-entrance');
    setSSR(previousSSRFlag);
    vi.clearAllMocks();
  });

  afterAll(() => vi.unstubAllGlobals());

  function mountInto(sectionCase: SectionCase): HTMLElement {
    mounted = sectionCase.mount();
    const host = document.createElement('div');
    host.appendChild(mounted.el);
    document.body.appendChild(host);
    return host;
  }

  for (const sectionCase of SECTION_CASES) {
    describe(sectionCase.name, () => {
      for (const preset of ALL_PRESETS) {
        // NOTE: preset "none" already short-circuits before any class is
        // added or any observer is constructed, so its assertions pass with
        // or without the guard. They are regression guards, not mutation-
        // sensitive evidence. The same caveat is stated verbatim over the
        // preset loop in entrance.test.ts; "subtle", "standard" and
        // "expressive" are the presets that actually fail without the guard.
        it(`preset "${preset}": no entrance class anywhere in the subtree`, () => {
          setPreset(preset);
          setSSR(true);
          const host = mountInto(sectionCase);
          expect(entranceClassedElements(host)).toEqual([]);
        });

        it(`preset "${preset}": renders its real content anyway`, () => {
          setPreset(preset);
          setSSR(true);
          const host = mountInto(sectionCase);
          // An empty subtree also has zero entrance classes. Prove the
          // section actually rendered before trusting the assertion above.
          expect(host.textContent).toContain(sectionCase.content);
        });
      }

      it('constructs no IntersectionObserver under a static render', () => {
        setPreset('standard');
        setSSR(true);
        mountInto(sectionCase);
        expect(IntersectionObserver).not.toHaveBeenCalled();
      });

      it('browser path keeps its entrance animation (control)', () => {
        setPreset('standard');
        setSSR(undefined);
        const host = mountInto(sectionCase);
        // Non-vacuity control: the same mount under a browser MUST produce
        // the classes the SSR assertions above require to be absent.
        expect(entranceClassedElements(host).length).toBeGreaterThan(0);
        expect(IntersectionObserver).toHaveBeenCalled();
      });
    });
  }

  // FeaturesSection is the only template with TWO observeEntrance() call
  // sites — the section root and the staggered grid. Asserting only the root
  // would leave the grid's `.ui-section-stagger > * { opacity: 0 }` unguarded.
  describe('FeaturesSection — both call sites', () => {
    function mountFeatures(): HTMLElement {
      mounted = FeaturesSection({
        heading: 'FeaturesHeadingProbe',
        items: [
          { title: 'FeatureOneProbe', description: 'FeatureOneDescProbe' },
          { title: 'FeatureTwoProbe', description: 'FeatureTwoDescProbe' },
        ],
      });
      const host = document.createElement('div');
      host.appendChild(mounted.el);
      document.body.appendChild(host);
      return host;
    }

    it('static render: neither the section root nor the grid is classed', () => {
      setPreset('standard');
      setSSR(true);
      const host = mountFeatures();
      const section = host.querySelector('section')!;
      const grid = host.querySelector('.ui-features-grid')!;
      expect(section).toBeTruthy();
      expect(grid).toBeTruthy();
      for (const cls of ENTRANCE_CLASSES) {
        expect(section.classList.contains(cls)).toBe(false);
        expect(grid.classList.contains(cls)).toBe(false);
      }
      expect(IntersectionObserver).not.toHaveBeenCalled();
    });

    it('browser: section root gets the enter class, grid gets enter + stagger', () => {
      setPreset('standard');
      setSSR(undefined);
      const host = mountFeatures();
      const section = host.querySelector('section')!;
      const grid = host.querySelector('.ui-features-grid')!;
      expect(section.classList.contains('ui-section-enter')).toBe(true);
      expect(grid.classList.contains('ui-section-enter')).toBe(true);
      expect(grid.classList.contains('ui-section-stagger')).toBe(true);
      expect(IntersectionObserver).toHaveBeenCalledTimes(2);
    });
  });
});
