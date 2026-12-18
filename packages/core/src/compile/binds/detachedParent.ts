/** Parent lookups for boundaries: the registered DOM parent, and the one recorded at creation. */
export interface ParentLinks<T> {
  dom(node: T): T | null;
  recorded(node: T): T | null;
}

export interface DetachedEdge<T> {
  parent: T;
  /** The node whose recorded parent is `parent`. */
  from: T;
}

/**
 * The parent of a node with no registered DOM parent. It is the recorded parent
 * unless following parents from there returns to `node`; then it is the first
 * recorded ancestor from which no parent choice can lead back.
 */
/** @codexApi {"parent":"pithy.feature.error-boundary","name":"chooseDetachedParent","stability":"internal","signature":"<T>(node: T, links: ParentLinks<T>) => DetachedEdge<T> | null"} */
export function chooseDetachedParent<T>(
  node: T,
  links: ParentLinks<T>
): DetachedEdge<T> | null {
  const first = links.recorded(node);
  if (first !== null && neverMeets(first, node, links))
    return { parent: first, from: node };
  const seen = new Set<T>();
  let from = node;
  for (
    let parent = first;
    parent !== null && parent !== node && !seen.has(parent);
    parent = links.recorded(parent)
  ) {
    if (!mayReach(parent, node, links)) return { parent, from };
    seen.add(parent);
    from = parent;
  }
  return null;
}

// Whether the walk over immediate parents from `from` never meets `target`,
// either stopping or repeating elsewhere. A repeat is a cycle above `target`:
// its nodes take alternatives that cannot lead back through any choice.
function neverMeets<T>(from: T, target: T, links: ParentLinks<T>): boolean {
  const seen = new Set<T>();
  for (
    let at: T | null = from;
    at !== null;
    at = links.dom(at) ?? links.recorded(at)
  ) {
    if (at === target) return false;
    if (seen.has(at)) return true;
    seen.add(at);
  }
  return true;
}

// Follows every parent a node could be given: its DOM parent, or else any
// recorded ancestor. A candidate that cannot reach `target` this way cannot
// close a cycle through it.
function mayReach<T>(from: T, target: T, links: ParentLinks<T>): boolean {
  const queued = new Set<T>([from]);
  const queue = [from];
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    const dom = links.dom(at);
    const chain = new Set<T>();
    for (
      let next = dom ?? links.recorded(at);
      next !== null && !chain.has(next);
      next = dom !== null ? null : links.recorded(next)
    ) {
      if (next === target) return true;
      chain.add(next);
      if (!queued.has(next)) {
        queued.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}
