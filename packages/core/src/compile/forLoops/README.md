# For Loops (@for)

**Module**: `@pithyjs/core/compile/forLoops`
**Category**: Structural Directive

## Overview

PithyJS's `@for` directive provides **keyed, reactive list rendering** with minimal DOM operations and zero component re-renders. Built on fine-grained reactivity, it uses:

- **Comment anchors** instead of wrapper elements
- **LIS algorithm** for minimal reordering moves
- **Range-based DOM** for atomic operations
- **O(1) signal updates** when items change
- **Automatic cleanup** on unmount

**Key Characteristics:**
- No virtual DOM diffing
- Items never re-render, only update
- Supports deep nesting (loops in loops, loops in conditionals)
- Dev-mode duplicate key detection
- Configurable visual feedback for debugging

## Syntax

```html
<div @for="(item, index) of collection()" track="item.id">
  {{ item().name }} - Position {{ index() }}
</div>
```

**Parts:**
- `(item, index)` - Loop variable names (index optional)
- `of collection()` - Array expression (must be reactive)
- `track="item.id"` - Stable key for identity tracking

**Available Signals per Item:**
- `item()` - The item data
- `index()` - Current position (0-based)
- `count()` - Total items in collection
- `first()` - Boolean: is this the first item?
- `last()` - Boolean: is this the last item?
- `even()` - Boolean: is index even?
- `odd()` - Boolean: is index odd?

See [Loop Signals](./loopSignals.md) for detailed documentation.

## Architecture

### System Components

```
@for directive
    ↓
bindForLoops (entry point)
    ↓
createLoopManager (reconciliation engine)
    ↓ uses
    ├─ loopSignals (reactive item context)
    ├─ loopHelpers (DOM range operations)
    ├─ loopTraversal (nested loop discovery)
    └─ loopCleanup (static template removal)
```

### Component Responsibilities

| Component | Purpose | Documentation |
|-----------|---------|---------------|
| **bindForLoops** | Entry point, comment anchor creation, trackBy compilation | [bindForLoops.md](./bindForLoops.md) |
| **createLoopManager** | Reconciliation engine with LIS algorithm | [createLoopManager.md](./createLoopManager.md) |
| **loopSignals** | Creates 7 reactive signals per item | [loopSignals.md](./loopSignals.md) |
| **loopHelpers** | DOM utilities for range operations | [loopHelpers.md](./loopHelpers.md) |
| **loopTraversal** | AST traversal for nested loops | [loopTraversal.md](./loopTraversal.md) |
| **loopCleanup** | Static template cleanup | [loopCleanup.md](./loopCleanup.md) |

## How It Works

### 1. Initialization

When `@for` is encountered:

```typescript
// Original template
<ul>
  <li @for="(item, i) of todos()" track="item.id">{{ item().text }}</li>
</ul>

// Becomes in DOM
<ul>
  <!--#for:anchor-->
</ul>
```

The `<li>` host element is **removed** and replaced with a comment anchor. Items are inserted after the anchor.

### 2. Rendering Items

Each item is wrapped in start/end comments:

```html
<ul>
  <!--#for:anchor-->
  <!--#for:item:start key="1"-->
  <li>Buy milk</li>
  <!--#for:item:end key="1"-->
  <!--#for:item:start key="2"-->
  <li>Walk dog</li>
  <!--#for:item:end key="2"-->
</ul>
```

**Benefits:**
- Move entire ranges as units
- Atomic add/remove operations
- Stable insertion points

### 3. Updates

When collection changes:

```typescript
// Add item
todos.set([...todos(), { id: 3, text: 'New task' }]);
// → Creates new range, inserts before anchor

// Remove item
todos.set(todos().filter(t => t.id !== 2));
// → Calls destroy() on item 2, removes its range

// Update item
todos.set(todos().map(t => t.id === 1 ? { ...t, text: 'Updated' } : t));
// → existing.signals.itemSig.set(newItem)
// → Only text node updates (O(1), no re-render)

// Reorder
todos.set([todos()[2], todos()[0], todos()[1]]);
// → LIS finds [0, 1] don't need to move
// → Only moves item 2 (minimal DOM operations)
```

A kept row is not rebuilt, so a component in it keeps the props it was built with. Pass an accessor to keep a prop live: `title="t"` or `title="() => t().name"`, not `title="t().name"`. If the component accepts only a plain value, use a `track` value that changes with the item. In dev, a primitive prop that went stale this way logs one warning for each template site, in a microtask after the write, so it compares the final value. A prop expression that is not pure, such as one using `Math.random()`, can warn with no stale value to fix, so read it once outside the template.

### 4. Cleanup

When loop unmounts or items are removed:

```typescript
loopItem.destroy();
// 1. Runs all disposers (effect cleanups)
// 2. Removes DOM range (detachRange)
// 3. Deletes from items Map
```

