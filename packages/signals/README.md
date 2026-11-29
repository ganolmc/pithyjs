# @pithyjs/signals

Fine-grained reactive signal system for the PithyJS framework. Signals provide reactive state with automatic dependency tracking — no virtual DOM, no re-renders, only the exact DOM nodes that depend on a signal update.

## Installation

<!-- @codex:auto install="@pithyjs/signals" -->
```bash
npm install @pithyjs/signals
```

```bash
pnpm add @pithyjs/signals
```

```bash
yarn add @pithyjs/signals
```
<!-- @codex:end -->

```typescript
import { signal, computed, effect, batch, untrack, onCleanup, isSignal } from '@pithyjs/signals';
```

## Quick Start

<!-- @codex:auto examples="pithy.feature.signals" limit="1" -->
**creates a reactive signal with initial value**

```typescript
const count = signal(0);
count(); // → 0
count.set(1);
count(); // → 1
```
<!-- @codex:end -->

## API Reference

<!-- @codex:auto api="pithy.feature.signals" format="table" -->
| API | Signature | Stability | Description |
| --- | --- | --- | --- |
| isSignal | `(value: unknown) => value is ReadableSignal<unknown>` | stable | - |
| onCleanup | `(fn: () => void) => void` | stable | - |
| effect | `(fn: () => void) => () => void` | stable | - |
| batch | `(fn: () => void) => void` | stable | - |
| untrack | `<T>(fn: () => T) => T` | stable | - |
| createRoot | `<T>(fn: (dispose: () => void) => T) => T` | stable | - |
| signal | `<T>(initial: T) => Signal<T>` | stable | - |
| computed | `<T>(compute: () => T) => ReadableSignal<T>` | stable | - |
<!-- @codex:end -->

### How a computed updates

A write marks the computeds downstream of it and runs the effects they reach,
once each, before `set()` returns. A computed recomputes when something reads
it, and only if one of its sources changed, so every effect sees values that
belong together: a diamond reads `4/3`, never `4/2`. A computed nobody reads does
not recompute. It computes once when created, and it has no `set()`.

Inside a `batch()` body, a computed read is up to date with the values written
so far. A compute that throws there returns its last value and stays
out of date; its next reader computes it on the final values and reports the
error if it still fails. The full rules are in [`docs/signals/semantics.md`](../../docs/signals/semantics.md).

### A computed must be pure

A `computed()`'s compute, and any `onCleanup` it registers, must not write a
signal or create an effect. A compute runs while an effect is reading it, so a
write from inside it changes state under that effect. In development, the first
such write or effect from each computed logs a warning; move the work into an
`effect()` that reads the computed.

### When a subscriber throws

- A `set()`, or the flush at the end of the outermost `batch()`, notifies every
  subscriber and listener, then rethrows the first failure it collected. A write
  made from inside an effect behaves the same way.
- A `computed()` whose compute throws keeps its last value, and the write or
  batch flush that made it recompute reports the error once its effects have
  run. Inside a batch body the error is not reported there: the computed stays
  out of date, and its next reader reports on the values the batch leaves.
  Reading a computed inside a write, an effect or a batch never throws. A read
  outside all three throws the error, and so does every later one until a write
  lets the compute succeed. A computed whose first compute throws is disposed,
  and `computed()` rethrows; so is one whose first compute fails through a
  computed it reads, outside any write, effect or batch.
- An effect whose first run throws makes `effect()` throw, and so does one whose
  first run reads a failing computed outside any write, effect or batch. The
  caller then gets no disposer: with no owner, the effect is disposed first;
  under an owner (`createRoot()` or another effect), it stays alive and owned,
  and runs again on the next write to what it read. An effect created inside a
  `batch()` body first runs when the batch ends, and the batch reports its
  failure.
- Two computeds that read each other are not detected as a cycle: each reads
  the other's last value, so the pair can disagree until a later write.
- The exception is a write to a signal that is still notifying — an effect writing
  a signal it reads, or a reactive cycle. That notification stops at the failure
  and rethrows the first one it collected, and so does any notification it was
  started from, up to the outermost one, which carries on. A `batch()` inside an
  effect that a flush is running does the same.
- A reactive cycle whose effects let the error propagate ends in a stack overflow.
  One whose effects catch their own errors can hang, and so can a write that
  never settles where a throwing subscriber used to end it. In development, a
  write nested 100 writes deep logs one warning per top-level write, with the
  value written. A write that starts with little stack left can overflow before
  it gets that deep and hang without the warning. An effect that drains a long queue one item per run
  nests as deep and warns too.
- If a batch body throws, its error is the one reported, even when the flush
  fails too.
- A `subscribe()` listener that throws on its first, immediate call is not kept.
  One that throws on a later write stays subscribed and rethrows on every write
  until it is unsubscribed.

## Examples

<!-- @codex:auto examples="pithy.feature.signals" -->
**creates a reactive signal with initial value**

```typescript
const count = signal(0);
count(); // → 0
count.set(1);
count(); // → 1
```

**supports functional updates via .set()**

```typescript
const count = signal(0);
count.set(n => n + 1);
count(); // → 1
count.set(n => n * 10);
count(); // → 10
```

**tracks signal dependencies and re-runs**

```typescript
const count = signal(0);
let observed = -1;
effect(() => {
  observed = count();
});
observed; // → 0
count.set(5);
observed; // → 5
```

**derives a value from other signals**

```typescript
const a = signal(2);
const b = signal(3);
const sum = computed(() => a() + b());
sum(); // → 5
a.set(10);
sum(); // → 13
```

**defers effect execution until batch completes**

```typescript
const a = signal(1);
const b = signal(2);
let runCount = 0;
effect(() => {
  a();
  b();
  runCount++;
});
runCount; // → 1

batch(() => {
  a.set(10);
  b.set(20);
});
// Effect should have run only once after batch, not twice
runCount; // → 2
```

**runs cleanup on disposal**

```typescript
const count = signal(0);
let cleaned = false;

const dispose = effect(() => {
  count();
  onCleanup(() => {
    cleaned = true;
  });
});

cleaned; // → false
dispose();
cleaned; // → true
```

**detects signal values at runtime**

```typescript
const count = signal(0);
isSignal(count); // → true
isSignal(42); // → false
isSignal(() => {}); // → false
isSignal(null); // → false
```

**unsubscribes from a dependency it stopped reading**

```typescript
const useB = signal(true);
const b = signal(2);

let runs = 0;
const dispose = effect(() => {
  runs += 1;
  if (useB()) b();
});

useB.set(false);
const afterSwitch = runs;

b.set(99);
expect(runs, 'live effect re-ran for a dependency it stopped reading').toBe(
  afterSwitch
);

dispose();
```
<!-- @codex:end -->

## Testing

<!-- @codex:auto testing="pithy.feature.signals" format="table" -->
| Feature | Unit | Integration | E2E | Status |
| --- | --- | --- | --- | --- |
| isSignal | ✓ | - | - | Missing integration |
| onCleanup | ✓ | - | - | Missing integration |
| effect | ✓ | - | - | Missing integration |
| batch | ✓ | - | - | Missing integration |
| untrack | ✓ | - | - | Missing integration |
| createRoot | ✓ | - | - | Missing integration |
| signal | ✓ | - | - | Missing integration |
| computed | ✓ | - | - | Missing integration |
<!-- @codex:end -->

## License

MIT
