/** @codex
{
  "id": "pithy.aot.generate-dom-factory",
  "title": "AOT DOM Factory Generator",
  "category": "compiler",
  "description": "Generates a DOM factory function from parsed template nodes, producing static HTML with binding placeholders.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import {
  boundSlotMessage,
  collectSlotNames,
  componentChildDirectiveMessage,
  componentChildDirectives,
  loopConflictMessage,
  sharedSlotMessage,
  sharedSlots,
  isSvgNode,
  svgBindMessage,
  type PithyNode,
} from '@pithyjs/compiler';
import {
  createSerializeContext,
  serializeNode,
  appendChildren,
  enterTemplate,
  type SerializeContext,
} from './serializeNode';
import {
  generateBindings,
  serializeBindings,
  type BindingDescriptor,
  type IfDescriptor,
  type ForDescriptor,
  type SwitchDescriptor,
  type ProjectionDescriptor,
} from './generateBindings';
import {
  collectIfChain,
  stripStructuralDirective,
  isDefaultCase,
} from './structuralCodegen';
import { escapeJS } from './utils';

export interface AotCodegenResult {
  /** Complete JS code for the factory function + bindings const (includes sub-factory code) */
  code: string;
  /** The factory function name (e.g. "__f_a7f3") */
  factoryName: string;
  /** The bindings variable name (e.g. "__b_a7f3") */
  bindingsName: string;
}

/** One slot, or one per branch when they differ. */
type AnchorSlot = string | (string | null)[];

export interface AotCodegenOptions {
  templateComponents?: ReadonlySet<string>;
  wrappable?: boolean;
  anchorSlots?: ReadonlyMap<string, AnchorSlot>;
  sub?: boolean;
  /**
   * In DEV, the template's root factory lists its `<slot>` names and a
   * template component's child factory marks its fragment (BUG-130).
   */
  declareSlots?: boolean;
  /**
   * Guard DEV-only code with `import.meta.env?.DEV`, which native Node can
   * run, in place of `import.meta.env.DEV`. Vite cannot statically replace
   * the optional form once esbuild has lowered `?.` for an older target.
   */
  nodeSafeDevGuard?: boolean;
}

/**
 * Generate AOT code from a PithyNode tree.
 *
 * Produces:
 * 1. Sub-factory code for structural directives (@if branches, @for bodies, @switch cases)
 * 2. A bindings descriptor array (const __b_{hash} = [...])
 * 3. A DOM factory function (function __f_{hash}(__ctx) { ... })
 *
 * The factory creates DOM nodes via createElement/createTextNode,
 * sets static attributes, and calls __applyBindings with the
 * pre-extracted descriptors.
 *
 * Structural directives generate sub-factory functions (via recursive calls)
 * and comment placeholders in the parent factory. Sub-factory code is prepended
 * to the output so function references resolve correctly.
 *
 * **Phase 5 gap:** AOT factories do not set runtime-only DOM properties that
 * `pithyTreeToDom` assigns (`__pithyCtx`, `__pithyNode`, `__nodeId`,
 * `__slotName`, `__fallbackFactory`). Phase 5's `applyBindings()` will need
 * to set these on the factory-created DOM before wiring reactive effects.
 *
 * @param nodes - Parsed PithyNode tree (from parse5ToPithyTree)
 * @param hash - Unique identifier for this template (used in names)
 * @param scopeId - CSS scope ID (e.g. "pithy-abc123")
 *
 * @example
 * ```typescript
 * const result = generateDomFactory(pithyNodes, 'a7f3', 'pithy-abc');
 * // result.code contains the full factory + bindings code
 * // result.factoryName is "__f_a7f3"
 * ```
 */