## Integration with Conditionals

For loops work seamlessly inside conditionals:

```html
<div @if="showList()">
  <div @for="(item, i) of items()" track="item.id">
    {{ item().name }}
  </div>
</div>
```

**How it works:**
1. `handleConditionalChain` rebuilds DOM from AST (not cloning)
2. Calls `bindForLoops` to process nested loops
3. Loop manager creates item contexts
4. `bindTemplateDirectives` binds text interpolations last

**Double-binding prevention:**
- Conditional chains track processed node IDs
- `bindForLoops` skips already-processed nodes
- Prevents duplicate rendering

See [handleConditionalChain.ts](../handleConditionalChain.ts) for implementation.

## Performance Characteristics

| Operation | Time Complexity | DOM Operations |
|-----------|----------------|----------------|
| Add item | O(1) | 1 insert |
| Remove item | O(1) | 1 range detach |
| Update item data | O(1) | 0 (signal update) |
| Reorder (minimal) | O(n log n) | ~2-5 moves |
| Heavy churn (>50%) | O(n) | 1 batch insert |
| Position updates | O(n) | 0 (signal updates) |

**Key Optimizations:**
- LIS algorithm minimizes moves during reordering
- Rebuild fast-path for heavy churn
- Signal-based updates (no re-renders)
- Batched positional signal updates

## Examples

### Basic List

```typescript
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';

const users = signal([
  { id: 1, name: 'Alice', role: 'Admin' },
  { id: 2, name: 'Bob', role: 'User' },
  { id: 3, name: 'Charlie', role: 'User' }
]);

const component = html`
  <ul>
    <li @for="(user, i) of users()" track="user.id">
      {{ i() + 1 }}. {{ user().name }} ({{ user().role }})
    </li>
  </ul>
`;
```

### Nested Loops

```typescript
const categories = signal([
  { id: 1, name: 'Fruits', items: ['Apple', 'Banana'] },
  { id: 2, name: 'Vegetables', items: ['Carrot', 'Broccoli'] }
]);

const component = html`
  <div @for="(cat, i) of categories()" track="cat.id">
    <h3>{{ cat().name }}</h3>
    <ul>
      <li @for="(item, j) of cat().items" track="j()">
        {{ item() }}
      </li>
    </ul>
  </div>
`;
```

### Conditional Loops

```typescript
const showActive = signal(true);
const tasks = signal([
  { id: 1, text: 'Task 1', active: true },
  { id: 2, text: 'Task 2', active: false }
]);

const component = html`
  <div @if="showActive()">
    <div @for="(task, i) of tasks().filter(t => t.active)" track="task.id">
      {{ task().text }}
    </div>
  </div>
`;
```

### Dynamic Operations

```typescript
const todos = signal([
  { id: 1, text: 'Buy milk', done: false }
]);

let nextId = 2;

const addTodo = () => {
  todos.set([
    ...todos(),
    { id: nextId++, text: `Task ${nextId}`, done: false }
  ]);
};

const removeTodo = (id: number) => {
  todos.set(todos().filter(t => t.id !== id));
};

const toggleTodo = (id: number) => {
  todos.set(
    todos().map(t => t.id === id ? { ...t, done: !t.done } : t)
  );
};

const component = html`
  <button @click="addTodo()">Add</button>
  <div @for="(todo, i) of todos()" track="todo.id">
    <input type="checkbox" @change="toggleTodo(todo().id)" />
    {{ todo().text }}
    <button @click="removeTodo(todo().id)">Delete</button>
  </div>
`;
```

### Using Positional Signals

```typescript
const items = signal(['A', 'B', 'C', 'D']);

const component = html`
  <div @for="(item, i) of items()" track="i()" [class.even]="even()" [class.first]="first()">
    Item {{ i() + 1 }} of {{ count() }}: {{ item() }}
    <span @if="last()">(last)</span>
  </div>
`;
```

## Advanced Topics

### Track By Key Selection

The `track` attribute must provide a **stable, unique key** for each item:

**Good:**
```html
<!-- Use unique ID -->
<div @for="(user, i) of users()" track="user.id">

<!-- Use combination for uniqueness -->
<div @for="(item, i) of items()" track="`${item.category}-${item.id}`">

<!-- Use index only if items never reorder -->
<div @for="(item, i) of items()" track="i()">
```

**Bad:**
```html
<!-- ❌ Non-unique key (causes corruption) -->
<div @for="(user, i) of users()" track="user.role">

<!-- ❌ Random key (items recreate every update) -->
<div @for="(item, i) of items()" track="Math.random()">
```

### LIS Algorithm Explained

The **Longest Increasing Subsequence** minimizes DOM moves:

