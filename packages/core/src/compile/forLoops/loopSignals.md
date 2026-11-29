# Loop Signals

**Module**: `@pithyjs/core/compile/forLoops/loopSignals`
**Category**: Reactive Loop State Management

## Overview

Provides the reactive signal infrastructure for loop items. Each item in a `@for` loop gets its own set of fine-grained reactive signals that enable O(1) updates without component re-rendering.

## Core Signals

Each loop item maintains these reactive signals:

| Signal | Type | Description | Example Use |
|--------|------|-------------|-------------|
| `itemSig` | `Signal<T>` | The actual data item | `{{ item().name }}` |
| `idxSig` | `Signal<number>` | Current index position | `{{ i() }}` |
| `countSig` | `Signal<number>` | Total items in collection | `{{ count() }}` items |
| `firstSig` | `Signal<boolean>` | Is this the first item? | `[class.border-top]="first()"` |
| `lastSig` | `Signal<boolean>` | Is this the last item? | `[class.border-bottom]="last()"` |
| `evenSig` | `Signal<boolean>` | Is index even? | `[class.bg-gray]="even()"` |
| `oddSig` | `Signal<boolean>` | Is index odd? | `[class.bg-white]="odd()"` |

## API

### `createLoopSignals<T>(item: T, idx: number, total: number): LoopSignals`

Creates all reactive signals for a single loop item.

**Parameters:**
- `item` - The data item (any type)
- `idx` - Current index position
- `total` - Total number of items

**Returns:** `LoopSignals` object with all 7 signals

**Example:**
```typescript
const signals = createLoopSignals(
  { id: 1, name: 'Alice' },
  0,
  10
);

signals.itemSig()   // { id: 1, name: 'Alice' }
signals.idxSig()    // 0
signals.firstSig()  // true
signals.lastSig()   // false
signals.evenSig()   // true
```

### `updateLoopSignals(signals: LoopSignals, idx: number, total: number): void`

Updates positional signals when items are reordered, added, or removed.

**Performance:** Uses `batch()` to group all updates into a single effect flush.

**Parameters:**
- `signals` - The signals object to update
- `idx` - New index position
- `total` - New total count

**What gets updated:**
- ✅ `countSig`, `idxSig`, `firstSig`, `lastSig`, `evenSig`, `oddSig`
- ❌ `itemSig` (NOT updated - use `itemSig.set()` separately)

**Example:**
```typescript
// Item moved from position 0 to position 5
updateLoopSignals(signals, 5, 10);

// All positional signals updated in one batch:
signals.idxSig()    // 5
signals.firstSig()  // false
signals.lastSig()   // false
signals.evenSig()   // false
signals.oddSig()    // true
```

### `createLoopContext(parentCtx, signals, itemVar, indexVar?): Record<string, any>`

Creates the template context for a loop item with all signals injected.

**Parameters:**
- `parentCtx` - Parent component's context
- `signals` - The loop signals
- `itemVar` - Variable name for the item (e.g., `"todo"`)
- `indexVar` - Optional variable name for index (e.g., `"i"`)

**Returns:** Context object with:
- All parent context keys
- Item variable (e.g., `todo: itemSig`)
- Index variable if provided (e.g., `i: idxSig`)
- Helper signals: `count`, `first`, `last`, `even`, `odd`

**Example:**
```typescript
const ctx = createLoopContext(
  parentContext,
  signals,
  'todo',
  'i'
);

// Now available in template:
// {{ todo().title }}
// {{ i() }}
// {{ first() }}
// {{ count() }}
```

## Performance Characteristics

- **Creation**: O(1) - creates 7 signal objects
- **Update**: O(1) - batched signal updates
- **Memory**: ~10 signal instances + closures per item

## Design Rationale

### Why Per-Item Signals?

Each item has its own signals so that:
1. **Item updates are O(1)** - changing `items[5].name` only updates that one text node
2. **Reordering is efficient** - only positional signals update, not item data
3. **No component re-rendering** - only signal-bound DOM nodes update

### Why Batched Updates?

`updateLoopSignals` uses `batch()` because positional updates often affect multiple signals:
- Removing first item: updates `first`, `idx`, `even`, `odd` for many items
- Batching prevents multiple effect re-runs

**Without batching:**
```
Update idxSig → run effect 1
Update firstSig → run effect 2
Update evenSig → run effect 3
...
```

**With batching:**
```
batch(() => {
  Update all signals
})
→ run all effects once
```

## Usage in Templates

```html
<ul>
  <li @for="(todo, i) of todos()" track="todo.id">
    <span>{{ i() + 1 }}. {{ todo().title }}</span>

    <!-- Use helper signals -->
    <span @if="first()">👑 First item!</span>
    <span @if="last()">🎯 Last item!</span>

    <!-- Styling with even/odd -->
    <div [class.bg-gray-100]="even()" [class.bg-white]="!even()">
      ...
    </div>

    <!-- Or using object syntax -->
    <tr [classes]="{ 'bg-gray': even(), 'bg-white': odd() }">
      ...
    </tr>

    <!-- Show total -->
    <small>Item {{ i() + 1 }} of {{ count() }}</small>
  </li>
</ul>
```

## Integration

Used by:
- [`createLoopManager`](./createLoopManager.md) - Creates signals for each item
- [`bindForLoops`](./bindForLoops.md) - Sets up the reactive context

See also:
- [For Loops Overview](./README.md)
- [Loop Manager](./createLoopManager.md)
