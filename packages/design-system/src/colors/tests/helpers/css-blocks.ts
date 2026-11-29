/**
 * Minimal CSS block parser shared by the tests that assert on `themeToCss`
 * output.
 *
 * Sufficient because `themeToCss` only ever emits flat `:root`-ish rule blocks
 * of custom properties — no nesting, no semicolons inside values.
 *
 * A grouped selector (`:root:not([data-theme]), :root[data-theme='light']`)
 * applies to each selector in the list independently, so each block is indexed
 * under the group *and* under every member. A caller can look a mode's block up
 * by its own selector without knowing how the emitter chose to group — which is
 * the whole point of having one copy of this: the grouping is `themeToCss`'s to
 * change, and every assertion has to follow it in step.
 */
export function parseCssBlocks(css: string): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const blockRe = /([^{}]+)\{([^}]*)\}/g;

  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(css)) !== null) {
    // Strip any preceding comment from the selector text.
    const selector = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const declarations = new Map<string, string>();

    for (const raw of match[2].split(';')) {
      const decl = raw.trim();
      if (!decl) continue;
      const idx = decl.indexOf(':');
      if (idx === -1) continue;
      declarations.set(decl.slice(0, idx).trim(), decl.slice(idx + 1).trim());
    }

    blocks.set(selector, declarations);
    if (selector.includes(',')) {
      for (const part of selector.split(',')) {
        blocks.set(part.trim(), declarations);
      }
    }
  }

  return blocks;
}

/** Declarations of the one block `selector` applies to. Throws if absent. */
export function declarationsFor(
  css: string,
  selector: string
): Map<string, string> {
  const block = parseCssBlocks(css).get(selector);
  if (!block) throw new Error(`Selector not found: ${selector}`);
  return block;
}
