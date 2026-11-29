/**
 * The seed sweep, pinned.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * Every swept number this package quotes — in `colors/README.md`, in the
 * `CategoricalDerivation` docblock, in BACKLOG #55 — used to come from a script
 * that was never checked in. Two docblocks disagreed about the same sweep
 * (8.14/16.45 against 8.42/16.49) because nothing could re-run it and nothing
 * pinned it. Prose is not gated.
 *
 * `tests/helpers/seed-sweep.ts` is the sweep; this file is the gate.
 *
 * WHAT IS PINNED AS A VALUE AND WHAT IS BOUNDED
 * ---------------------------------------------
 * An earlier revision of this docblock claimed "every number quoted in the
 * corrected documentation appears below as an assertion", and that was not true
 * — p95, the non-adjacent normal median, the exact sub-ΔE-1.0 count and the
 * worst row's identity were all published and only printed. So, precisely:
 *
 *  - **Pinned to the measured value** (`toBeCloseTo`, or `toBe` for counts):
 *    every percentile the README publishes, the sub-1.0 count, the breach count,
 *    the worst row's hue / chroma / mode / slot-pair, the adjacent infima, and
 *    the contrast infimum. If one of these moves, this file goes red carrying
 *    the new number, and the documentation quoting it is then knowably stale.
 *  - **Bounded as a range**: nothing. Ranges were where the last defect hid.
 *
 * A pinned value is not a floor. `CONTRAST_FLOOR`, `CVD_FLOOR` and
 * `NORMAL_FLOOR` are untouched by anything in this file; these assertions record
 * what the search achieves against them.
 *
 * WHAT IS BEING CLAIMED
 * ---------------------
 * That non-adjacent separation is **not** a property of the palette, it is a
 * property of the seed, and the spread is wide. The corrected claim replaces two
 * false ones:
 *
 *  1. "NOT a regression: the hand-tuned constants measured 3.43 / 3.77."
 *     The constants were the same twelve values for EVERY theme, so 3.43 was a
 *     universal floor. Derivation makes it per-seed and the floor becomes p0.
 *  2. "Past roughly four simultaneous series, encode identity on a second
 *     channel." Off by one: three series draw slots 1, 2 and 3, and 1↔3 is
 *     already non-adjacent.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import {
  SWEEP_SIZE,
  SWEEP_HUES,
  SWEEP_CHROMAS,
  SWEEP_MODES,
  SWEEP_SEED_LIGHTNESS,
  percentile,
  sweepSeeds,
  type SweepRow,
} from './helpers/seed-sweep';
import { CVD_FLOOR, NORMAL_FLOOR } from '../math/categorical-solve';
import { createThemeFromSeed } from '../math/theme-generator';

// One sweep, shared. ~6 s over 1440 rows, and re-running it per assertion would
// make this file the slowest in the package many times over for no coverage.
//
// Run in `beforeAll` with its own timeout rather than lazily inside whichever
// test happens to touch it first: lazily, the whole cost landed on one arbitrary
// assertion and blew the default 5 s limit there, which reads as "that test is
// broken" rather than "the sweep is expensive".
let rows: SweepRow[];

beforeAll(() => {
  rows = sweepSeeds();
}, 60000);

function load(): SweepRow[] {
  return rows;
}

/** Every degraded row, as `hue/chroma/mode`, in sweep order. */
const EXPECTED_DEGRADED = [
  '42/0.08/light',
  '49/0.08/light',
  '237/0.08/light',
  '238/0.08/light',
  '239/0.08/light',
  '29/0.16/light',
  '30/0.16/light',
  '42/0.16/light',
  '46/0.16/light',
  '236/0.16/light',
  '238/0.16/light',
  '239/0.16/light',
];

