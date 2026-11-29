/** @codex
{
  "id": "pithy.compiler.dom-tree",
  "title": "PithyNode to DOM Tree Converter",
  "category": "compiler"
}
*/

import {
  elementTagName,
  isSvgNode,
  SVG_NS,
  forEachDirectiveAttr,
  type PithyNode,
} from '@pithyjs/compiler';
import { nodeExpando } from './nodeExpando';

/**
 * Converts a list of PithyNodes into a DocumentFragment of real DOM nodes.
 * Component tags (isComponent: true) are rendered as placeholder elements.
 * No bindings or reactivity are applied here — those are handled in bind*() functions.
 */
/** @codexApi {"parent":"pithy.compiler.dom-tree","name":"pithyTreeToDom","stability":"stable","signature":"(nodes: PithyNode[], context: Record<string, any>) => DocumentFragment"} */
export function pithyTreeToDom(
  nodes: PithyNode[],
  context: Record<string, unknown>
): DocumentFragment {
  const fragment = document.createDocumentFragment();

  for (const node of nodes) {
    const domNode = createDomNodeFromPithy(node, context);
    if (domNode) {
      fragment.appendChild(domNode);
    }
  }

  return fragment;
}

/** @codexApi {"parent":"pithy.compiler.dom-tree","name":"createDomNodeFromPithy","stability":"stable","signature":"(node: PithyNode, context: Record<string, any>) => Node | null"} */
function createDomNodeFromPithy(
  node: PithyNode,
  context: Record<string, unknown>,
  doc: Document = document
): Node | null {
  if (node.type === 'text') {
    const textNode = doc.createTextNode(node.textContent ?? '');
    nodeExpando(textNode).__pithyCtx = context;
    nodeExpando(textNode).__pithyNode = node;
    return textNode;
  }

  if (node.type === 'slot') {
    // Create comment anchor for slot
    const slotName = node.slotName || '';
    const anchor = document.createComment(
      `slot:${slotName} pid="${node.nodeId}"`
    );

    // Store slot metadata for runtime stitching
    nodeExpando(anchor).__pithyCtx = context;
    nodeExpando(anchor).__nodeId = node.nodeId;
    nodeExpando(anchor).__slotName = slotName;
    nodeExpando(anchor).__pithyNode = node;

    // Create fallback fragment factory if fallback content exists
    if (node.fallbackChildren && node.fallbackChildren.length > 0) {
      nodeExpando(anchor).__fallbackFactory = () => {
        return pithyTreeToDom(node.fallbackChildren!, context);
      };
    }

    return anchor;
  }

  if (node.type === 'element') {
    // For components, create placeholder element (to be upgraded later)
    const tag = elementTagName(node);

    const el = isSvgNode(node)
      ? doc.createElementNS(SVG_NS, tag)
      : doc.createElement(tag);

    nodeExpando(el).__pithyCtx = context;

    // Store the PithyNode data for component binding to access:
    // - isComponent flag (to distinguish native elements from components)
    // - original attribute names (for prop name normalization)
    nodeExpando(el).__pithyNode = node;

    // Set static attributes
    for (const [name, value] of Object.entries(node.attrs ?? {})) {
      if (name.startsWith('@') || name.startsWith('[')) {
        continue; // Skip PithyJS directive attributes — handled in bind* functions
      }
      // Use original attribute name casing (important for SVG attributes like viewBox)
      const originalName = node.originalAttrs?.[name] || name;
      el.setAttribute(originalName, value);
    }

    // @for loop - REPLACE element with anchor
    if (node.directives?.for) {
      // Create a comment node as placeholder
      const placeholder = document.createComment(
        `Placeholder for loop items pid="${node.nodeId}"`
      );
      nodeExpando(placeholder).__pithyCtx = context;

      // Store the nodeId on the comment for bindForLoops to find it
      if (node.nodeId) {
        nodeExpando(placeholder).__nodeId = node.nodeId;
        // Loop placeholders are comment nodes — discovered via __nodeId walk, not querySelectorAll (data-pid is for element nodes only)
      }

      // Store the original PithyNode structure for nested processing
      nodeExpando(placeholder).__pithyNode = node;

      return placeholder;
    }

    // Apply directive data-* attributes for runtime binders.
    // Uses the shared mapping from @pithyjs/compiler to stay in sync with AOT codegen.
    if (node.directives) {
      forEachDirectiveAttr(node.directives, (attr, value) => {
        el.setAttribute(attr, value);
      });

      // Preserve `slot` as a standard HTML attribute.
      // forEachDirectiveAttr intentionally skips slot (it's consumed by content
      // projection via directives.slot), but downstream binders like
      // bindDeferDirectives need it as a DOM attribute for querySelector lookups
      // (e.g., '[slot="placeholder"]', '[slot="error"]').
      if (node.directives.slot && !el.hasAttribute('slot')) {
        el.setAttribute('slot', node.directives.slot);
      }
    }

    // Optional: add dev/debug node ID
    if (node.nodeId) {
      el.setAttribute('data-pid', node.nodeId);
    } else if (node.attrs?.['data-pid']) {
      // Preserve existing data-pid from the original HTML
      el.setAttribute('data-pid', node.attrs['data-pid']);
    }

    const template = isTemplate(el);
    const parent = template ? el.content : el;
    const childDoc = template ? el.content.ownerDocument : doc;
    for (const child of node.children ?? []) {
      const childDom = createDomNodeFromPithy(child, context, childDoc);
      if (childDom) parent.appendChild(childDom);
    }

    return el;
  }

  return null;
}

function isTemplate(el: Element): el is HTMLTemplateElement {
  return el.localName === 'template' && el.namespaceURI !== SVG_NS;
}
