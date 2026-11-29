# bindForLoops

**Module**: `@pithyjs/core/compile/forLoops/bindForLoops`
**Category**: Loop Directive Binding

## Overview

Entry point for binding `@for` loop directives. Discovers loop nodes in the AST, finds their DOM anchors, and creates reactive `LoopManager` instances for each loop.

## API

### `bindForLoops(nodes, rootEl, ctx, disposers?, processedNodeIds?): void`

Binds all `@for` loops found in the given AST nodes to their DOM anchors.

**Parameters:**
- `nodes` - AST nodes to search for loops
- `rootEl` - Root DOM element/fragment containing the anchors
- `ctx` - Parent template context (reactive values, functions, etc.)
- `disposers` - Array to collect cleanup functions (optional)
- `processedNodeIds` - Set of node IDs already processed by conditionals (optional)

**Process:**
1. Build nodeId → DOM anchor map (comments + elements)
2. Collect top-level + nested loop nodes from AST
3. Filter out loops already bound by conditionals
4. For each loop:
   - Find its Comment anchor in DOM
   - Compile collection expression + trackBy function
   - Create `LoopManager` instance
   - Set up reactive effect for collection changes

**Example Usage:**
```typescript
const disposers = [];
const processedIds = new Set();

bindForLoops(
  astNodes,
  fragment,
  { todos, users },
  disposers,
  processedIds
);

// Later cleanup:
disposers.forEach(fn => fn());
```

## Loop Discovery

### Top-Level Loops

Nodes at the current level with `@for` directives:
```html
<div>
  <ul @for="(item, i) of items()" track="item.id">  ← Found
    ...
  </ul>
</div>
```

### Nested Loops

Loops inside child nodes (uses [`loopTraversal`](./loopTraversal.md)):
```html
<div>
  <section>
    <ul @for="(item, i) of items()" track="item.id">  ← Found (nested)
      <li @for="(tag, j) of item().tags" track="tag">  ← Found (nested)
        ...
      </li>
    </ul>
  </section>
</div>
```

**Caching:** Results cached on AST node (`node.__nested`) to avoid repeated traversals.

## Comment Anchor System

Loops require Comment anchors (not HTMLElement anchors):

**Why:** Comment anchors provide stable insertion points that don't interfere with loop content.

**Created by:** [`pithyTreeToDom`](../pithyTreeToDom.ts) during initial DOM build:
```typescript
// For loop node:
<p @for="(item, i) of items()">{{ item().name }}</p>

// Becomes:
<!--Placeholder for loop items pid="r5"-->
```

**Validation:** `bindForLoops` skips any loop whose anchor is not a Comment:
```typescript
if (!(anchor instanceof Comment)) {
  console.log(`❌ SKIPPED: Anchor is not a Comment`);
  continue;
}
```

## TrackBy Compilation

The `track` attribute is compiled once per loop and reused:

```typescript
// Template:
<li @for="(todo, i) of todos()" track="todo.id">

// Compiled to function:
const getTrackBy = (item, idx) => String(item.id);
```

**Fallback:** If no `track` specified, uses index:
```typescript
const getTrackBy = (_item, idx) => String(idx);
```

## Reactive Effect

Each loop has a reactive effect that watches the collection:

```typescript
const stop = effect(() => {
  const coll = getCollection();
  if (Array.isArray(coll)) {
    loopManager.update(coll, node);
  } else {
    console.warn('[bindForLoops] collection is not an array');
    loopManager.update([], node);
  }
});

disposers.push(stop);  // Cleanup on component unmount
```

**Error Handling:**
- Non-array collections → warn + render empty
- `ReferenceError` for nested loops → silently suppress (will bind when parent context ready)

## Double-Binding Prevention

Loops inside `@if` conditionals are handled specially:

**Problem:** Without tracking, loops get bound twice:
1. By `handleConditionalChain` when rendering conditional content
2. By top-level `bindForLoops` scanning all nodes

**Solution:** `processedNodeIds` parameter tracks nodes already bound:
```typescript
const unprocessedNested = nested.filter(
  n => !n.nodeId || !processedNodeIds.has(n.nodeId)
);
```

See: [Conditional Integration](#conditional-integration)

## Performance Characteristics

- **AST traversal**: O(n) where n = nodes in tree
- **Anchor lookup**: O(1) via Map
- **TrackBy compilation**: Once per loop (cached)
- **Reactive effect**: O(1) setup per loop

## Conditional Integration

Loops inside conditionals require special handling:

```html
<div @if="show()">
  <ul @for="(item, i) of items()" track="item.id">
    {{ item().name }}
  </ul>
</div>
```

**Flow:**
1. `bindConditionals` discovers the `@if` chain
2. `handleConditionalChain` rebuilds DOM from AST when `show()` is true
3. `handleConditionalChain` calls `bindForLoops` for its content
4. `handleConditionalChain` marks all node IDs as processed
5. Top-level `bindForLoops` receives `processedNodeIds` and skips those loops

**Result:** Each loop bound exactly once, no duplicate rendering.

## Integration

Calls:
- [`createLoopManager`](./createLoopManager.md) - Creates manager for each loop
- [`findAllNestedLoopNodes`](./loopTraversal.md) - Discovers nested loops
- `compileExpression` - Compiles collection + track expressions

Called by:
- [`compileTemplate`](../compileTemplate.ts) - Binds all loops in template
- [`handleConditionalChain`](../handleConditionalChain.ts) - Binds loops in conditionals

See also:
- [For Loops Overview](./README.md)
- [Loop Manager](./createLoopManager.md)
