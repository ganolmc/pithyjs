# Template Compilation System

**Module**: `@pithyjs/core/compile`
**Category**: Core Runtime

## Overview

The compilation system transforms PithyJS templates into reactive DOM with fine-grained signal bindings. It handles:

- **HTML parsing** and sanitization
- **Signal interpolations** (`{{ value }}`)
- **Event bindings** (`@click`, `@input`, etc.)
- **Structural directives** (`@if`, `@for`, `@switch`)
- **Class/style directives** (`[class.active]`, `[style.color]`)
- **Two-way data binding** (`@bind` for form elements)
- **Element references** (`@ref` for direct DOM access)
- **Component instantiation** and nesting
- **Content projection** (`<slot>`, slot-based composition)
- **Scoped style** injection

**Key Principle:** Components never re-render. Only signal-bound DOM nodes update when their dependencies change.

## Architecture

```
Template String
    ↓
parseHtml (HTML → AST)
    ↓
compileTemplate (bind directives)
    ↓
    ├─ bindConditionals (@if/@else-if/@else)
    ├─ bindSwitchCases (@switch/@case)
    ├─ bindForLoops (@for) ────────────→ See forLoops/
    └─ bindTemplateDirectives
        ├─ bindTextInterpolations ({{ }})
        ├─ bindEventListeners (@click, etc.)
        ├─ bindClassDirectives ([class.])
        ├─ bindDefaultTwoWay (@bind)
        ├─ bindRefDirectives (@ref)
        ├─ bindComponentInstances (<ComponentName>)
        └─ mountProjection (<slot>) ───→ See contentProjection.md
    ↓
Live DOM with Reactive Bindings
```

## Main Components

