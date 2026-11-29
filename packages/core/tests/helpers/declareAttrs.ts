import type { PithyNode } from '@pithyjs/compiler';
import { nodeExpando } from '../../src/compile/nodeExpando';

/** Mark hand-built DOM as a template's own, as pithyTreeToDom does. */
export function declareAttrs(root: ParentNode): void {
  for (const el of root.querySelectorAll('*')) {
    nodeExpando(el).__pithyNode = {
      attrs: Object.fromEntries(
        Array.from(el.attributes).map(a => [a.name, a.value])
      ),
    } as unknown as PithyNode;
  }
}
