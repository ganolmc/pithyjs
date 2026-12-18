import { describe, it, expect } from 'vitest';
import { chooseDetachedParent } from '../src/compile/binds/detachedParent';

type Parents = (number | null)[];

// Every assignment of parents to n nodes without a cycle: each node has no
// parent or one of the others.
function* forests(n: number): Generator<Parents> {
  const parent: Parents = new Array(n).fill(null);
  function* assign(k: number): Generator<Parents> {
    if (k === n) {
      if (!onCycle(parent).some(Boolean)) yield [...parent];
      return;
    }
    for (let p = -1; p < n; p++) {
      if (p === k) continue;
      parent[k] = p < 0 ? null : p;
      yield* assign(k + 1);
    }
  }
  yield* assign(0);
}

function onCycle(parent: Parents): boolean[] {
  return parent.map((_, start) => {
    const seen = new Set<number>();
    for (let at = parent[start]; at !== null; at = parent[at]) {
      if (at === start) return true;
      if (seen.has(at)) return false;
      seen.add(at);
    }
    return false;
  });
}

function terminates(parent: Parents): boolean {
  return parent.every((_, start) => {
    const seen = new Set<number>();
    for (let at: number | null = start; at !== null; at = parent[at]) {
      if (seen.has(at)) return false;
      seen.add(at);
    }
    return true;
  });
}

function check(dom: Parents, recorded: Parents): void {
  const links = {
    dom: (k: number) => dom[k],
    recorded: (k: number) => recorded[k],
  };
  const chosen = dom.map(
    (d, k) => d ?? chooseDetachedParent(k, links)?.parent ?? null
  );
  const immediate = dom.map((d, k) => d ?? recorded[k]);
  const cycling = onCycle(immediate);
  const graph = `DOM ${JSON.stringify(dom)}, recorded ${JSON.stringify(recorded)}`;
  expect(terminates(chosen), graph).toBe(true);
  chosen.forEach((parent, k) => {
    if (!cycling[k]) expect(parent, `${graph}, node ${k}`).toBe(immediate[k]);
  });
}

describe('chooseDetachedParent', () => {
  for (let n = 1; n <= 6; n++)
    it(`over every DOM placement of a recorded chain of ${n}: escalation ends, and a node off an immediate-parent cycle keeps its immediate parent`, () => {
      const chain = Array.from({ length: n }, (_, k) => (k > 0 ? k - 1 : null));
      for (const dom of forests(n)) check(dom, chain);
    });

  for (let n = 1; n <= 4; n++)
    it(`over every pair of DOM and recorded placements of ${n}: the same holds`, () => {
      const all = [...forests(n)];
      for (const dom of all) for (const recorded of all) check(dom, recorded);
    });

  it('keeps a receiver whose immediate path ends in a cycle above it', () => {
    check([null, 3, null, 4, null], [null, 0, 1, 2, 3]);
    expect(
      chooseDetachedParent(2, {
        dom: k => [null, 3, null, 4, null][k],
        recorded: k => [null, 0, 1, 2, 3][k],
      })?.parent
    ).toBe(1);
  });

  it('treats a parent numbered 0 as present', () => {
    const dom = [3, 4, 0, null, null];
    const recorded = [1, 2, null, null, 1];
    const links = {
      dom: (k: number) => dom[k],
      recorded: (k: number) => recorded[k],
    };
    const shifted = {
      dom: (k: number) =>
        k === 0 ? null : dom[k - 1] === null ? null : dom[k - 1]! + 1,
      recorded: (k: number) =>
        k === 0 ? null : recorded[k - 1] === null ? null : recorded[k - 1]! + 1,
    };
    const edge = chooseDetachedParent(4, links);
    const shiftedEdge = chooseDetachedParent(5, shifted);
    expect(edge?.parent).toBe(
      shiftedEdge === null ? null : shiftedEdge.parent - 1
    );
    expect(edge).not.toBeNull();
  });
});