/** @codexApi {"parent":"pithy.aot.generate-dom-factory","name":"generateDomFactory","stability":"experimental","signature":"(nodes: PithyNode[], hash: string, scopeId?: string, options?: AotCodegenOptions) => AotCodegenResult"} */
export function generateDomFactory(
  nodes: PithyNode[],
  hash: string,
  scopeId?: string,
  options: AotCodegenOptions = {}
): AotCodegenResult {
  // Validate scopeId — it's interpolated into an attribute name (data-scope-{id}),
  // so it must contain only characters valid in HTML attribute names.
  if (scopeId && !/^[a-zA-Z0-9_-]+$/.test(scopeId)) {
    throw new Error(
      `AOT: invalid scopeId "${scopeId}" — must contain only alphanumeric, hyphen, or underscore characters.`
    );
  }

  // Sanitize hash to ensure valid JS identifiers (replace non-alphanumeric with _)
  const safeHash = hash.replace(/[^a-zA-Z0-9_$]/g, '_');
  const factoryName = `__f_${safeHash}`;
  const bindingsName = `__b_${safeHash}`;

  // Accumulate sub-factory code blocks (emitted before this factory)
  const subFactoryCodeBlocks: string[] = [];

  // Accumulate structural descriptors (merged with Phase 1 descriptors)
  const structuralDescriptors: BindingDescriptor[] = [];

  const childFactories = new Map<string, string>();
  const slotFactories = new Map<string, Record<string, string>>();
  const subOptions: AotCodegenOptions = {
    templateComponents: options.templateComponents,
    anchorSlots: options.anchorSlots,
    declareSlots: options.declareSlots,
    nodeSafeDevGuard: options.nodeSafeDevGuard,
  };

  // Generate DOM factory body
  const ctx = createSerializeContext(scopeId);

  // Process all nodes recursively, handling structural directives at every level
  const topLevelVarNames = processNodes(
    nodes,
    ctx,
    safeHash,
    scopeId,
    subFactoryCodeBlocks,
    structuralDescriptors,
    subOptions,
    childFactories,
    slotFactories
  );

  // Generate Phase 1 binding descriptors (non-structural)
  const phase1Descriptors = generateBindings(
    nodes,
    childFactories,
    slotFactories
  );

  // Merge all descriptors: structural first, then Phase 1
  const allDescriptors = [...structuralDescriptors, ...phase1Descriptors];
  const bindingsCode = serializeBindings(allDescriptors);

  // Build factory function body
  const bodyLines: string[] = [];
  bodyLines.push(`const f=document.createDocumentFragment();`);

  // Add all serialized node creation code
  bodyLines.push(...ctx.lines);

  // Append top-level nodes to fragment
  if (topLevelVarNames.length === 1) {
    bodyLines.push(`f.appendChild(${topLevelVarNames[0]});`);
  } else if (topLevelVarNames.length > 1) {
    bodyLines.push(`f.append(${topLevelVarNames.join(',')});`);
  }

  let fragment = options.wrappable ? '(__wrap?__wrap(f):f)' : 'f';
  const bindingsArg = allDescriptors.length > 0 ? bindingsName : '[]';
  const drainArg = options.sub ? ',false' : '';
  const dev = options.nodeSafeDevGuard
    ? 'import.meta.env?.DEV'
    : 'import.meta.env.DEV';
  if (options.declareSlots && options.wrappable) {
    // The runtime reads a root fragment without a slot list as an older build.
    bodyLines.push(
      `const __w=${fragment};`,
      `if(${dev})__w.__pithyChildFactory=true;`
    );
    fragment = '__w';
  } else if (options.declareSlots && !options.sub) {
    const names = collectSlotNames(nodes).map(n => `'${escapeJS(n)}'`);
    bodyLines.push(`if(${dev})f.__pithySlots=[${names.join(',')}];`);
  }
  bodyLines.push(
    `return __applyBindings(${fragment},${bindingsArg},__ctx${drainArg});`
  );

  // Assemble final code: sub-factories first, then this factory
  const codeLines: string[] = [];

  // Sub-factory code blocks (from structural directives)
  for (const block of subFactoryCodeBlocks) {
    codeLines.push(block);
  }

  // Bindings constant (only if non-empty)
  if (allDescriptors.length > 0) {
    codeLines.push(`const ${bindingsName}=${bindingsCode};`);
  }

  // Factory function
  codeLines.push(
    `function ${factoryName}(__ctx${options.wrappable ? ',__wrap' : ''}){`
  );
  codeLines.push(...bodyLines);
  codeLines.push(`}`);

  return {
    code: codeLines.join('\n'),
    factoryName,
    bindingsName,
  };
}