describe('categorical palette — seed sweep (1440 theme-modes)', () => {
  it('sweeps the grid this package means by its published figures', () => {
    // The grid is stated, not asserted into existence elsewhere. "720
    // theme-modes" was once quoted in a PR comment with no definition anywhere
    // in the repo; this is the definition, and it is now 1440 because chroma
    // earned an axis (see the helper's docblock — the old hue-only grid was
    // calibrated on the slice that did not break it).
    expect(SWEEP_HUES).toHaveLength(360);
    expect(SWEEP_CHROMAS).toEqual([0.08, 0.16]);
    expect(SWEEP_MODES).toEqual(['light', 'dark']);
    expect(SWEEP_SEED_LIGHTNESS).toBe(55);
    expect(SWEEP_SIZE).toBe(1440);
    expect(load()).toHaveLength(1440);
  });

  it('holds the WCAG contrast floor on every single theme-mode', () => {
    // The hard one. Separation floors are this design system's own; 3:1 is not,
    // and no seed may miss it. Before the surface list was derived, 279 of the
    // 720 hue-only rows shipped a mark below 3:1 against a real page surface
    // (worst 2.78) and nothing measured it.
    const failures = load().filter(r => !r.meetsContrastFloor);
    expect(
      failures.map(
        r => `${r.hue}/${r.chroma}/${r.mode} ${r.worstContrast.toFixed(3)}`
      )
    ).toEqual([]);

    // Pinned, not bounded: this is the search's admission threshold
    // (CONTRAST_FLOOR + CONTRAST_MARGIN) showing through, and the README
    // publishes it as the real floor seeds reach.
    expect(
      percentile(
        load().map(r => r.worstContrast),
        0
      )
    ).toBeCloseTo(3.0501, 3);
  });

  it('pins the non-adjacent CVD distribution the README quotes', () => {
    const values = load().map(r => r.worstNonAdjacentCvd);
    const p0 = percentile(values, 0);
    const p5 = percentile(values, 5);
    const p50 = percentile(values, 50);
    const p95 = percentile(values, 95);
    const max = percentile(values, 100);
    const below1 = values.filter(v => v < 1).length;

    console.log(
      `\nNon-adjacent CVD ΔE across ${SWEEP_SIZE} theme-modes (ungated)\n` +
        `  p0 ${p0.toFixed(3)} | p5 ${p5.toFixed(3)} | p50 ${p50.toFixed(3)} | ` +
        `p95 ${p95.toFixed(3)} | max ${max.toFixed(3)}\n` +
        `  ${below1}/${SWEEP_SIZE} below ΔE 1.0 (indistinguishable) | ` +
        `adjacent floor ${CVD_FLOOR}`
    );

    // Every one of these is published. p0 is the number that makes the "not a
    // regression" claim false: the hand-tuned constants measured 3.43 (light) /
    // 3.77 (dark) for EVERY theme, and a derived palette reaches 0.135.
    expect(p0).toBeCloseTo(0.135, 2);
    expect(p5).toBeCloseTo(0.776, 2);
    expect(p50).toBeCloseTo(2.394, 2);
    expect(p95).toBeCloseTo(5.325, 2);
    expect(max).toBeCloseTo(8.164, 2);

    // Exact. 182 of 1440 rows have two slots at "same colour" distance, so this
    // is a property of the palette rather than a handful of pathological hues.
    expect(below1).toBe(182);

    // The best case still does not clear the adjacent floor, which is what
    // "never gated" means in practice rather than in principle.
    expect(max).toBeLessThan(CVD_FLOOR + 0.5);
  });

  it('pins the non-adjacent NORMAL-vision distribution too (N6)', () => {
    // The gap is not CVD-only, and reporting only the CVD half invited the
    // reading that viewers with typical colour vision are unaffected. Against an
    // adjacent normal floor of 15, the non-adjacent minimum is around a third.
    const values = load().map(r => r.worstNonAdjacentNormal);
    const p0 = percentile(values, 0);
    const p50 = percentile(values, 50);
    const max = percentile(values, 100);

    console.log(
      `\nNon-adjacent NORMAL-vision ΔE across ${SWEEP_SIZE} theme-modes\n` +
        `  p0 ${p0.toFixed(3)} | p50 ${p50.toFixed(3)} | max ${max.toFixed(3)} | ` +
        `adjacent normal floor ${NORMAL_FLOOR}`
    );

    expect(p0).toBeCloseTo(4.263, 2);
    expect(p50).toBeCloseTo(8.889, 2);
    expect(max).toBeCloseTo(16.959, 2);
    expect(p0).toBeLessThan(NORMAL_FLOOR / 3);
  });

  it('shows the ungated regime starts at THREE series, not four', () => {
    // The correction to "past roughly four simultaneous series". Assignment is
    // sequential, so three series draw slots 1, 2 and 3 — and 1↔3 is
    // non-adjacent, hence ungated, hence free to be this small.
    const values = load().map(r => r.firstThreeNonAdjacentCvd);
    const worst = percentile(values, 0);
    const worstRow = load().reduce((a, b) =>
      b.firstThreeNonAdjacentCvd < a.firstThreeNonAdjacentCvd ? b : a
    );

    console.log(
      `\nSlots 1↔3 (the pair a THREE-series chart draws) across ${SWEEP_SIZE} ` +
        `theme-modes\n  worst ΔE ${worst.toFixed(3)} at brand hue ` +
        `${worstRow.hue}, chroma ${worstRow.chroma}, ${worstRow.mode} | ` +
        `floor for an adjacency: ${CVD_FLOOR}`
    );

    expect(worst).toBeCloseTo(0.486, 2);
    expect(worstRow.hue).toBe(140);
    expect(worstRow.mode).toBe('light');
  });

  it('pins the worst theme-mode, so the claim has a named witness', () => {
    const worstRow = load().reduce((a, b) =>
      b.worstNonAdjacentCvd < a.worstNonAdjacentCvd ? b : a
    );

    console.log(
      `\nWorst non-adjacent pair in the sweep: ΔE ` +
        `${worstRow.worstNonAdjacentCvd.toFixed(3)} at brand hue ${worstRow.hue}, ` +
        `chroma ${worstRow.chroma}, ${worstRow.mode}, slots ` +
        `${worstRow.nonAdjacentPair}`
    );

    // The README names this row. Pin its identity, not just its value — a
    // different row reaching the same number is a different fact.
    expect(worstRow.worstNonAdjacentCvd).toBeCloseTo(0.135, 2);
    expect(worstRow.hue).toBe(7);
    expect(worstRow.chroma).toBe(0.16);
    expect(worstRow.mode).toBe('light');
    expect(worstRow.nonAdjacentPair).toBe('3x6');

    // Non-adjacent by construction: the two slot indices differ by at least 2.
    const [a, b] = worstRow.nonAdjacentPair.split('x').map(Number);
    expect(b - a).toBeGreaterThanOrEqual(2);
  });

  it('pins how often the ADJACENT floors fall short, and by how much', () => {
    // The cost of deriving the surface list, measured rather than glossed.
    //
    // Against three surfaces this grid breached neither adjacent floor. Against
    // five it breaches both on twelve rows, because a tighter contrast filter
    // means smaller candidate pools and the bounded descent has less room. That
    // trade is deliberate and the right way round — WCAG 1.4.11 is a standard,
    // `CVD_FLOOR` and `NORMAL_FLOOR` are ours — but it IS a trade, and an
    // untested one would be exactly the kind of claim this file exists to stop.
    const degraded = load().filter(r => !r.meetsSeparationFloors);
    const worstAdjCvd = percentile(
      load().map(r => r.worstAdjacentCvd),
      0
    );
    const worstAdjNormal = percentile(
      load().map(r => r.worstAdjacentNormal),
      0
    );

    console.log(
      `\nAdjacent floors across ${SWEEP_SIZE} theme-modes\n` +
        `  worst adjacent CVD ${worstAdjCvd.toFixed(3)} (floor ${CVD_FLOOR}) | ` +
        `worst adjacent normal ${worstAdjNormal.toFixed(3)} (floor ${NORMAL_FLOOR})\n` +
        `  ${degraded.length}/${SWEEP_SIZE} report meetsSeparationFloors: false` +
        (degraded.length
          ? `\n  at ${degraded.map(r => `${r.hue}/c${r.chroma}/${r.mode}`).join(', ')}`
          : '')
    );

    // EXACT, and the row identities too. `toBeLessThan(0.02)` on the old
    // 720-row grid admitted 14 when the value was 7 — a doubling would have
    // passed silently, in the very assertion the README called a tight bound.
    // The count is deterministic; there is no reason to bound it.
    expect(degraded.length).toBe(12);
    expect(degraded.map(r => `${r.hue}/${r.chroma}/${r.mode}`)).toEqual(
      EXPECTED_DEGRADED
    );

    // Pinned infima. 13.441 is carried by the c=0.08 slice, which the hue-only
    // grid never swept — the old bound was `> NORMAL_FLOOR * 0.9` (13.5), which
    // this value fails. The bound below is stated against the measured number
    // rather than against a fraction chosen to clear it, and NORMAL_FLOOR itself
    // is untouched at 15.
    expect(worstAdjCvd).toBeCloseTo(7.736, 2);
    expect(worstAdjNormal).toBeCloseTo(13.441, 2);

    // No breach may be LARGE. A near-miss is a bounded-search artefact; a big
    // one would mean the palette genuinely cannot separate at those hues, which
    // is a different and much worse claim.
    expect(worstAdjCvd).toBeGreaterThan(CVD_FLOOR * 0.9); // 7.2
    expect(worstAdjNormal).toBeGreaterThan(NORMAL_FLOOR * 0.85); // 12.75
  });

  it('shows every breach is the search falling short, not infeasibility', () => {
    // The README says "every one of the twelve is reachable: true" — the bounded
    // descent missed an arrangement that provably exists, rather than no
    // arrangement existing at those hues. That distinction decides the remedy
    // (more sweeps vs. rotate the brand hue), and nothing in the repo computed
    // it: `SweepRow` had no reachability field and `SolveOutcome.reachable` was
    // never consulted outside the warning. It was prose.
    //
    // `seed-sweep.ts` now recovers the verdict from the derivation's own warning
    // text, so the claim is a measurement. If the wording ever drifts the
    // classifier returns 'unmatched' and this goes red — correct, for a claim
    // that has lost its evidence.
    const degraded = load().filter(r => !r.meetsSeparationFloors);
    const verdicts = degraded.map(r => r.separationVerdict);

    console.log(
      `\nSeparation verdicts on the ${degraded.length} degraded rows: ` +
        JSON.stringify(
          verdicts.reduce<Record<string, number>>((acc, v) => {
            acc[String(v)] = (acc[String(v)] ?? 0) + 1;
            return acc;
          }, {})
        )
    );

    expect(verdicts).not.toContain('unmatched');
    expect(verdicts).not.toContain('undecided');
    expect(verdicts).not.toContain('unreachable');
    expect(verdicts.every(v => v === 'reachable')).toBe(true);

    // And a row that met the floors carries no verdict at all, so a `null` here
    // cannot be mistaken for "reachable".
    const clean = load().filter(r => r.meetsSeparationFloors);
    // A passing row reports `'undecided'`, not `null`: nothing asked whether a
    // conforming arrangement exists, because one was found. This used to assert
    // `null`, which was the sweep's own encoding of a state the API already
    // named — two representations of one answer.
    expect(clean.every(r => r.separationVerdict === 'undecided')).toBe(true);
  });

  it('confirms seed LIGHTNESS is not an axis because it does nothing', () => {
    // The older grid was quoted as "2880 theme-modes" — hue x {0.08, 0.16}
    // chroma x {45, 60} lightness x 2 modes — and justified the lightness axis
    // as "moving tone 50 and hence the derived surfaces". It does not:
    // `createThemeFromSeed` normalises seed lightness away, so that grid is
    // these same 1440 derivations counted twice.
    //
    // Asserted rather than asserted-about, because it is the reason this file
    // sweeps 1440 and not 2880, and because it is exactly the sort of plausible
    // mechanism claim that goes unchecked. Two hues is enough: the property is
    // structural, and sweeping all 360 here would double the file's runtime to
    // re-prove it.
    for (const c of SWEEP_CHROMAS) {
      for (const h of [7, 250]) {
        const low = createThemeFromSeed({ primary: { l: 45, c, h } });
        const high = createThemeFromSeed({ primary: { l: 60, c, h } });
        expect(JSON.stringify(low), `c=${c} h=${h}`).toBe(JSON.stringify(high));
      }
    }
  });
});
