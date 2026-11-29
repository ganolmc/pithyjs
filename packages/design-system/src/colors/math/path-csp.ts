/** @codex
{
  "id": "pithy.design-system.colors.math.path-csp",
  "title": "Path-Structured CSP Satisfiability",
  "category": "runtime",
  "risk": "medium"
}
*/

/**
 * Directional arc consistency on a path-structured constraint graph.
 *
 * A general-purpose decision procedure with no colour in it: it takes domains
 * and a compatibility predicate and answers whether a satisfying assignment
 * exists. Split out of `categorical-derive.ts` — where it decides whether ANY
 * arrangement of the six categorical slots can clear the separation floors —
 * because its correctness is a property of the algorithm rather than of the
 * palette. Separating it is what lets `tests/categorical-palette.test.ts`
 * brute-force it against exhaustive search on randomised synthetic path CSPs,
 * which is the one property of the derivation a fixed input cannot demonstrate.
 *
 * See `categorical-derive.ts` for the design narrative this serves, and
 * `categorical-solve.ts` for the colour-space caller.
 */

/**
 * Whether a CSP whose constraint graph is a **path** has any solution at all.
 *
 * An exact decision, not a heuristic, and the reason is structural. On a
 * tree-shaped constraint graph — a path is the simplest tree — *directional* arc
 * consistency decides satisfiability: enforce it in an order where every node is
 * revised against its already-final successor, and the problem is solvable iff
 * no domain empties. Here that is one right-to-left pass: revise variable *i*
 * against variable *i+1*, keeping only the values with at least one compatible
 * partner. Variable *i+1* is final by the time *i* is revised, so a surviving
 * value genuinely extends to a full assignment.
 *
 * **The propagation is the whole procedure.** `successors = supported` is what
 * makes the next revision run against the *pruned* domain rather than the
 * original one — and it is what makes "survived the revision" mean "extends to a
 * full assignment" rather than merely "has a partner somewhere". Revise against
 * the *original* neighbouring domain instead and the pass is a filter, not a
 * decision: it reports "satisfiable" on instances with no solution. The smallest
 * witness is three variables, `{a} — {x, y} — {b}` with `a~x`, `a≁y`, `x≁b`,
 * `y~b`. Every value has a partner in the original neighbouring domain, so a
 * non-propagating pass empties nothing and answers `true`; there is plainly no
 * solution — `a` forces `x`, and `x` has no partner in `{b}`. That one line
 * carries the exactness claim,
 * which is why `tests/categorical-palette.test.ts` brute-forces this function
 * against exhaustive search on randomised synthetic path CSPs rather than
 * pinning a verdict at one input.
 *
 * **Read-only.** The pruning happens on local arrays; the caller's domains are
 * never touched. For the separation caller that is load-bearing — see
 * `separationReachable` (categorical-solve.ts).
 *
 * @param domains - One domain per variable, in path order. Adjacent variables
 *   are constrained; non-adjacent ones are not, which is what makes the graph a
 *   path rather than a general graph.
 * @param compatible - Whether two values may sit in adjacent variables. Called
 *   as `compatible(valueAtI, valueAtI+1)`, so it need not be symmetric.
 * @returns `true` when a satisfying assignment provably exists, `false` when
 *   provably none does. Vacuously `true` for zero variables.
 *
 * @internal Not part of the public surface. Exported only so the decision can be
 *   checked against exhaustive search on synthetic domains, which is the one
 *   property of this module that a fixed input cannot demonstrate.
 */
/** @codexApi {"parent":"pithy.design-system.colors.math.path-csp","name":"pathCspSatisfiable","stability":"internal","signature":"<T>(domains: readonly (readonly T[])[], compatible: (a: T, b: T) => boolean) => boolean"} */
export function pathCspSatisfiable<T>(
  domains: readonly (readonly T[])[],
  compatible: (a: T, b: T) => boolean
): boolean {
  if (domains.length === 0) return true;

  // Read-only alias, not a copy: nothing here mutates a domain. Each revision
  // allocates a fresh array through `.filter`, and `successors` is repointed at
  // that rather than written through.
  let successors: readonly T[] = domains[domains.length - 1];
  if (successors.length === 0) return false;

  for (let i = domains.length - 2; i >= 0; i--) {
    const supported = domains[i].filter(value =>
      successors.some(next => compatible(value, next))
    );
    if (supported.length === 0) return false;
    successors = supported;
  }

  return true;
}