// ─── Internal: recursive tree processing with structural awareness ───────────

/**
 * Process an array of sibling nodes, handling structural directives at every level.
 * Returns the varNames of the processed top-level nodes (for parent.append()).
 *
 * This function replaces the simple for-of loop over serializeNode calls.
 * It detects structural directives (which span siblings for @if chains)
 * and delegates to sub-factory generation, creating comment placeholders
 * in the current factory for the structural nodes.
 *
 * For non-structural elements, it serializes the element shell (no children)
 * via serializeNode, then recursively processes children here.
 */
function processNodes(
  nodes: PithyNode[],
  ctx: SerializeContext,
  safeHash: string,
  scopeId: string | undefined,
  subFactoryCodeBlocks: string[],
  structuralDescriptors: BindingDescriptor[],
  options: AotCodegenOptions,
  childFactories: Map<string, string>,
  slotFactories: Map<string, Record<string, string>>
): string[] {
  const varNames: string[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    // ─── @if/@else-if/@else chain ────────────────────────────────────
    if (node.type === 'element' && node.directives?.if !== undefined) {
      const chain = collectIfChain(nodes, i);
      const pid = node.nodeId ?? `_${i}`;
      i += chain.length - 1; // Skip consumed siblings

      // Generate sub-factory for each branch
      const branches: IfDescriptor['branches'] = [];
      for (let b = 0; b < chain.length; b++) {
        const branchNode = chain[b];
        const branchHash = `${safeHash}_if_${pid}_${b}`;
        const stripped = stripStructuralDirective(branchNode);
        if (branchNode.directives?.switch !== undefined)
          stripped.directives = {
            ...stripped.directives,
            switch: branchNode.directives.switch,
          };
        const sub = generateDomFactory([stripped], branchHash, scopeId, {
          ...options,
          sub: true,
        });
        subFactoryCodeBlocks.push(sub.code);

        const branch: IfDescriptor['branches'][0] = {
          factory: sub.factoryName,
        };
        if (branchNode.directives?.if !== undefined)
          branch.expr = branchNode.directives.if;
        else if (branchNode.directives?.elseIf !== undefined)
          branch.expr = branchNode.directives.elseIf;
        branches.push(branch);
      }

      // Emit comment placeholder
      const commentVar = `c${ctx.commentCount++}`;
      ctx.lines.push(
        `const ${commentVar}=document.createComment('if:${escapeJS(pid)}');`
      );
      markAnchorSlot(ctx, commentVar, options.anchorSlots?.get(pid));
      varNames.push(commentVar);

      structuralDescriptors.push({ t: 'if', pid, branches });
      continue;
    }

    // ─── Orphaned @else-if, @else, @case, @default ────────────────────
    if (
      node.type === 'element' &&
      (node.directives?.elseIf !== undefined ||
        node.directives?.else !== undefined ||
        node.directives?.case !== undefined ||
        isDefaultCase(node))
    ) {
      if (
        node.directives?.elseIf !== undefined ||
        node.directives?.else !== undefined
      )
        console.warn(
          `[pithy:aot] ${node.directives.elseIf !== undefined ? '@else-if' : '@else'} has no @if directly before it; <${node.originalTagName ?? node.tagName}> is dropped`
        );
      else
        console.warn(
          `[pithy:aot] ${node.directives?.case !== undefined ? '@case' : '@default'} has no @switch parent, or its @switch is on a @for element, which ignores it; <${node.originalTagName ?? node.tagName}> is dropped`
        );
      continue;
    }

    // ─── @for loop ───────────────────────────────────────────────────
    if (node.type === 'element' && node.directives?.for) {
      for (const name of node.loopConflicts ?? [])
        console.warn(
          `[pithy:aot] ${loopConflictMessage(node.originalTagName ?? node.tagName ?? '', name)}`
        );
      const pid = node.nodeId ?? `_${i}`;
      const forHash = `${safeHash}_for_${pid}`;
      const stripped = withoutTrackProp(stripStructuralDirective(node));
      const sub = generateDomFactory([stripped], forHash, scopeId, {
        ...options,
        sub: true,
      });
      subFactoryCodeBlocks.push(sub.code);

      const commentVar = `c${ctx.commentCount++}`;
      ctx.lines.push(
        `const ${commentVar}=document.createComment('for:${escapeJS(pid)}');`
      );
      markAnchorSlot(ctx, commentVar, options.anchorSlots?.get(pid));
      varNames.push(commentVar);

      const forDir = node.directives.for;
      const desc: ForDescriptor = {
        t: 'for',
        pid,
        item: forDir.itemVar,
        expr: forDir.collectionExpr,
        factory: sub.factoryName,
      };
      if (forDir.indexVar) desc.index = forDir.indexVar;
      if (forDir.trackBy) desc.trackBy = forDir.trackBy;
      const forTag = node.originalTagName ?? node.tagName;
      if (forTag) desc.tag = forTag;
      structuralDescriptors.push(desc);
      continue;
    }

    // ─── @switch block ───────────────────────────────────────────────
    if (node.type === 'element' && node.directives?.switch !== undefined) {
      const pid = node.nodeId ?? `_${i}`;
      // Ensure the original node has nodeId so generateBindings can find it too
      if (!node.nodeId) node.nodeId = pid;

      // Serialize the switch container (without children, without @switch directive).
      // nodeId is guaranteed set above, so data-pid is always emitted.
      const switchShell: PithyNode = {
        ...node,
        children: [],
        directives: stripSwitchDirective(node.directives),
      };
      const shellResult = serializeNode(switchShell, ctx);
      if (shellResult) {
        varNames.push(shellResult.varName);
        markAnchorSlot(
          ctx,
          shellResult.varName,
          node.directives.defer
            ? caseSlots(node)
            : options.anchorSlots?.get(switchKey(pid))
        );
      }
      warnElement(node, node.originalTagName ?? node.tagName ?? '');

      // Generate sub-factory for each @case/@default child
      const cases: SwitchDescriptor['cases'] = [];
      let dropped: string | undefined;
      for (let c = 0; c < (node.children ?? []).length; c++) {
        const caseNode = node.children![c];
        if (
          caseNode.type !== 'element' ||
          (caseNode.directives?.case === undefined && !isDefaultCase(caseNode))
        ) {
          for (const name of caseNode.loopConflicts ?? [])
            console.warn(
              `[pithy:aot] ${loopConflictMessage(caseNode.originalTagName ?? caseNode.tagName ?? '', name)}`
            );
          if (caseNode.type === 'element')
            dropped ??= `<${caseNode.originalTagName ?? caseNode.tagName}>`;
          else if (caseNode.type === 'slot') dropped ??= '<slot>';
          else if (caseNode.type === 'text' && caseNode.textContent?.trim())
            dropped ??= JSON.stringify(caseNode.textContent.trim());
          continue;
        }

        const caseHash = `${safeHash}_sw_${pid}_${c}`;
        const stripped = stripStructuralDirective(caseNode);
        if (caseNode.directives?.switch !== undefined)
          stripped.directives = {
            ...stripped.directives,
            switch: caseNode.directives.switch,
          };
        const sub = generateDomFactory([stripped], caseHash, scopeId, {
          ...options,
          sub: true,
        });
        subFactoryCodeBlocks.push(sub.code);

        const caseDesc: SwitchDescriptor['cases'][0] = {
          factory: sub.factoryName,
        };
        if (caseNode.directives?.case !== undefined)
          caseDesc.val = caseNode.directives.case;
        cases.push(caseDesc);
      }

      if (dropped)
        console.warn(
          `[pithy:aot] @switch renders only its @case/@default children; ${dropped} is dropped`
        );

      structuralDescriptors.push({
        t: 'switch',
        pid,
        expr: node.directives.switch,
        cases,
      });
      continue;
    }

    // ─── Text nodes ─────────────────────────────────────────────────
    if (node.type === 'text') {
      const result = serializeNode(node, ctx);
      if (result) varNames.push(result.varName);
      continue;
    }

    // ─── Slot nodes (content projection) ─────────────────────────────
    if (node.type === 'slot') {
      const slotName = node.slotName ?? '';
      const pid = node.nodeId ?? `_slot_${ctx.commentCount}`;
      // A factory is one render scope; only its first slot of a name gets content.
      const dup = structuralDescriptors.some(
        d => d.t === 'proj' && d.name === slotName
      );

      // Emit comment anchor for the slot
      const commentVar = `c${ctx.commentCount++}`;
      const anchor = dup ? `slot-dup:${pid}` : `slot:${slotName}`;
      ctx.lines.push(
        `const ${commentVar}=document.createComment('${escapeJS(anchor)}');`
      );
      varNames.push(commentVar);

      // Build projection descriptor
      const projDesc: ProjectionDescriptor = {
        t: 'proj',
        pid,
        name: slotName,
      };
      if (dup) projDesc.dup = true;

      // Generate sub-factory for fallback content if present
      if (node.fallbackChildren && node.fallbackChildren.length > 0) {
        const fbHash = `${safeHash}_slot_${pid}`;
        // Roots of the fallback factory, so bare text binds at its root.
        const roots = node.fallbackChildren.map(child =>
          child.parentId === node.nodeId
            ? { ...child, parentId: undefined }
            : child
        );
        const sub = generateDomFactory(roots, fbHash, scopeId, {
          ...options,
          sub: true,
        });
        subFactoryCodeBlocks.push(sub.code);
        projDesc.fallback = sub.factoryName;
      }

      structuralDescriptors.push(projDesc);
      continue;
    }

    // ─── Regular element (no structural directive on THIS node) ──────
    // Serialize element shell (without children) via serializeNode,
    // then process children recursively with structural awareness.
    if (node.type === 'element') {
      const shell: PithyNode = { ...node, children: [] };
      const result = serializeNode(shell, ctx);
      if (!result) continue;

      const tag = node.originalTagName ?? node.tagName ?? '';
      for (const name of componentChildDirectives(node))
        console.warn(
          `[pithy:aot] ${componentChildDirectiveMessage(tag, name)}`
        );
      warnElement(node, tag);
      if (
        node.isComponent &&
        node.nodeId &&
        node.children?.length &&
        options.templateComponents?.has(tag)
      ) {
        const { children, anchorSlots } = asTemplateRoots(
          node.children,
          node.nodeId,
          tag
        );
        const sub = generateDomFactory(
          children,
          `${safeHash}_tpl_${node.nodeId}`,
          scopeId,
          { ...options, wrappable: true, anchorSlots }
        );
        subFactoryCodeBlocks.push(sub.code);
        childFactories.set(node.nodeId, sub.factoryName);
        varNames.push(result.varName);
        continue;
      }

      // Each slot mount renders and binds its content afresh, as dev does.
      if (node.isComponent && node.nodeId && node.children?.length) {
        const slots: Record<string, string> = Object.create(null);
        let n = 0;
        for (const [name, group] of groupSlots(
          node.children,
          node.nodeId,
          tag
        )) {
          const sub = generateDomFactory(
            group,
            `${safeHash}_cs_${node.nodeId}_${n++}`,
            scopeId,
            { ...options, sub: true }
          );
          subFactoryCodeBlocks.push(sub.code);
          slots[name] = sub.factoryName;
        }
        slotFactories.set(node.nodeId, slots);
        varNames.push(result.varName);
        continue;
      }

      // Recursively process children (handles nested structural directives)
      const leave = enterTemplate(node, result.varName, ctx);
      const childVarNames = processNodes(
        node.children ?? [],
        ctx,
        safeHash,
        scopeId,
        subFactoryCodeBlocks,
        structuralDescriptors,
        node.directives?.defer
          ? { ...options, anchorSlots: deferAnchorSlots(node.children ?? []) }
          : options,
        childFactories,
        slotFactories
      );

      leave();
      appendChildren(node, result.varName, childVarNames, ctx);

      varNames.push(result.varName);
      continue;
    }
  }

  return varNames;
}