| Module | Purpose | Documentation |
|--------|---------|---------------|
| **compileTemplate.ts** | Main entry point, orchestrates all binding | - |
| **parseHtml.ts** | HTML parser with sanitization | - |
| **compileExpression.ts** | Compiles template expressions to functions | - |
| **pithyTreeToDom.ts** | Converts AST to DOM | - |
| **forLoops/** | For loop reconciliation engine | [forLoops/README.md](./forLoops/README.md) |
| **contentProjection.ts** | Slot-based component composition | [contentProjection.md](./contentProjection.md) |
| **binds/** | Directive binding implementations | - |

## Structural Directives

Directives that change DOM structure are processed **before** non-structural directives:

### 1. Conditionals (`@if`, `@else-if`, `@else`)

```typescript
html`
  <div @if="user()">Hello {{ user().name }}</div>
  <div @else>Please log in</div>
`
```

- Handled by [handleConditionalChain.ts](./handleConditionalChain.ts)
- Rebuilds the matched branch from AST when the condition changes, through [renderBranch.ts](./renderBranch.ts)
- The branch is the set of nodes its fragment holds after binding, so a component tag is inserted and removed as what it renders
- Tracks processed nodes to prevent double-binding

### 2. Switch/Case (`@switch`, `@case`, `@default`)

```typescript
html`
  <div @switch="status()">
    <div @case="'loading'">Loading...</div>
    <div @case="'success'">Done!</div>
    <div @default>Unknown</div>
  </div>
`
```

- Handled by [bindSwitchCases.ts](./bindSwitchCases.ts)
- Like conditionals, rebuilds the matched case from AST through [renderBranch.ts](./renderBranch.ts) when the match changes
- Only `@case`/`@default` children render; any other child is dropped with a warning

### 3. For Loops (`@for`)

**Basic usage:**

```typescript
html`
  <div @for="(item, i) of items()" track="item.id">
    {{ item().name }}
  </div>
`
```

**With helper variables:**

```typescript
const users = signal([
  { id: 1, name: 'Alice' },
  { id: 2, name: 'Bob' },
  { id: 3, name: 'Charlie' }
]);

html`
  <div @for="(user, i) of users()" track="user.id" [class.even]="even()" [class.first]="first()">
    {{ i() + 1 }} of {{ count() }}: {{ user().name }}
    <span @if="first()"> 👑 First!</span>
    <span @if="last()"> 🏁 Last!</span>
    <span @if="even()"> (even row)</span>
  </div>
`
```

**Available helper signals per item:**

- `item()` - The item data
- `index()` / `i()` - Current position (0-based)
- `count()` - Total items in collection
- `first()` - Boolean: is this the first item?
- `last()` - Boolean: is this the last item?
- `even()` - Boolean: is index even?
- `odd()` - Boolean: is index odd?

**Features:**

- **Complete documentation**: [forLoops/README.md](./forLoops/README.md)
- Uses keyed tracking with LIS algorithm for minimal DOM moves
- O(1) signal updates when items change
- Supports deep nesting (loops in loops, loops in conditionals)

### 4. Content Projection (`<slot>`)

**Basic usage:**

```typescript
// Child component
export default function Card({ title }) {
  return html`
    <div class="card">
      <h3>{{ title }}</h3>
      <slot>
        <p>No content provided</p>
      </slot>
    </div>
  `;
}

// Parent component
html`
  <Card title="'My Card'">
    <p>Projected content!</p>
  </Card>
`
```

**Named slots:**

```typescript
// Child component
export default function Dialog() {
  return html`
    <div class="dialog">
      <div class="dialog-header">
        <slot name="header">
          <h2>Default Title</h2>
        </slot>
      </div>
      <div class="dialog-body">
        <slot><!-- Default slot --></slot>
      </div>
      <div class="dialog-footer">
        <slot name="footer">
          <button>Close</button>
        </slot>
      </div>
    </div>
  `;
}

// Parent component
html`
  <Dialog>
    <h2 slot="header">Custom Title</h2>
    <p>Dialog content</p>
    <button slot="footer">Save</button>
  </Dialog>
`
```

**Features:**

- **Complete documentation**: [contentProjection.md](./contentProjection.md)
- Named and default slots
- Fallback content support
- Parent context preservation (projected content remains reactive to parent signals)
- Comment-based anchors (minimal DOM footprint)
- Automatic cleanup on unmount

## Non-Structural Directives

Processed after structural directives to avoid double-binding:

### Text Interpolations

```typescript
html`<div>{{ count() }} items</div>`
```

- Handled by [binds/bindTextInterpolations.ts](./binds/bindTextInterpolations.ts)
- Creates text nodes with signal subscriptions
- Updates only changed text nodes (no re-render)

### Attribute Interpolation

`{{ }}` in an attribute writes text. `[attr]` writes a typed value.

```html
<a title="item {{ n() + 1 }}" class="row b-{{ k() }}" data-id="{{ id() }}">x</a>
<p style="margin: {{ m() }}; margin-top: 9px">t</p>
```

The expression stays reactive on both paths. Only the result differs from a binding:

| Value | `title="{{ v() }}"` | `[title]="v()"` |
|-------|---------------------|-----------------|
| `'a'` or `3` | `title="a"`, `title="3"` | the same |
| `false` | `title="false"` | attribute removed |
| `true` | `title="true"` | `title=""` |
| `null`, `undefined` | `title=""` | attribute removed |

- **Boolean attributes:** use `[hidden]="open()"`. `hidden="{{ open() }}"` writes `"false"`, and any text turns `hidden` on. The compiler warns.
- **`aria-*`, `contenteditable`, `draggable`, `spellcheck`:** `[attr]` writes `true` and `false` as text, because for these attributes `"false"` and absent mean different things. Bind `null` to remove one.
- **`value` on `<input>`, `<select>` and `<textarea>`:** `value="{{ }}"`, and `[value]` with a value that is not a boolean, also set the `value` property, so the control shows the bound value, even after the user has typed. On a `<textarea>` it also writes the content, which replaces any `{{ }}` child. On a `<select>` it marks the first matching `<option>` as `selected`, and selects it again when a bound `[value]` on an option changes. A `<select multiple>` takes an array and selects every option in it. A string selects one option. A value that matches no option, or `null`, leaves no option selected. A server page without JavaScript then shows the first option. A server render then matches the client, including a leading newline in a `<textarea>`. A file input keeps its own value. On a checkbox or radio, `null` leaves `value=""`, because the property writes the attribute back.
  - Each write replaces what the user typed. An `@input` handler that parses the text, such as `n.set(Number(e.target.value))`, writes `"0"` back into a field the user cleared. For a field the user edits, use `@bind` or keep the signal a string.
  - A `<select>` selects its option when the binding runs. Options rendered later, by a write to the `@for` list or an `@if`, are not selected until the bound value changes.
- **A failing `[attr]`:** an expression that throws, that does not compile, or whose value cannot become text removes the attribute on both paths and warns in development. A control's `value` property stays as it was.
- **Failure:** an expression that throws blanks only its own part, with no warning. A scope that defines its own `String` also blanks it. `}}` always ends an interpolation, even inside a string or an object, and the compiler warns: use `[attr]` for that expression.
- **`class`:** static tokens stay. A token that is one lone `{{ }}` adds nothing for `false`, `null`, `undefined` and the string `'false'`. Use `[classes]` for objects and arrays.
- **`style`:** the value is one string, so the browser applies order, `!important` and fallbacks. It composes with a `[style]` forwarded from a component tag, and a `[style.prop]` on the element always wins over both, even over `!important` in a string. Strings are joined, so an unclosed quote, `url(` or comment in a static `style` can swallow what follows. With a string on the element, each `[style]` or `[style.prop]` update rewrites the attribute, so a value set directly through `el.style` is lost. The value is CSS text, so a `;` in it adds declarations: use `[style.prop]` for untrusted data. `false` writes `style="false"`, which sets nothing. A strict CSP that blocks inline styles also blocks it; `[style.prop]` is not affected.
- **Shorthands:** Chrome cannot split a shorthand that holds `var()`, so a `[style.margin-top]` over `margin: var(--m)` blanks the other sides. Use longhands there.
- **`style` beside a binding:** beside `[style]` or `[style.prop]` on the same tag, or on a component tag, the value stays literal and the compiler warns. Use `[style.prop]`.
- **Component tags:** only `class` and `data-*` interpolate. Any other attribute is a prop, read as JavaScript: write `title="v()"`.
- **Left literal:** `track`, `slot`, `data-slot`, `data-pid`, directive attributes, `<slot>` attributes, names starting with `on`, and an attribute beside its own `[name]`. A `{{ }}` in `slot` warns: the content then matches no slot.
- **Literal braces:** write `[title]="'{{ x }}'"`.
- **Data in a template:** never build the template string from data, through `${}` or `html(string)`. `{{ }}` in it runs as an expression, and HTML entities do not escape it. Pass data as a value in the context.

### Event Listeners

```typescript
html`<button @click="handleClick()">Click</button>`
```

- Handled by [binds/bindEventListeners.ts](./binds/bindEventListeners.ts)
- Supports all DOM events (`@click`, `@input`, `@keydown`, etc.)
- Automatic cleanup on unmount

### Class Directives

```typescript
html`<div [class.active]="isActive()" [class.disabled]="isDisabled()">...</div>`
```

- Handled by [binds/bindClassDirectives.ts](./binds/bindClassDirectives.ts)
- Reactive class toggling based on signal values
- Multiple classes per element supported

### Style Directives

```typescript
html`<div [style.color]="color()" [style.font-size]="size() + 'px'">...</div>`
```

- Reactive inline style updates
- Supports all CSS properties

### Component Instances

```typescript
html`<UserCard user="currentUser()" />`
```

- Handled by [binds/bindComponentInstances.ts](./binds/bindComponentInstances.ts)
- Nested component mounting
- Props passed as signals

### Two-Way Data Binding (`@bind`)

The `@bind` directive creates bidirectional synchronization between form elements and writable signals.

**Basic usage:**

```typescript
import { signal } from '@pithyjs/signals';

const username = signal('');
const age = signal(25);
const agreed = signal(false);

html`
  <input type="text" @bind="username" placeholder="Username" />
  <input type="number" @bind="age" />
  <input type="checkbox" @bind="agreed" />

  <p>Username: {{ username() }}</p>
  <p>Age: {{ age() }}</p>
  <p>Agreed: {{ agreed() }}</p>
`
```

**Supported elements:**

- `<input>` elements: binds to `value` property (or `checked` for checkboxes/radio buttons)
- `<textarea>` elements: binds to `value` property
- `<select>` elements: binds to `value` property

**How it works:**

1. Signal → DOM: When the signal changes, the DOM element is updated automatically
2. DOM → Signal: When the user interacts with the element, the signal is updated automatically
3. Type inference: The binding automatically detects the appropriate property and event based on element type

**Example: Login Form**

```typescript
import { signal } from '@pithyjs/signals';
import { html } from '@pithyjs/core';

function LoginForm() {
  const email = signal('');
  const password = signal('');
  const rememberMe = signal(false);

  const handleSubmit = () => {
    console.log('Login:', {
      email: email(),
      password: password(),
      rememberMe: rememberMe()
    });
  };

  return html`
    <form @submit.prevent="handleSubmit()">
      <div>
        <label>
          Email:
          <input type="email" @bind="email" required />
        </label>
      </div>

      <div>
        <label>
          Password:
          <input type="password" @bind="password" required />
        </label>
      </div>

      <div>
        <label>
          <input type="checkbox" @bind="rememberMe" />
          Remember me
        </label>
      </div>

      <button type="submit">Login</button>

      <p>Email: {{ email() }}</p>
      <p>Remember: {{ rememberMe() ? 'Yes' : 'No' }}</p>
    </form>
  `;
}
```

**Example: Select Dropdown**

```typescript
import { signal } from '@pithyjs/signals';

const country = signal('usa');

html`
  <select @bind="country">
    <option value="usa">United States</option>
    <option value="uk">United Kingdom</option>
    <option value="canada">Canada</option>
  </select>

  <p>Selected country: {{ country() }}</p>
`
```

**Example: Textarea**

```typescript
import { signal } from '@pithyjs/signals';

const message = signal('');

html`
  <textarea @bind="message" rows="5" cols="40"></textarea>
  <p>Character count: {{ message().length }}</p>
`
```

**Example: Radio Buttons**

```typescript
import { signal } from '@pithyjs/signals';

const size = signal('medium');

html`
  <label>
    <input type="radio" name="size" value="small" @bind="size" />
    Small
  </label>
  <label>
    <input type="radio" name="size" value="medium" @bind="size" />
    Medium
  </label>
  <label>
    <input type="radio" name="size" value="large" @bind="size" />
    Large
  </label>

  <p>Selected size: {{ size() }}</p>
`
```

**Important notes:**

- Handled by [binds/bindDefaultTwoWay.ts](./binds/bindDefaultTwoWay.ts)
- The signal must be writable (have a `.set()` method)
- Automatic cleanup on unmount
- Number inputs automatically parse values to numbers
- Checkboxes bind to the `checked` property, not `value`

### Element References (`@ref`)

The `@ref` directive provides direct access to DOM elements, similar to React's `useRef`.

**Basic usage:**

```typescript
import { ref } from '@pithyjs/core';

const inputRef = ref<HTMLInputElement>();

// Use the ref in template
html`
  <input type="text" @ref="inputRef" />
  <button @click="() => inputRef.current?.focus()">
    Focus Input
  </button>
`
```

**With reactive signals (refSignal):**

For reactive access to element references, use `refSignal`:

```typescript
import { refSignal, effect } from '@pithyjs/core';

const divRef = refSignal<HTMLDivElement>();

// React to element changes
effect(() => {
  const el = divRef();
  if (el) {
    console.log('Element mounted:', el);
  }
});

html`<div @ref="divRef">Content</div>`
```

**Example: Focus Management**

```typescript
import { ref } from '@pithyjs/core';

function SearchComponent() {
  const searchInput = ref<HTMLInputElement>();
  const resultsContainer = ref<HTMLDivElement>();

  const focusSearch = () => {
    searchInput.current?.focus();
  };

  const scrollToResults = () => {
    resultsContainer.current?.scrollIntoView({ behavior: 'smooth' });
  };

  return html`
    <div>
      <input
        type="search"
        @ref="searchInput"
        placeholder="Search..."
      />
      <button @click="focusSearch">Focus Search</button>

      <div @ref="resultsContainer" class="results">
        <!-- Search results here -->
      </div>

      <button @click="scrollToResults">Scroll to Results</button>
    </div>
  `;
}
```

**Example: Canvas Drawing**

```typescript
import { ref, signal } from '@pithyjs/core';

function CanvasDrawing() {
  const canvasRef = ref<HTMLCanvasElement>();
  const isDrawing = signal(false);

  const startDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      isDrawing.set(true);
      ctx.beginPath();
    }
  };

  const stopDrawing = () => {
    isDrawing.set(false);
  };

  const draw = (e: MouseEvent) => {
    if (!isDrawing()) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      const rect = canvas.getBoundingClientRect();
      ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
      ctx.stroke();
    }
  };

  return html`
    <canvas
      @ref="canvasRef"
      @mousedown="startDrawing"
      @mouseup="stopDrawing"
      @mousemove="draw"
      width="500"
      height="500"
      style="border: 1px solid black"
    ></canvas>
  `;
}
```

**Example: Measuring Element Dimensions**

```typescript
import { refSignal, signal, effect } from '@pithyjs/core';

function ResponsiveComponent() {
  const containerRef = refSignal<HTMLDivElement>();
  const width = signal(0);
  const height = signal(0);

  effect(() => {
    const el = containerRef();
    if (!el) return;

    // Measure element
    const updateSize = () => {
      width.set(el.offsetWidth);
      height.set(el.offsetHeight);
    };

    updateSize();

    // Update on resize
    const resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(el);

    // Cleanup
    return () => resizeObserver.disconnect();
  });

  return html`
    <div @ref="containerRef" style="width: 100%; padding: 20px">
      <p>Width: {{ width() }}px</p>
      <p>Height: {{ height() }}px</p>
    </div>
  `;
}
```

**Example: Third-Party Library Integration**

```typescript
import { ref } from '@pithyjs/core';
// Hypothetical chart library
import { createChart } from 'some-chart-library';

function ChartComponent({ data }) {
  const chartContainer = ref<HTMLDivElement>();
  let chartInstance: any = null;

  const initializeChart = () => {
    if (chartContainer.current && !chartInstance) {
      chartInstance = createChart(chartContainer.current, {
        data: data(),
        // ... chart options
      });
    }
  };

  const cleanupChart = () => {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
  };

  return html`
    <div
      @ref="chartContainer"
      @mount="initializeChart"
      @unmount="cleanupChart"
    ></div>
  `;
}
```

**Difference between `ref` and `refSignal`:**

| Feature | `ref()` | `refSignal()` |
|---------|---------|---------------|
| Reactivity | Non-reactive | Reactive (can be used in `effect()`) |
| Access pattern | `ref.current` | `refSignal()` or `refSignal.current` |
| Use in effects | Manual setup needed | Automatic dependency tracking |
| Performance | Lighter weight | Slightly more overhead |
| Best for | Simple DOM access | Reactive integrations |

**Important notes:**

- Handled by [binds/bindRefDirectives.ts](./binds/bindRefDirectives.ts)
- References are automatically cleared on unmount
- Use `ref()` for simple DOM access
- Use `refSignal()` when you need reactive updates
- TypeScript generic allows type-safe element access

## Binding Order

The order of directive binding is critical to prevent double-binding:

```typescript
// 1. Structural directives (create contexts)
const processed = bindSwitchCases(nodes, fragment, context, new Set(), disposers);
bindConditionals(nodes, fragment, context, processed, disposers);
bindForLoops(nodes, fragment, context, disposers, processed);

// 2. Non-structural directives (use contexts)
bindTemplateDirectives(fragment, context, disposers);
```

**Why this order?**
- Structural directives create new contexts (e.g., loop item variables)
- Non-structural directives need those contexts to evaluate expressions
- Processing out of order causes `ReferenceError: item is not defined`

## Context and Scoping

Templates execute in a **reactive context** object:

```typescript
const context = {
  count: signal(0),
  increment: () => count.set(count() + 1),
  user: signal({ name: 'Alice' })
};

html`<button @click="increment()">{{ count() }}</button>`
```

**Scoping rules:**
- Top-level context from component
- Loop items create child contexts with `item` and `index` variables
- Nested loops create nested contexts
- `__pithyCtx` property on elements for event resolution

## Expression Compilation

Template expressions are compiled to functions:

```typescript
// Template expression
"count() + 1"

// Compiled to
function() {
  with (context) {
    return count() + 1;
  }
}
```

- Handled by [compileExpression.ts](./compileExpression.ts)
- Uses `Function` constructor with `with` statement for context access
- Cached per unique expression string

## Cleanup and Disposal

All reactive bindings register cleanup functions:

```typescript
const disposers: (() => void)[] = [];

// Each binding adds its cleanup
effect(() => {
  element.textContent = value();
});
disposers.push(cleanup);

// On unmount
for (const dispose of disposers) dispose();
```

**What gets cleaned up:**
- Signal effect subscriptions
- Event listeners
- Loop item contexts
- Component instances

## Integration with Conditionals

When for loops appear inside conditionals:

```html
<div @if="show()">
  <div @for="(item, i) of items()" track="item.id">{{ item().name }}</div>
</div>
```

**Processing flow:**
1. `handleConditionalChain` detects the @if
2. `renderBranch` rebuilds DOM from AST using `pithyTreeToDom` (not cloning)
3. Calls `bindForLoops` on children **before** `bindTemplateDirectives`
4. Loop creates item contexts with `item` and `i` variables
5. Text interpolations can now reference `item().name`

**Double-binding prevention:**
- Conditional chains track all processed node IDs
- `bindForLoops` receives processed IDs and skips those nodes
- Prevents loops from being bound twice (once in conditional, once in top-level)

See [forLoops/README.md](./forLoops/README.md#integration-with-conditionals) for details.

## Performance Characteristics

| Operation | Complexity | Notes |
|-----------|------------|-------|
| Initial compile | O(n) | n = template nodes |
| Signal update | O(1) | Only bound nodes update |
| Event binding | O(1) | Direct listener attachment |
| Loop add/remove | O(1) | Keyed tracking |
| Loop reorder | O(n log n) | LIS algorithm |
| Conditional toggle | O(m) | m = branch nodes |

## Development Features

### Debug Logging

Many modules include console logging for development:

```typescript
if (import.meta.env?.DEV) {
  console.log('🔧 Binding text interpolations:', count);
}
```

### Visual Feedback

Some directives support visual flashing for debugging:

```typescript
flashUpdate(element); // Briefly highlights the element
```

### Error Boundaries

Conditionals can catch rendering errors:

```typescript
html`
  <div @error="errorSignal">
    <!-- Content that might throw -->
    <div @fallback>
      Error: {{ errorSignal() }}
    </div>
  </div>
`
```

#### When no boundary claims the crash

A component that throws during render, where no `@error-boundary` takes
ownership of the error, is handled differently depending on where the render is
happening. "No boundary claims it" is broader than "no boundary is in scope":
`setBoundaryError()` also **rejects** an error when the nearest boundary is
already showing one and no ancestor boundary is free to take it (React's
first-error-wins). The everyday case is a component rendering inside an *active*
`@fallback` — the part of the page a user actually sees. Both paths are treated
identically below.

- **Browser / dev** — the binder logs `❌ Component <tag> crashed during render:`
  and skips that element. The rest of the page still renders; the unrendered
  custom tag is left in the document.
- **SSR / static generation** (`isSSRMode()`) — the binder degrades exactly as
  above, but also **records** the crash against the placeholder element. There is
  no user to see a degraded page and no console to read, so swallowing it
  outright would ship HTML with the component missing while `pithy-ssg` still
  reported the route as rendered and exited 0 (BUG-018).

The binder does **not** throw at the crash site. Throwing mid-render aborts the
whole tree, and the decision belongs at the end of the render anyway, so
`renderToString()` calls `collectUnhandledSSRRenderCrashes()` once the render is
complete. Anything still recorded is a genuine failure, and throwing there
propagates into the per-route catch in `vite-ssg.ts`, which counts the route as
failed and makes the CLI exit non-zero. The collector is reset either side of
every render, so one route can never fail the next.

#### What changed for the browser

Most of this is SSR-only — recording, and failing the route — but two parts are
**not**, and the distinction is worth stating rather than leaving to be
discovered:

- A component returning something unusable (`{ el: null }`, a bare options
  object) now leaves its raw tag in the document instead of letting the DOM
  stringify the value. Previously the page showed the literal text `null`.
- Malformed output is offered to an enclosing `@error-boundary`, exactly as a
  thrown error already was, so a boundary can now activate for it and render its
  fallback.

Both are deliberate: a malformed return is the same content loss as a crash from
the page's point of view, and treating it differently is what produced the
inconsistency these paths had. Neither can turn a working render into a failing
one — they only change what an already-broken component does.

A record is retracted in exactly **three** situations, each one proof that the
recorded crash is no longer the outcome for that element:

1. A boundary **accepting** the error (`setBoundaryError()` returning `true`).
2. The component returning a usable node that then successfully **reaches the
   document** — after `replaceWith` has not thrown.
3. The element having **left the tree** being bound (`scope.contains(el)` in
   `bindComponentTags`, `fragment.contains(el)` in `applyBindings`). It can no
   longer contribute to the output, so a record for it is stale. Do not remove
   these `contains()` cleanups: accepting an error synchronously hides a
   boundary's content, so a *second* crashing component in the same branch is
   detached before it can be retried, and its record would otherwise fail a
   route whose fallback rendered correctly.

Never at the top of an attempt, where any early exit added later would silently
drop a real record, and never by finding an `@error-boundary` above the element
at collect time — a boundary *existing* is not the same as that boundary having
*handled* the crash. See `ssrCrashes.ts`, which documents how conflating the two
reintroduced BUG-018.

An `@if`/`@case` branch, `@for` item, slot or component template is built
**detached**, so a crash in it cannot `closest()` the boundary it will sit
under. Each of them sets the boundary element it renders under while it runs
(`withBranchBoundary`, `withSlotBoundary`, `runWithBoundary`), and a crash that
reaches no boundary through the DOM is **attributed** to the innermost one
(`deferCrash`) instead of recorded. Inside slot content, a component crash goes
to the receiver's boundary at once, but a crash in a branch is attributed, so
the boundary hides the slot only after its sibling components are bound.

Attributed crashes are **resolved** when the render transaction ends: the
outermost template bind, or one structural update that builds a branch and
inserts it (`withinRender`). By then the element is in place, so each goes to
the nearest registered boundary at its final position, through
`setBoundaryError()`, exactly as a crash placed there would: content crashes
first, then fallback crashes, which always go further out: a boundary does
not take a render crash from its own fallback, including slot content rendered
into it, and a `@defer` load failure there. A timer callback still does (BUG-188).
A boundary that a fallback crash passes first settles its own content crashes,
and those of the boundaries nested in its content, so the crash finds it as
the browser and a static render both would. Within one resolution a boundary takes at most one error;
the rest that reach it are part of it. A static render does not record a crash
at a position an active boundary hides: the page ships that boundary's fallback. A crash hidden by a boundary's error
is part of it too, checked again before each delivery, unless its nearest
boundary does not show an error yet: that one takes it. Slot content a portal
moves out of its boundary goes to that boundary: each slot render marks the
nodes it outputs with the boundary they were rendered for, and with whether
they were rendered into its fallback, so a crash in moved fallback content
still passes that boundary. A branch built in a fallback records the same for
the slots it renders. A branch shown later inside moved content, and some
nested portals, are not covered (BUG-195). A component's render carries
whether its placeholder sits in a fallback, so a branch its detached template
builds keeps that. A component tag can be the `@fallback`: the root it renders
replaces the placeholder as the fallback. Only its first element is: a
component that renders more than one root, no element, or a root an `@if` or
`@for` replaces leaves the rest visible, and DEV warns. Wrap such a component
in an element. The `@fallback`, plain or a component tag, must be a direct
child of the `@error` element: one nested in another element is found, but
showing the error hides that element with the content. A fallback's own inline
`display`, with its `!important`, comes back when it shows, and a `[style]`
binding on it keeps applying. The DEV warning for a `[style.display]` binding
that keeps a fallback visible checks once, a microtask after the boundary
registers, and only if the fallback is in the document then: a template mounted
later, or a binding that changes after that check, is not warned about. A
boundary written in slot content takes the crashes of slots rendered in its
content, before the boundary the outer slot was rendered for; so does a
component-owned boundary or `<ErrorBoundary>` inside it, when a crash passes
that inner boundary. A root a component
mounts during its setup carries no mark, so its crash is recorded. One that is neither in
place nor hidden waits to the end of the task, then is recorded.

A static render binds text once, so there the component pass of the template
that owns a boundary resolves its crashes, after its components ran and before
its text is bound, and a component inside a fallback first resolves that
boundary's crashes. The JIT component pass skips an element whose crash was
attributed, so each component is attempted once, as in a build.

Both binders record the same way: `bindComponentTags` (JIT) and `applyComponent`
(AOT). Recording is the **unclaimed-error** path: a crash under a boundary that
*accepts* it is that boundary's business and is not recorded, while one it
rejects is recorded exactly like a crash with no boundary at all. `setBoundaryError()`
returns whether ownership was taken, and the binders branch on that rather than on
the mere presence of a boundary.

A sibling detached by an already-activated boundary is skipped rather than
recorded — the fallback is what ships, so the route is fine. See the
`fragment.contains(el)` guard in `applyBindings`, which mirrors
`bindComponentTags`' own `scope.contains(el)`.

## Dynamic HTML Parsing (Phase 6)

The HTML parser (parse5) is **not** statically imported. It is loaded on demand via `loadJITCompiler()` and cached in a module-level variable in [`parseHtml.ts`](./parseHtml.ts). This ensures parse5 (45.6 KB gzip) is tree-shaken from production bundles when all templates are AOT-compiled.

### How it works

```
loadJITCompiler()  →  import("parse5")  →  cache parseFragment fn
                                              ↓
html`<div>...`     →  parseHtml()        →  uses cached parseFragment
```

- `loadJITCompiler()` must be called **before** any `html()` template is used
- If `html()` is called without loading, it throws: `"Runtime template compiler not loaded"`
- The Babel plugin emits a `[pithy:aot:jit-fallback]` build warning for templates that fall back to runtime parsing

### Internal helpers (not publicly exported)

| Function | Purpose |
|----------|---------|
| `isJITLoaded()` | Check if parse5 has been loaded |
| `resetJITState()` | Reset cached state (testing only) |
| `setParseFragment(fn)` | Inject parse5 synchronously (test setup, SSR) |
| `getParseFragmentFn()` | Get the cached function or null |

**Full API docs:** [`../runtime/README.md`](../runtime/README.md#dynamic-jit-compiler-loading)

## Related Documentation

- **[For Loops](./forLoops/README.md)** - Complete @for directive documentation
- **[Signals](../../../signals/README.md)** - Reactive system
- **[Router](../../../router/README.md)** - Navigation system
- **[Compiler](../../../compiler/README.md)** - .pithy file parsing

## See Also

- [compileTemplate.ts](./compileTemplate.ts) - Main compilation entry point
- [handleConditionalChain.ts](./handleConditionalChain.ts) - Conditional rendering
- [bindSwitchCases.ts](./bindSwitchCases.ts) - Switch/case statements
- [parseHtml.ts](./parseHtml.ts) - HTML parser
- [binds/](./binds/) - Individual directive implementations
