# createLoopManager

**Module**: `@pithyjs/core/compile/forLoops/createLoopManager`
**Category**: Loop State Management & Reconciliation

## Overview

The core loop reconciliation engine. Manages loop items with **keyed tracking**, **minimal DOM moves**, and **O(1) signal updates**. Uses **LIS (Longest Increasing Subsequence)** algorithm for optimal reordering.

This is where PithyJS's performance advantage comes from - no virtual DOM, no full re-renders, only precise DOM operations.

## API

### `createLoopManager<T>(options): LoopManager<T>`

Creates a manager instance for a single `@for` loop.

**Options:**
- `anchor` - Comment anchor for insertion point
- `trackByFn` - Key extraction function `(item, idx) => string`
- `parentCtx` - Parent template context
- `itemVar` - Variable name for item (e.g., `"todo"`)
- `indexVar` - Variable name for index (e.g., `"i"`)

**Returns:** `LoopManager` with methods:
- `update(collection, node?)` - Update loop to match new collection
- `destroyAll()` - Remove all items and cleanup

**Example:**
```typescript
const manager = createLoopManager({
  anchor: commentNode,
  trackByFn: (item, idx) => String(item.id),
  parentCtx: { todos, addTodo },
  itemVar: 'todo',
  indexVar: 'i'
});

// Render initial items
manager.update([{ id: 1, title: 'Task' }], astNode);

// Update when collection changes
manager.update([{ id: 1, title: 'Updated' }, { id: 2, title: 'New' }], astNode);

// Cleanup
manager.destroyAll();
```

## Architecture

### Keyed Map

Items stored in a `Map<string, LoopItem>` for O(1) lookup:

```typescript
const items = new Map();
// Key format: trackByFn(item, idx) → 'user-123'
items.set('user-123', {
  key: 'user-123',
  signals: { itemSig, idxSig, ... },
  start: <!--#for:item:start-->,
  end: <!--#for:item:end-->,
  fragment: ...,
  destroy: () => {...}
});
```

### Range-Based DOM

Each item wrapped in comment markers:

```html
<!--#for:item:start key="user-123"-->
<div>Alice</div>
<span>Developer</span>
<!--#for:item:end key="user-123"-->
```

Benefits:
- Move entire ranges as units (no individual node moves)
- Atomic add/remove operations
- Stable insertion points

## Update Algorithm

The `update()` method uses a two-path strategy based on churn:

### Path 1: Minimal Moves (< 50% churn)

Uses **LIS algorithm** to minimize DOM moves:

```
Old: [A, B, C, D, E]
New: [A, C, E, B, D]

LIS of new positions: [A, C, E]  ← Keep these in place
Move only: [B, D]                 ← Only these move

Result: 2 moves instead of 5
```

**Steps:**
1. **Key diff** - Identify adds/removes/keeps
2. **Remove missing items** - Call `destroy()` on removed items
3. **Compute LIS** - Find longest sequence already in correct order
4. **Reorder** - Move only items not in LIS
5. **Add new items** - Create and insert new items
6. **Update signals** - Batch update positional signals

**Complexity:** O(n log n) for LIS, but minimal actual DOM operations

### Path 2: Rebuild (≥ 50% churn)

For heavy churn, rebuild everything in one batch:

```
Old: [A, B, C, D, E]
New: [X, Y, Z]

Churn: (3 added + 5 removed) / 3 = 266% > 50%
→ Use rebuild path
```

**Steps:**
1. Create `DocumentFragment`
2. For each new item (in order):
   - Reuse existing if key matches
   - Create new otherwise
3. Single `insertBefore` with entire fragment

**Complexity:** O(n), but single DOM operation

### Churn Threshold

```typescript
const REBUILD_THRESHOLD = 0.5;  // 50%
const churn = (addedCount + removedCount) / Math.max(1, n);

if (churn > REBUILD_THRESHOLD) {
  // Rebuild path
} else {
  // Minimal moves path (LIS)
}
```

**Why 50%?** Empirically determined balance between:
- LIS overhead (O(n log n))
- DOM operation cost (moves expensive)

## Item Lifecycle

### Creation (`createLoopItem`)

