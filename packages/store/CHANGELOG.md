# @pithyjs/store

## 0.2.0-beta.7

### Patch Changes

- 7f82ff3: `BrowserAdapter.saveIf()` with `keepBackup: false` now deletes the backup and the archived snapshot even when `expected` refuses the write. Before, a secret an earlier build left in one of those copies stayed there until the next write that was accepted.

## 0.2.0-beta.6

### Minor Changes

- 73050fe: - `mutate()` takes a `mergeKey` option: consecutive tracked mutations with one key share one undo step. Any other tracked mutation, `undo()` or `redo()` ends the step. There is no time limit: use a new key after a pause. Mutations without a key behave as before.
  - `UndoRedoHistory.push()` takes the same key as an optional second argument.

## 0.2.0-beta.5

### Minor Changes

- d0dbf4b: Sites can be stored per user. `@pithyjs/server` adds migration `0005_site_configs.sql`, `DbAdapter.siteConfigs` (`list`, `get`, `save`, `delete`) on the memory and Postgres adapters, and the `SiteId`, `SiteSummary`, `SiteListResponse`, `SiteResponse`, `SaveSiteRequest`, `SaveSiteResponse` and `SitesErrorResponse` contracts. A save names the revision it was based on and is refused with the current revision when the stored site has moved on.

  The api-proxy serves them at `GET /api/sites` and `GET`/`PUT`/`DELETE /api/sites/:id` for the signed-in user. The Node bridge now buffers `PUT` bodies as well as `POST`.

  Studio saves the site to the signed-in account a moment after each edit, and a device whose site is still the untouched starter opens the account's newest site. When another device saved first, Studio stops saving to the account and offers to load the latest version. Saving in the browser is unchanged; a failed sync retries and never blocks editing.

  `@pithyjs/store` adds `Store.clearHistory()`, which drops the undo and redo stacks. Studio calls it after loading another device's version, so an undo cannot bring back the replaced site and sync it over the newer one.

## 0.2.0-beta.4

### Minor Changes

- 2042ebc: `createStore` takes an `onHistoryRestore(restored, current)` option. Undo passes the snapshot it is about to restore through it, so part of the state can stay out of history. Redo needs no hook: every `mutate()` clears the redo stack, so nothing changes between an undo and its redo. Studio uses it to keep a site's image library unchanged by undo.

## 0.2.0-beta.3

### Minor Changes

- 25bb098: `Store` gains `flush()`, which writes the save the debounce is holding back and writes nothing when no save is pending, and `hasPendingSave()`, which is true from an edit until its save lands, including while the write is in flight and after it fails. Unlike `persist()`, `flush()` never writes a state that no edit produced.

  A failed save no longer blocks the ones after it. Before, once one `flush()` or `persist()` rejected, every later `flush()` and `persist()` rejected with the same error and the next debounced save never reached the adapter, so nothing was saved again until reload. Each later save now retries.

  A save that failed after it was cancelled no longer comes back. Before, when `cancel()` ran (as `destroy()` and `heal()` do) while a write was in flight and that write then failed, the store put the cancelled state back as pending, and the next `flush()` or `persist()` wrote it.

  Adapters gain an optional `saveIf(state, expected)`, implemented by `MemoryAdapter` and `BrowserAdapter`: the same rotating write as `save()`, done in one transaction and only while `expected(primary)` holds for the primary as stored. It returns whether it wrote.

  `mutate()` takes `persist: false` to commit a change without scheduling a save, for state that is already in storage or must not be written by itself.

## 0.1.1-beta.2

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.

## 0.1.1-beta.1

### Patch Changes

- Updated dependencies [2cccf68]
  - @pithyjs/signals@0.1.0-beta.2

## 0.1.1-beta.0

### Patch Changes

- Updated dependencies [948059a]
  - @pithyjs/signals@0.1.0-beta.1
