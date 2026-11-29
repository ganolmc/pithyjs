import { describe, it, expect, afterEach } from 'vitest';
import { renderToString } from '@pithyjs/ssr/server';
import { ENTRANCE_CLASSES } from '../src/sections/entrance';
import { FeaturesSection } from '../src/sections/features/FeaturesSection';

/* ------------------------------------------------------------------ */
/*  BUG-010 — artifact-level guard                                     */
/*                                                                     */
/*  Every assertion in sections-ssr-entrance.test.ts sets              */
/*  `globalThis.__PITHY_SSR__` by hand. That proves observeEntrance()   */
/*  honours the flag; it proves nothing about whether a real static     */
/*  render still SETS it. If @pithyjs/ssr ever stops setting the flag,  */
/*  or sets it after components mount, all of those stay green and the  */
/*  band goes invisible again — which is exactly how the previous SSG   */
/*  bug shipped behind a fully green unit suite.                        */
/*                                                                     */
/*  So this one drives the real path end to end: renderToString() calls */
/*  setupEnvironment(), which installs the happy-dom globals AND flips  */
/*  __PITHY_SSR__, then mounts the section and serializes. Nothing here */
/*  touches the flag itself.                                           */
/*                                                                     */
/*  ui-kit takes @pithyjs/ssr as a devDependency only. ssr does not     */
/*  depend on ui-kit, so this test-only edge creates no cycle.          */
/* ------------------------------------------------------------------ */

const HEADING = 'ArtifactHeadingProbe';
const DESCRIPTION = 'ArtifactDescriptionProbe';

function ProbeApp() {
  return FeaturesSection({
    heading: HEADING,
    items: [{ title: 'ArtifactTitleProbe', description: DESCRIPTION }],
  });
}

describe('BUG-010 — a real static render emits no entrance classes', () => {
  afterEach(() => {
    // setupEnvironment() restores every global it took over, __PITHY_SSR__
    // included, on its own cleanup path. Assert that rather than assume it:
    // a leaked flag here would silently disable entrance animations for
    // every other ui-kit test sharing this worker.
    expect(
      (globalThis as Record<string, unknown>).__PITHY_SSR__
    ).toBeUndefined();
  });

  it('renders the section content but none of ENTRANCE_CLASSES', async () => {
    const { html } = await renderToString({ url: '/', App: ProbeApp });

    // Non-vacuity first: an empty render also contains no entrance class.
    expect(html).toContain(HEADING);
    expect(html).toContain(DESCRIPTION);

    for (const cls of ENTRANCE_CLASSES) {
      expect(html).not.toContain(cls);
    }
  });
});
