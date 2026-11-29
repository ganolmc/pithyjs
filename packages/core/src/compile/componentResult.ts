/** @codex
{
  "id": "pithy.compile.component-result",
  "title": "Component Result Validation",
  "category": "compiler",
  "risk": "high"
}
*/

/**
 * Is `value` something a binder can actually put into the document?
 *
 * A component contract is `{ el, destroy }`, and both binders used to accept it
 * on the strength of `'el' in out` alone. That is a presence check, not a type
 * check: `{ el: null }` satisfies it, and `el.replaceWith(null)` does not throw
 * — the DOM stringifies the argument, so the page ships the literal text
 * `null` where the component should have been.
 *
 * Measured before this guard existed, in SSR:
 *
 * ```
 * records = 0   html = <div ...>null</div>
 * ```
 *
 * Zero crashes reported, exit 0, and visible garbage in the output — worse than
 * the raw unrendered tag BUG-018 was about, because that at least renders as
 * nothing. TypeScript does not help: an app can be JavaScript, or can cast.
 *
 * `nodeType` alone is not enough, because it is just a property any object can
 * have. `{ nodeType: 1, toString: () => 'BROKEN' }` passed an earlier version of
 * this guard, and `replaceWith` then stringified it into the page exactly like
 * `null` did:
 *
 * ```
 * records = 0   html = <div ...>BROKEN</div>
 * ```
 *
 * So the value must also really be a `Node`. That check has to work ACROSS
 * realms, because a component may legitimately return a node built by another
 * `Window` — an iframe's `contentDocument`, or a module-level `document`
 * captured under a previous route's happy-dom window. A plain
 * `instanceof Node` rejects those, and since both binders run this guard in the
 * browser too, that would turn working components into "invalid render result".
 *
 * Two checks, in order of strength:
 *
 *  1. `instanceof` against the `Node` of `reference`'s realm — the placeholder
 *     the binder is replacing, which is by construction a real node in the
 *     document being rendered. This is the common case and the strongest
 *     signal. The realm comes from `reference` and NEVER from `value`: an
 *     earlier version read `value.ownerDocument.defaultView.Node`, which let the
 *     candidate nominate its own validator (`{ Node: Object }` passes trivially).
 *
 *  2. Failing that, a structural brand that survives realm boundaries. Real
 *     nodes expose `nodeType`, `nodeName` and `cloneNode` through their
 *     prototype; a hand-made object carries them as OWN properties, which is
 *     what separates a foreign `HTMLSpanElement` from
 *     `{ nodeType: 1, toString: () => 'BROKEN' }` — measured, both branches are
 *     tested.
 *
 * KNOWN LIMIT, stated rather than glossed: this is defeated by a deliberate
 * forgery. `Object.create({ nodeType: 1, nodeName: 'SPAN', cloneNode() {} })`
 * puts the whole shape on the prototype, so the own-vs-inherited test says
 * "real node", and `replaceWith` then stringifies it into the page.
 *
 * The guard is not escalated further because every stronger static test is
 * worse: `instanceof` alone rejects genuine foreign nodes, and `Symbol.toStringTag`
 * defeats a `[object HTMLDivElement]` brand just as easily. The one check that
 * cannot be forged is observing whether the node actually landed after
 * `replaceWith` — that was implemented and REVERTED, because the JIT binds a
 * structural branch on a detached tree first, where `replaceWith` legitimately
 * does nothing and the retry does the real work: the observation could not tell
 * that apart from stringification and failed `apps/gliora-dashboard`'s `/login`
 * route, whose emitted HTML is in fact complete (4 form-field elements, 2 labels,
 * 2 inputs, no raw tags).
 *
 * So the scope here is ACCIDENT, not adversary: a component returning the wrong
 * shape by mistake — `{ el: null }`, `{ el: undefined }`, a bare options object —
 * which is the failure that actually occurs. A component in your own app that
 * deliberately forges DOM internals is not a threat this layer can address, and
 * pretending otherwise would cost working pages. Tracked in docs/BACKLOG.md.
 *
 * Deliberately **not** an allowlist of node types. The question here is "is this
 * a node at all", not "is it a node I like": a component returning
 * `document.createTextNode('hi')` renders correctly through `replaceWith`, and
 * an earlier version that admitted only elements and fragments silently narrowed
 * the contract and dropped such a subtree. Anything that is a real node but
 * cannot actually be inserted — a `Document`, say — throws inside `replaceWith`,
 * which is already recorded as a failed replacement and gives a truthful error.
 *
 * Fails **open** when nothing can be resolved to check against. A guard that
 * cannot check must not reject everything: with neither a realm on `reference`
 * nor an ambient `Node`, rejecting would record a crash for every component and
 * fail every route — far worse than the malformed output this guards against.
 *
 * @param value - the `el` a component returned
 * @param reference - a node known to be real, whose realm defines `Node`
 */
/** @codexApi {"parent":"pithy.compile.component-result","name":"isRenderableComponentEl","stability":"internal","signature":"(value: unknown, reference?: Node | null) => boolean"} */
export function isRenderableComponentEl(
  value: unknown,
  reference?: Node | null
): boolean {
  if (!value || typeof value !== 'object') return false;
  if (typeof (value as { nodeType?: unknown }).nodeType !== 'number') {
    return false;
  }

  const NodeCtor = trustedNodeConstructor(reference);
  if (typeof NodeCtor !== 'function') return true;
  if (value instanceof NodeCtor) return true;

  return hasCrossRealmNodeBrand(value);
}

/**
 * Does `value` carry the DOM's own shape rather than a hand-made imitation of
 * it? Used only for nodes from another realm, where `instanceof` cannot help.
 *
 * The discriminator is *own* versus *inherited*: a real node — local or foreign
 * — gets these from `Node.prototype`, so `hasOwnProperty` is false for all of
 * them, while an object literal has to declare each one itself.
 */
function hasCrossRealmNodeBrand(value: object): boolean {
  const own = (key: string) => Object.prototype.hasOwnProperty.call(value, key);
  if (own('nodeType') || own('nodeName') || own('cloneNode')) return false;

  const candidate = value as { nodeName?: unknown; cloneNode?: unknown };
  return (
    typeof candidate.nodeName === 'string' &&
    typeof candidate.cloneNode === 'function'
  );
}

/**
 * The `Node` constructor from `reference`'s realm, falling back to the ambient
 * global. Deliberately never reads anything off the value being validated.
 */
function trustedNodeConstructor(reference?: Node | null): unknown {
  const view = (
    reference as { ownerDocument?: { defaultView?: { Node?: unknown } } | null }
  )?.ownerDocument?.defaultView?.Node;
  if (typeof view === 'function') return view;

  return (globalThis as { Node?: unknown }).Node;
}
