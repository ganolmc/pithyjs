# Content Projection System

**Module**: `@pithyjs/core/compile/contentProjection`
**Category**: Component Composition
**Status**: Experimental

## Overview

Content projection (slot-based composition) allows parent components to inject markup into child components through named slots. Projected content retains the parent's reactive scope while rendering inside the child's template structure.

**Key Characteristics:**
- Comment-based anchors (minimal DOM footprint)
- Named and default slots
- Fallback content support
- Parent context preservation
- O(1) projection overhead
- Automatic cleanup on unmount

## API

### Types

#### `SlotMap`
```typescript
type SlotMap = Map<string, () => DocumentFragment>;
```
Maps slot names to renderer functions that create projected content in parent context.

#### `SlotDef`
```typescript
interface SlotDef {
  name: string;                              // Slot name (empty string for default)
  anchor: Comment;                           // DOM insertion point
  fallbackFactory?: () => DocumentFragment;  // Optional fallback renderer
}
```
Describes a slot anchor with its fallback content.

---

### `collectSlotMap(children, parentContext): SlotMap`

Groups child nodes by their `slot` attribute and creates renderer functions.

**Parameters:**
- `children: PithyNode[]` - AST nodes from parent component
- `parentContext: Record<string, any>` - Parent's reactive context

**Returns:** Map of slot name → renderer function

**Process:**
1. Group children by `slot` directive (empty string = default slot)
2. Validate slot usage in DEV mode (warn about duplicates)
3. Create memoized renderer functions with fragment caching
4. Capture parent context in closure for reactivity

**Example:**
```typescript
const children: PithyNode[] = [
  { type: 'element', tagName: 'div', directives: { slot: 'header' } },
  { type: 'text', textContent: 'Body' },  // → default slot
  { type: 'element', tagName: 'button', directives: { slot: 'footer' } }
];

const slotMap = collectSlotMap(children, { count, increment });
// Map {
//   "header" => () => <div>...</div>,
//   ""       => () => "Body",
//   "footer" => () => <button>...</button>
// }
```

**Optimizations:**
- Fragment caching: Clones cached fragment on subsequent renders
- Closure capture: Stable parent context reference
- Lazy rendering: Slots only render when mounted

**DEV Mode:**
- Warns when multiple nodes target the same named slot
- Logs collected slot names for debugging

---

### `extractSlotDefs(fragment): SlotDef[]`

Finds all slot comment anchors in a compiled fragment.

**Parameters:**
- `fragment: DocumentFragment` - Child component's compiled template

**Returns:** Array of slot definitions with anchors and fallback factories

**Process:**
1. Walk DOM tree using `TreeWalker` (comment nodes only)
2. Filter comments starting with `"slot:"`
3. Extract metadata: name, fallback factory
4. Return array of slot definitions

**Example:**
```typescript
// Fragment contains:
// <!--slot:header pid="r1"-->
// <!--slot: pid="r2"-->

const slotDefs = extractSlotDefs(fragment);
// [
//   { name: "header", anchor: Comment, fallbackFactory: undefined },
//   { name: "", anchor: Comment, fallbackFactory: () => <p>Default</p> }
// ]
```

**Anchor Format:**
```html
<!--slot:NAME pid="nodeId"-->
```
- `NAME` - Slot name (empty for default)
- `pid` - PithyNode ID for debugging

**Metadata Stored on Comment:**
- `__slotName` - Slot identifier
- `__fallbackFactory` - Optional fallback renderer
- `__projectionProcessed` - Prevents double-mounting

---

### `mountProjection(slotDefs, slotMap, disposers): void`

Mounts projected content or fallback into slot anchors.

**Parameters:**
- `slotDefs: SlotDef[]` - Slots extracted from child template
- `slotMap: SlotMap` - Projected content from parent
- `disposers: (() => void)[]` - Cleanup function array

**Returns:** `void` (mutates DOM, populates disposers)

**Process:**
1. For each slot definition:
   - Check if already processed (idempotent mounting)
   - Validate parent node exists
   - Choose projected content OR fallback
   - Validate content is non-empty
   - Collect nodes **before** DOM insertion (critical for cleanup)
   - Mark nodes with metadata (`__projectedContent`, `__slotName`)
   - Remove existing content (simple diffing heuristic)
   - Insert new content after anchor comment
   - Register cleanup disposer

2. DEV validation:
   - Warn about projected content with no matching slot
   - Warn about slots with missing parent nodes

**Example:**
```typescript
const slotDefs = [
  { name: "header", anchor: headerComment },
  { name: "", anchor: defaultComment, fallbackFactory }
];

const slotMap = new Map([
  ["header", () => <h2>Title</h2>]
  // No default slot content → will use fallback
]);

mountProjection(slotDefs, slotMap, disposers);
// DOM after:
// <!--slot:header--> <h2>Title</h2>
// <!--slot:-->       <p>Default fallback</p>
```