function markAnchorSlot(
  ctx: SerializeContext,
  varName: string,
  slot: AnchorSlot | undefined
): void {
  if (slot === undefined) return;
  const literal = (name: string | null) =>
    name === null ? 'null' : `'${escapeJS(name)}'`;
  const value = Array.isArray(slot)
    ? `[${slot.map(literal).join(',')}]`
    : literal(slot);
  ctx.lines.push(`${varName}.__pithyAnchorSlot=${value};`);
}

const slotOf = (node: PithyNode): string | null =>
  node.directives?.slot ?? null;

/** The slot of each case of a `@switch`, when any names one. */
function caseSlots(node: PithyNode): (string | null)[] | undefined {
  const names = (node.children ?? [])
    .filter(
      child =>
        child.type === 'element' &&
        (child.directives?.case !== undefined || isDefaultCase(child))
    )
    .map(slotOf);
  return names.some(Boolean) ? names : undefined;
}

const switchKey = (pid: string): string => `switch:${pid}`;

/**
 * The slots of the branches, loops and cases a `@defer` holds, which must move
 * with their anchor: directly, or in plain elements that name no slot.
 */
function deferAnchorSlots(
  nodes: PithyNode[],
  slots = new Map<string, AnchorSlot>()
): Map<string, AnchorSlot> {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const d = node.directives;
    if (node.type !== 'element') continue;
    if (d?.if !== undefined) {
      const chain = collectIfChain(nodes, i);
      const names = chain.map(slotOf);
      if (node.nodeId && names.some(Boolean))
        slots.set(
          node.nodeId,
          names[0] && names.every(name => name === names[0]) ? names[0] : names
        );
      i += chain.length - 1;
    } else if (d?.for) {
      if (node.nodeId && d.slot) slots.set(node.nodeId, d.slot);
    } else if (d?.slot || node.isComponent || d?.defer) {
      continue;
    } else if (d?.switch !== undefined) {
      const names = caseSlots(node);
      if (node.nodeId && names) slots.set(switchKey(node.nodeId), names);
    } else deferAnchorSlots(node.children ?? [], slots);
  }
  return slots;
}

