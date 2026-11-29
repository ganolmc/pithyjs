# @pithyjs/signals

## 0.1.0-beta.2

### Patch Changes

- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.

## 0.1.0-beta.1

### Minor Changes

- 948059a: An effect now runs once per write and always sees consistent `computed()` values (BUG-075). Before, an effect reading two computeds over one signal ran twice for one write, and the first run read a state that never existed: new on one side, old on the other. A list could be indexed past its end, or a ratio divided by a stale zero, and `batch()` did not help.

  The signal graph is now a push-pull graph adapted from alien-signals: a write marks what lies downstream and runs the effects it reaches, and each effect pulls the computeds it reads. Effects still run synchronously inside `set()`.

  **A computed must now be pure:** its compute, and any `onCleanup` it registers, must not write a signal or create an effect. In development, the first such write or effect from each computed logs a warning. Move that work into an `effect()` that reads the computed.

  Other changes:

  - A computed computes once when created, then only when it is read after one of its sources changed. A computed nobody reads no longer recomputes.
  - A computed no longer exposes `.set()`. `computed()` returns `ReadableSignal<T>`, and `isSignal()` narrows to `ReadableSignal<unknown>`, whose `set` is optional. `@bind` on a computed warns and does nothing.
  - A computed whose compute throws keeps its last value, and the write or batch that made it recompute rethrows the error. A read outside any write, effect or batch throws it, every time until a write lets the compute succeed.
  - A computed whose first compute fails through a computed it reads, outside any write, effect or batch, is disposed before `computed()` rethrows.
  - An effect with no owner whose first run makes `effect()` throw (it threw, or read a failing computed outside any write, effect or batch) is now disposed first (BUG-048). Before, it stayed subscribed and kept running with no disposer anyone could call. This includes a failure in a subscriber of a signal the run writes, so a transient fault there now loses the effect. An effect under an owner (`createRoot()` or another effect) still stays alive and owned.
  - **A computed read inside a `batch()` body is now up to date** with the values written so far. Before, it returned its value from before the batch (#349). A compute that throws there returns its last value and stays out of date; its next reader computes it on the final values and reports the error if it still fails. A body that writes and then reads a computed on every step recomputes it on every read, so it costs about what unbatched writes do. A computed the body reads that changed makes its effects run at the end of the batch even if a later write changes it back.
  - A computed's `.subscribe()` listener hears each new value once. Calls after the first run untracked; the first, immediate call runs in the caller's context, as before.
  - An effect re-runs before the effects its previous run created, so those are disposed rather than run.
  - An effect that a nested write already brought up to date does not run again for the outer write, unless its run threw.
  - A chain of computeds no longer overflows the stack, however deep. Two computeds that read each other no longer overflow either: each reads the other's last value, so the pair can disagree until a later write.

  The full rules are in `docs/signals/semantics.md`.
