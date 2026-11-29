/**
 * CVD simulation, re-exported for the test tree.
 *
 * The implementation used to live here, because it existed only to gate a
 * hand-tuned constant palette. It now lives in `src/colors/math/cvd.ts`: the
 * categorical palette is derived per theme, and the search that derives it
 * maximises exactly the distance this measures, so the simulation has to run in
 * the product rather than only in CI.
 *
 * This file survives as a re-export so every existing test import keeps working
 * unchanged, and — more importantly — so there is provably ONE set of
 * Machado–Oliveira–Fernandes matrices in the package. A forked copy would let
 * the search optimise against one model while the gate measured another.
 *
 * It re-exports exactly what the test tree imports and nothing else. A shim that
 * mirrored the whole module would be dead surface the moment a test stopped
 * using one of the names — which is precisely what `knip` caught: `oklabDistance`
 * and `simulatedOklab` are the search's internals, not the gate's, and reach the
 * tests through nothing.
 *
 * Test helper: no `@codex` block and no `@codexApi`. The annotated source of
 * truth is `math/cvd.ts`.
 */

export {
  CVD_MODELS,
  perceptualDistance,
  worstCvdDistance,
} from '../../math/cvd';