**Cleanup Tracking:**
```typescript
disposers.push(() => {
  for (const node of nodesToInsert) {
    if (node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }
});
```

**Simple Diffing:**
Compares node count and types before replacing:
```typescript
const shouldReplace =
  existingNodes.length !== nodesToInsert.length ||
  existingNodes.some((node, i) => node.nodeType !== nodesToInsert[i]?.nodeType);
```

**Node Metadata:**
- `__projectedContent` - `true` if projected, `false` if fallback
- `__slotName` - Slot identifier for tracking
- `__projectionProcessed` - Flag on anchor to prevent re-mounting

---

## Compilation Flow

### 1. Parent Component (Projection Source)

```typescript
// Parent.ts
export default function Parent() {
  const count = signal(0);

  return html`
    <Card title="'Counter'">
      <!-- Content to project -->
      <div slot="header">Custom Header</div>
      <p>Count: {{ count() }}</p>
      <button slot="footer" @click="() => count.set(count() + 1)">+1</button>
    </Card>
  `;
}
```

**Compilation:**
1. `parseHtml` creates AST with child nodes
2. `bindComponentTags` detects `<Card>` component
3. `collectSlotMap` groups children by `slot` attribute:
   ```js
   Map {
     "header" => () => <div>Custom Header</div>,
     ""       => () => <p>Count: {{ count() }}</p>,
     "footer" => () => <button @click="...">+1</button>
   }
   ```
4. SlotMap passed to child via enhanced context: `{ ...localCtx, __slotMap: slotMap }`

---

### 2. Child Component (Projection Target)

```typescript
// Card.ts
export default function Card({ title }) {
  return html`
    <div class="card">
      <div class="card-header">
        <h3>{{ title }}</h3>
        <slot name="header">
          <span>Default header</span>
        </slot>
      </div>
      <div class="card-body">
        <slot>
          <p>No content</p>
        </slot>
      </div>
      <div class="card-footer">
        <slot name="footer">
          <button>Close</button>
        </slot>
      </div>
    </div>
  `;
}
```

**Compilation:**
1. `parseHtml` detects `<slot>` elements
2. `parse5ToPithyTree` creates SlotNode AST entries
3. `pithyTreeToDom` generates comment anchors + fallback factories:
   ```html
   <div class="card-header">
     <h3>...</h3>
     <!--slot:header pid="r1"-->
   </div>
   ```
4. `extractSlotDefs` finds all slot anchors
5. `mountProjection` inserts projected content from parent's SlotMap

---

### 3. Runtime Flow

```
Parent Renders
    ↓
bindComponentTags
    ↓
collectSlotMap(children)  ← Groups by slot attribute
    ↓
Enhanced Context = { ...ctx, __slotMap }
    ↓
Child.render({ ...props })
    ↓
html() merges __slotMap into context
    ↓
compileTemplate
    ↓
parseHtml → creates <slot> nodes
    ↓
pithyTreeToDom → comment anchors + fallback factories
    ↓
bindTemplateDirectives
    ↓
extractSlotDefs(fragment)  ← Finds anchors
    ↓
mountProjection(slotDefs, slotMap, disposers)
    ↓
DOM contains projected content
```

---

## AST Representation

### Slot Element (`<slot>`)

```typescript
{
  type: "slot",
  slotName: "header",           // name attribute (empty = default)
  fallbackChildren: [           // Children of <slot> element
    { type: "element", tagName: "span", ... }
  ],
  attrs: { name: "header" },
  directives: {},
  nodeId: "r5"
}
```

### Projected Content (slot attribute)

```typescript
{
  type: "element",
  tagName: "div",
  directives: {
    slot: "header"              // slot="header" attribute
  },
  children: [...],
  nodeId: "r8"
}
```

---

## DOM Structure

### Before Projection

```html
<div class="card">
  <div class="card-header">
    <h3>Counter</h3>
    <!--slot:header pid="r1"-->
    <!-- Fallback content rendered here -->
    <span>Default header</span>
  </div>
</div>
```

### After Projection

```html
<div class="card">
  <div class="card-header">
    <h3>Counter</h3>
    <!--slot:header pid="r1"-->
    <!-- Projected content replaces fallback -->
    <div>Custom Header</div>
  </div>
</div>
```

---

## Reactivity Preservation

Projected content maintains parent context:

```typescript
// Parent
const count = signal(0);

html`
  <Card>
    <p>{{ count() }}</p>  <!-- Reads parent's count signal -->
  </Card>