1. **Build DOM** from AST using [`pithyTreeToDom`](../pithyTreeToDom.ts)
2. **Create signals** for item data + positional values
3. **Tag elements** with `data-loop-generated="true"`
4. **Bind directives** (events, classes, text interpolations)
5. **Bind nested loops** recursively
6. **Wrap in range** markers
7. **Return** `LoopItem` with `destroy()` cleanup

### Update

Signal-based updates (no re-render):

```typescript
// Item data changed
existing.signals.itemSig.set(() => newItem);

// Position changed
updateLoopSignals(existing.signals, newIdx, newTotal);
// Batched update of: idx, first, last, even, odd, count
```

### Removal

```typescript
loopItem.destroy();
// 1. Run all disposers (unsubscribe effects)
// 2. Remove DOM range (detachRange)
items.delete(key);
```

## Performance Characteristics

| Operation | Complexity | Notes |
|-----------|------------|-------|
| Add item | O(1) | Create + insert |
| Remove item | O(1) | Destroy + delete from map |
| Update item | O(1) | Signal.set() |
| Reorder | O(n log n) | LIS computation |
| Heavy churn (>50%) | O(n) | Rebuild fast-path |
| Position updates | O(n) | But batched per item |

## Visual Feedback

Optional flash indicators for debugging (dev mode):

```typescript
const FLASH_ON_INSERT = true;   // Flash new items
const FLASH_ON_MOVE = false;    // Don't flash moves
const FLASH_ON_UPDATE = "shallow-nested-ignored";  // Smart diffing
```

**Flash policies:**
- `"none"` - No flashing
- `"identity"` - Flash on `prevItem !== newItem`
- `"shallow-nested-ignored"` - Flash only if shallow properties changed

## Error Handling

- **Duplicate keys** - Dev warning + continue
- **Missing node** - Skip (shouldn't happen)
- **Non-array collection** - Render empty + warn

## Integration

Uses:
- [`loopSignals`](./loopSignals.md) - Creates reactive signals per item
- [`loopHelpers`](./loopHelpers.md) - DOM range operations
- [`loopCleanup`](./loopCleanup.md) - Template cleanup
- [`loopTraversal`](./loopTraversal.md) - Find nested loops
- [`pithyTreeToDom`](../pithyTreeToDom.ts) - Build item DOM
- [`bindTemplateDirectives`](../compileTemplate.ts) - Bind item content

Called by:
- [`bindForLoops`](./bindForLoops.md) - Creates manager for each loop

## Advanced: LIS Algorithm

The **Longest Increasing Subsequence** minimizes DOM moves:

```typescript
function lis(a: number[]): number[] {
  // Returns indices of longest increasing subsequence
  // O(n log n) with binary search
}

// Example:
const positions = [2, 1, 3, 0, 4];
const lisIndices = lis(positions);  // [1, 3, 4] (values 1, 3, 4)
// Items at these indices don't move
```

**Why this works:**
- Items in LIS are already in correct relative order
- Only items not in LIS need to move
- Minimizes DOM operations (moves are expensive)

## Example Scenarios

### Add item
```
Before: [A, B, C]
After:  [A, B, C, D]

Operations:
1. Create item D (createLoopItem)
2. Insert range before anchor
3. Update positional signals for all (batched)
```

### Remove item
```
Before: [A, B, C]
After:  [A, C]

Operations:
1. items.get('B').destroy()
2. items.delete('B')
3. Update positional signals for C
```

### Reorder
```
Before: [A, B, C, D]
After:  [A, C, D, B]

LIS: [A, C, D] → Don't move
Move: [B] → Move to end

Operations:
1. collectRange(B.start, B.end)
2. insertBefore(fragment, anchor)
3. Update all positional signals (batched)
```

### Update item
```
Before: [{ id: 1, name: 'Alice' }]
After:  [{ id: 1, name: 'Alice Smith' }]

Operations:
1. existing.signals.itemSig.set(() => newItem)
   → Only text node with {{ item().name }} updates
   → O(1) operation, no re-render
```

See also:
- [For Loops Overview](./README.md)
- [Bind For Loops](./bindForLoops.md)
- [Loop Signals](./loopSignals.md)