const BLANK = /^[ \t\n\f\r]*$/;

function warnMixedChainSlots(
  nodes: PithyNode[],
  ownerTag: string,
  outcome: string
): void {
  let chainSlot: string | undefined;
  let inChain = false;
  let chainWarned = false;
  for (const { directives: d } of nodes) {
    const isBranch = d?.elseIf !== undefined || d?.else !== undefined;
    if (d?.if !== undefined) {
      inChain = true;
      chainSlot = d.slot;
      chainWarned = false;
    } else if (!isBranch) {
      inChain = false;
    }
    if (isBranch && inChain && d.slot !== chainSlot && !chainWarned) {
      chainWarned = true;
      console.warn(
        `[pithy:aot] <${ownerTag}>: the branches of an @if chain carry different slots ` +
          `(${chainSlot ?? 'none'} and ${d.slot ?? 'none'}). ${outcome}`
      );
    }
    if (d?.else !== undefined) inChain = false;
  }
}

/** Groups a component's children by slot name, as `collectSlotMap` does. */
function groupSlots(
  nodes: PithyNode[],
  ownerId: string,
  ownerTag: string
): Map<string, PithyNode[]> {
  warnMixedChainSlots(
    nodes,
    ownerTag,
    'Each slot keeps only the branches that name it; a branch cut off from its @if is dropped.'
  );
  const groups = new Map<string, PithyNode[]>();
  for (const child of nodes) {
    const name = child.directives?.slot || '';
    const root =
      child.parentId === ownerId ? { ...child, parentId: undefined } : child;
    const group = groups.get(name);
    if (group) group.push(root);
    else groups.set(name, [root]);
  }
  const blank = (n: PithyNode) =>
    n.type === 'text' && BLANK.test(n.textContent ?? '');
  const main = groups.get('');
  if (main) {
    let start = 0;
    let end = main.length;
    while (start < end && blank(main[start])) start++;
    while (end > start && blank(main[end - 1])) end--;
    if (start < end) groups.set('', main.slice(start, end));
    else groups.delete('');
  }
  return groups;
}