`;

// When count.set(5) in parent:
// → effect in projected <p> fires
// → only that text node updates
// → Card component never re-renders
```

**How:**
- `collectSlotMap` captures `parentContext` in renderer closure
- `pithyTreeToDom` renders with parent context
- Signal subscriptions belong to parent's effect scope
- Updates flow through fine-grained reactivity

---

## Performance Considerations

### Fragment Caching

Renderer functions cache fragments to avoid redundant `pithyTreeToDom` calls:

```typescript
const fragmentCache = new Map<string, DocumentFragment>();

slotMap.set(slotName, () => {
  const cached = fragmentCache.get(slotName);
  if (cached && cached.childNodes.length > 0) {
    return cached.cloneNode(true) as DocumentFragment;
  }

  const fragment = pithyTreeToDom(nodes, context);
  fragmentCache.set(slotName, fragment.cloneNode(true) as DocumentFragment);
  return fragment;
});
```

**Trade-off:** Memory (cached fragment) vs CPU (re-rendering)

### Simple Diffing

Before replacing content, basic heuristic checks:
```typescript
const shouldReplace =
  existingNodes.length !== nodesToInsert.length ||
  existingNodes.some((node, i) => node.nodeType !== nodesToInsert[i]?.nodeType);
```

**Prevents:** Unnecessary DOM thrashing when content unchanged

### Cleanup Tracking

Critical fix: Collect nodes **before** insertion:
```typescript
// ❌ WRONG - fragment is empty after insertion
const nodesToInsert = Array.from(fragment.childNodes);
parent.insertBefore(fragment, anchor.nextSibling);

// ✅ CORRECT - collect before insertion
const nodesToInsert = Array.from(fragment.childNodes);
parent.insertBefore(fragment, anchor.nextSibling);
disposers.push(() => {
  nodesToInsert.forEach(node => node.parentNode?.removeChild(node));
});
```

---

## Error Handling

### DEV Mode Warnings

1. **Unmatched Projected Content**
   ```
   [ContentProjection] Projected content for slot "sidebar" has no matching <slot> element in child component
   ```

2. **Missing Parent Node**
   ```
   [ContentProjection] Slot anchor "header" has no parent node - skipping
   ```

3. **Duplicate Slot Content**
   ```
   [PithyJS] <Card> has several nodes for slot "header"; all of them render there. This is allowed but may be a mistake.
   ```

### Feature Flag

Controlled by `featureFlags.contentProjection`:
```typescript
if (!isFeatureEnabled("contentProjection")) {
  return new Map(); // or early return
}
```

### Debug Logging

Enabled via global flag:
```typescript
(globalThis as any).PITHY_DEBUG_PROJECTION = true;

// Logs:
// [PithyJS:Projection] Rendering slot "header" with 2 nodes
// [PithyJS:Projection] Mounting projected content for slot "header"
// [PithyJS:Projection] Successfully mounted 3 nodes for slot "header"
```

---

## Edge Cases

### Empty Slots

No content, no fallback:
```html
<slot name="optional"></slot>
```
→ Only comment anchor remains in DOM

### Multiple Nodes per Slot

Allowed (not an error):
```html
<Card>
  <div slot="header">Title</div>
  <div slot="header">Subtitle</div>  <!-- Both projected -->
</Card>
```

### Nested Projection

Slots within projected content:
```html
<Layout>
  <Card slot="main">
    <Panel slot="sidebar">
      <slot name="tools"></slot>  <!-- 3 levels deep -->
    </Panel>
  </Card>
</Layout>
```
→ SlotMaps passed down recursively through component hierarchy

### Conditional Slots

Slots can be conditionally rendered:
```typescript
html`
  <div @if="showFooter">
    <slot name="footer"></slot>
  </div>
`
```

---

## Testing

See [packages/core/tests/contentProjection.test.ts](../../../tests/contentProjection.test.ts)

**Coverage:**
- collectSlotMap: grouping, validation, caching
- extractSlotDefs: anchor detection, metadata extraction
- mountProjection: projection, fallback, cleanup, diffing
- Integration: full parent → child projection flow

---

## Related Documentation

- [User Guide](../../../../docs/content-projection/README.md) - Usage examples and best practices
- [Implementation Notes](../../../../docs/content-projection/implementation-notes.md) - Performance analysis and review
- [Progress Tracker](../../../../docs/content-projection/progress-tracker.md) - Development history
- [Feature Flags](../config/featureFlags.ts) - Runtime feature toggles

---

## Future Enhancements

- **Slot Props**: Pass data from child to projected content
- **Scoped Slots**: Template syntax for slot content
- **Multi-mount**: Allow same content in multiple slots
- **SSR Hydration**: Server-side rendering strategy
- **Performance**: Smarter diffing, better caching invalidation
