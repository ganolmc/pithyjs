# Loop Helpers

**Module**: `@pithyjs/core/compile/forLoops/loopHelpers`
**Category**: DOM Utilities for Loop Management

## Overview

Low-level DOM manipulation utilities for managing loop item ranges. These functions handle the creation, insertion, and removal of loop items using comment-based range markers.

## Range-Based Architecture

Loop items are wrapped in comment markers to enable efficient range operations:

```html
<!--#for:item:start key="user-123"-->
<div>Alice</div>
<span>Developer</span>
<!--#for:item:end key="user-123"-->
```

This allows:
- Moving entire ranges as units (no individual node moves)
- Removing all content between markers atomically
- Preserving DOM structure during reorders

## API

### DOM Insertion

#### `safeInsertBefore(parent, newNode, referenceNode)`

Safely inserts a node before a reference node, with fallback to `appendChild` if reference is invalid.

**Why needed**: During concurrent updates, reference nodes can become detached. This prevents errors.

### Range Operations

#### `createItemRange(key: string)`

Creates start/end comment markers for a loop item.

```typescript
const { start, end } = createItemRange('user-42');
// start: <!--#for:item:start key="user-42"-->
// end:   <!--#for:item:end key="user-42"-->
```

#### `wrapInRange(start, content, end)`

Wraps content between comment markers.

```typescript
const fragment = wrapInRange(start, itemContent, end);
// Returns: start → content → end (as DocumentFragment)
```

#### `detachRange(start, end)`

Removes all nodes between (and including) the range markers.

```typescript
detachRange(start, end);
// Removes: start, all siblings until end, and end itself
```

**Performance**: O(n) where n = nodes in range

### Element Utilities

#### `getFirstElement(fragment)`

Extracts the first HTMLElement from a DocumentFragment.

**Optimization**: Traverses only until first element found (doesn't convert full NodeList).

#### `markElementsAsLoopGenerated(fragment, node)`

Tags all elements in a fragment with `data-loop-generated="true"` for safe cleanup.

**Optimization**: Uses targeted selectors based on node IDs when possible.

## Integration

Used by:
- [`createLoopManager`](./createLoopManager.md) - Creates and manages item ranges
- [`loopCleanup`](./loopCleanup.md) - Detaches ranges during cleanup

See also:
- [For Loops Overview](./README.md)