function asTemplateRoots(
  nodes: PithyNode[],
  ownerId: string,
  ownerTag: string
): { children: PithyNode[]; anchorSlots: Map<string, string> } {
  const anchorSlots = new Map<string, string>();
  warnMixedChainSlots(
    nodes,
    ownerTag,
    'The whole chain is placed by its first branch.'
  );

  const children = nodes.map(child => {
    const root =
      child.parentId === ownerId ? { ...child, parentId: undefined } : child;
    const d = root.directives;
    const isHead = d?.if !== undefined;
    const isBranch = d?.elseIf !== undefined || d?.else !== undefined;
    const isLoop = d?.for !== undefined;

    if (!d || d.slot === undefined || !(isHead || isBranch || isLoop))
      return root;

    if (root.nodeId && (isHead || isLoop)) anchorSlots.set(root.nodeId, d.slot);
    const { slot: _slot, ...directives } = d;
    return { ...root, directives };
  });

  return { children, anchorSlots };
}

/**
 * Remove the `switch` field from a ParsedDirectives object.
 * Used to serialize the switch container element without the @switch directive
 * (since the directive is captured in the SwitchDescriptor instead).
 */
function stripSwitchDirective(
  d: NonNullable<PithyNode['directives']>
): PithyNode['directives'] {
  const { switch: _switch, ...rest } = d;
  return Object.keys(rest).length > 0
    ? (rest as PithyNode['directives'])
    : undefined;
}

/** Build-time copies of dev's `[slot]`, shared-slot and SVG `@bind` warnings. */
function warnElement(node: PithyNode, tag: string): void {
  const d = node.directives;
  // A component's name says nothing about the namespace of what it renders.
  if (!node.isComponent) {
    if (d?.bind !== undefined && isSvgNode(node))
      console.warn(`[pithy:aot] ${svgBindMessage(node.tagName ?? tag)}`);
    return;
  }
  if (d?.bound?.slot !== undefined)
    console.warn(`[pithy:aot] ${boundSlotMessage(tag)}`);
  for (const slot of sharedSlots(node.children ?? []))
    console.warn(`[pithy:aot] ${sharedSlotMessage(tag, slot)}`);
}

/** `track` belongs to the `@for`, not to a component's props (BUG-110). */
function withoutTrackProp(node: PithyNode): PithyNode {
  if (!node.isComponent || node.attrs?.track === undefined) return node;
  const { track: _track, ...attrs } = node.attrs;
  return { ...node, attrs };
}