```
Old order: [A, B, C, D, E]
New order: [A, C, E, B, D]

Positions: [0, 3, 4, 1, 2]
LIS:       [0, 3, 4]  → Items A, B, D don't move
Moves:     [C, E]     → Only C and E move

Result: 2 moves instead of 5
```

See [createLoopManager.md](./createLoopManager.md#advanced-lis-algorithm) for implementation details.

### Churn Threshold

When **≥50% of items** are added/removed, the manager switches to **rebuild mode**:

```typescript
const REBUILD_THRESHOLD = 0.5;
const churn = (addedCount + removedCount) / Math.max(1, n);

if (churn > REBUILD_THRESHOLD) {
  // Create single DocumentFragment with all items
  // Insert entire fragment at once
} else {
  // Use LIS for minimal moves
}
```

**Why?** For heavy churn, a single batch insert is faster than computing LIS + individual moves.

### Visual Feedback (Dev Mode)

Configurable flash indicators for debugging:

```typescript
const FLASH_ON_INSERT = true;           // Flash new items
const FLASH_ON_MOVE = false;            // Don't flash moves
const FLASH_ON_UPDATE = "shallow-nested-ignored";  // Smart diffing
```

**Flash policies:**
- `"none"` - No flashing
- `"identity"` - Flash if `prevItem !== newItem`
- `"shallow-nested-ignored"` - Flash only if shallow properties changed (ignores nested objects)

## Common Patterns

### Filtering

```typescript
const filter = signal('');
const items = signal([...]);

// Computed filtered list
const filtered = computed(() =>
  items().filter(item => item.name.includes(filter()))
);

html`<div @for="(item, i) of filtered()" track="item.id">...`;
```

### Sorting

```typescript
const sortBy = signal('name');
const items = signal([...]);

const sorted = computed(() => {
  const copy = [...items()];
  copy.sort((a, b) => a[sortBy()].localeCompare(b[sortBy()]));
  return copy;
});

html`<div @for="(item, i) of sorted()" track="item.id">...`;
```

### Pagination

```typescript
const page = signal(0);
const pageSize = 10;
const items = signal([...]);

const paginated = computed(() => {
  const start = page() * pageSize;
  return items().slice(start, start + pageSize);
});

html`<div @for="(item, i) of paginated()" track="item.id">...`;
```

### Grouping

```typescript
const items = signal([...]);

const grouped = computed(() => {
  const groups = new Map();
  for (const item of items()) {
    const key = item.category;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return Array.from(groups.entries());
});

html`
  <div @for="([cat, items], i) of grouped()" track="cat">
    <h3>{{ cat }}</h3>
    <div @for="(item, j) of items" track="item.id">{{ item.name }}</div>
  </div>
`;
```

## Troubleshooting

### Items Not Updating

**Symptom:** Changes to collection don't reflect in DOM

**Causes:**
1. Not using `.set()` on signal
2. Mutating array in place instead of creating new array
3. Track key not stable/unique

**Solutions:**
```typescript
// ❌ Bad - mutates without signal update
todos().push(newTodo);

// ✅ Good - creates new array and sets signal
todos.set([...todos(), newTodo]);

// ❌ Bad - non-unique track key
track="item.status"

// ✅ Good - unique track key
track="item.id"
```

### Duplicate Items

**Symptom:** Items appear twice in list

**Cause:** Duplicate keys or loop processed twice

**Solutions:**
- Check track expression returns unique values
- Verify no double-binding (loops in conditionals should use node tracking)
- Enable dev-mode duplicate key warnings

### Performance Issues

**Symptom:** Slow updates with large lists

**Causes:**
1. Track key computation expensive
2. Too many nested loops
3. Large items with many interpolations

**Solutions:**
- Simplify track expression (avoid function calls)
- Use virtualization for very large lists (TODO: add virtual scroll support)
- Batch multiple updates using `batch()`

## Testing

See [conditional-loops.test.ts](../../../tests/conditional-loops.test.ts) for comprehensive test suite covering:
- Basic rendering
- Dynamic add/remove/update
- Conditional mounting/unmounting
- Nested loops
- Double-binding prevention

## Related Documentation

- [Loop Signals](./loopSignals.md) - Reactive signals per item
- [Loop Manager](./createLoopManager.md) - Reconciliation engine
- [Bind For Loops](./bindForLoops.md) - Entry point and compilation
- [Loop Helpers](./loopHelpers.md) - DOM range utilities
- [Loop Traversal](./loopTraversal.md) - Nested loop discovery
- [Loop Cleanup](./loopCleanup.md) - Static template cleanup
- [Conditional Chains](../handleConditionalChain.md) - Integration with @if/@else

## See Also

- [Signals Documentation](../../../../signals/README.md) - Reactive system
- [Template Compilation](../compileTemplate.ts) - Main compilation flow
- [Directive Binding](../binds/README.md) - Other directives
