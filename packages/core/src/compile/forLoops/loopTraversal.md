# Loop Traversal

**Module**: `@pithyjs/core/compile/forLoops/loopTraversal`
**Category**: AST Node Discovery

## Overview

AST traversal utilities for discovering nested loop nodes. Used for caching and preprocessing before binding.

## API

### `findAllNestedLoopNodes(node: PithyNode): PithyNode[]`

Recursively finds all `@for` loop nodes nested within the given node.

**Parameters:**
- `node` - The AST node to search within

**Returns:** Array of all nested loop nodes (excluding the node itself)

**Example:**
```typescript
const node = {
  tagName: 'div',
  children: [
    { tagName: 'ul', children: [
      { tagName: 'li', directives: { for: {...} } }  // ← Found
    ]},
    { tagName: 'p', directives: { for: {...} } }      // ← Found
  ]
};

const nested = findAllNestedLoopNodes(node);
// Returns: [li node, p node]
```

**Performance**: O(n) where n = total nodes in subtree

**Caching:** Results are cached on the AST node (`node.__nested`) to avoid repeated traversals:
```typescript
const nested = node.__nested ?? (node.__nested = findAllNestedLoopNodes(node));
```

## Use Cases

1. **Preprocessing** - Discover all loops before binding
2. **Dependency tracking** - Know which child contexts need creation
3. **Double-binding prevention** - Skip loops already processed by conditionals

## Integration

Used by:
- [`bindForLoops`](./bindForLoops.md) - Finds nested loops for binding
- [`createLoopManager`](./createLoopManager.md) - Finds nested loops in item templates

See also:
- [For Loops Overview](./README.md)
