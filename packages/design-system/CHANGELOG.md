# @pithyjs/design-system

## 0.1.0-beta.15

### Patch Changes

- Updated dependencies [20e2440]
  - @pithyjs/shared@0.1.0-beta.6

## 0.1.0-beta.14

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/shared@0.1.0-beta.5

## 0.1.0-beta.13

### Minor Changes

- 7fefdaf: **New Doctor rule `a11y/theme-contrast` (warning).** It resolves the theme the stage shows (the seeded or default palette, then `theme.config.colors`, then flat `--color-*` tokens) and checks the ui-kit's colour pairs against WCAG AA in each mode an override applies to. Only a pair with an overridden side is reported, because a seeded palette is AA by construction (BUG-198).

  `@pithyjs/design-system/colors` now exports `parseColor`.

  Studio: `theme.setColor` on `--color-primary` writes only the palette seed (`theme.config.color.primary`) and clears a flat `--color-primary`, as the Design tab does; presets apply their primary the same way and no longer set secondary or tertiary. The AI self-heal pass also repairs a theme colour pair the edit broke, in the light/dark mode the stage shows (a flat colour applies in either mode, and rarely one value passes both). `findThemeContrastFailures` and `themeContrastDiagnostic` are exported from `@pithyjs/doctor` for this pair-level diff.

## 0.1.0-beta.12

### Minor Changes

- 722b1b9: `@pithyjs/design-system/colors/styles/utilities`, `/colors/styles/mixins` and `/typography/styles/mixins` now resolve. Each `exports` key pointed at a directory, which Node and bundlers cannot resolve through the export map; each now names an `index.scss`. The two mixin entries `@forward` their partials and emit no rules (BUG-022).

  `fluid-font-size` and `fluid-property` now emit valid CSS: `fluid-font-size(32px, 56px)` gives `clamp(32px, 27.2px + 1.5vw, 56px)`, where it gave `1.7pxrem + 1.5vw`, which the browser dropped. A range that shrinks or is negative, such as `fluid-property(margin, -1rem, -3rem)`, now interpolates. Both values take one unit, `px` or `rem` (a `0` takes the other's), and the middle term uses that unit, so a `px` range does not move when the root font size changes. A mixed range such as `(2rem, 36px)` is a compile error: at a 20px root its bounds cross and the value stops changing. The viewports take two different `px` values.

  `fluid-line-height` is removed. It never compiled: a unitless line height cannot be added to a `vw` length.

  **Breaking:** the `pow` function is no longer forwarded by `@pithyjs/design-system/typography/styles` or `/typography/styles/mixins`. Use `math.pow` from `sass:math`. `modular-scale` now uses it, so it also takes a non-integer step; a `pow()` in a stylesheet that imports these mixins is CSS `pow()` again.

  `isolate-theme` now resets every `--color-*` token. It emitted only `all: initial`, which does not reset custom properties, so the parent's theme still reached the isolated element. The token names come from a generated list, `colors/_generated/_color-property-names.scss`.

## 0.1.0-beta.11

### Minor Changes

- 0e398ed: `typography.sizes` sets exact `--font-size-<level>` values (`xs`, `sm`, `body`, `lg`, `h1`…), replacing the computed or fluid ones for the levels named, for a brand scale the formulas cannot reproduce. The static stylesheet and the runtime write the same values. Without it, nothing changes.

## 0.1.0-beta.10

### Patch Changes

- 3549d54: `Badge`'s `subtle` and `outline` text now meet WCAG AA at 12px in light and dark mode. The text mixes the accent 25% toward `--color-text`, so it reads at least 4.9:1 on every opaque surface in the default and Gliora themes. The subtle variant had been as low as 3.8:1. `@pithyjs/design-system/colors` now also exports `oklchToRgb`, `getContrastRatioRgb` and the `RGBColor` type.

## 0.1.0-beta.9

### Minor Changes

- 075e572: `getCriticalColorPairs()` is now exported, with its `ColorPair` type. It returns the pairs `generateContrastMatrix` checks, each with its purpose and required ratio, so a page or tool can list the same pairs CI holds a theme to instead of keeping its own copy.

### Patch Changes

- Updated dependencies [bad4971]
  - @pithyjs/shared@0.1.0-beta.4

## 0.1.0-beta.8

### Patch Changes

- 619081b: Every `z-index` now comes from the `--z-*` scale, and stylelint rejects a raw value anywhere in the repo. Two values change: a sticky `Navbar` sits at `--z-sticky` (20, was 50), and the `skip-link` mixin's focused link at `--z-critical` (600, was 9999). The navbar still sits below dropdowns (100), and the skip link still sits above dialogs (500).

## 0.1.0-beta.7

### Patch Changes

- 05ac0bc: In a theme generated from a seed, `--color-divider` no longer comes out the same colour as `--color-border`. The divider is decorative, so `generateOnColors` no longer lifts it to 3:1; it keeps its mapped tone, which moves to 80 in light mode and 30 in dark mode. It now measures at least 1.46:1 (light) and 1.32:1 (dark) on every surface, and at least 1.80:1 against the border. A divider set through `createCustomMapping` is used as given. `generateContrastMatrix` no longer checks `divider`, so it reports 61 pairs per mode instead of 63. The default theme's colours do not change.
- ba7d3d9: `buildGoogleFontsUrl` and `namedFontConfig` are exported from `@pithyjs/design-system` (and `/typography`, `/typography/fonts`), so a static export can link the same Google Fonts stylesheet a named heading or body font loads at runtime.

  The typography guidance now says an unlisted font rejects the whole response, matching the Studio executor.

## 0.1.0-beta.6

### Patch Changes

- c5b0c60: `@pithyjs/store` and `@pithyjs/ssr` are now published. A static export (`pithy-ssg`) from packages installed off npm now renders what it renders inside this monorepo. It evaluates every `@pithyjs` module in Vite's own runner, so `loadJITCompiler()` and the app share one copy of the compiler, and `pithySSR()` does the same for dev SSR. `@pithyjs/ssr` lists `parse5` and `happy-dom` 20 as required peers: the export needs both, and happy-dom 15 left `{{ }}` inside a nested `<For>` unrendered. It now requires Node 20.19+ or 22.12+, where `require()` can load happy-dom 20, which is ESM-only. `pithySSR()` initializes the compiler and design system once per dev server rather than once per process, so a restarted server no longer renders without them. `@pithyjs/design-system` exports the `typography`, `layout` and `iconography` `_generated/tokens` stylesheets that ui-kit's SCSS uses. `@pithyjs/ui-kit` exports `shared/tokens` and `shared/feedback-tone` for app SCSS, and `AlertDialog` and `FilePicker` take their styles from `@pithyjs/ui-kit/styles` like every other component, so Node can import `@pithyjs/ui-kit`. Every package's source maps now embed its TypeScript sources, so Vite no longer warns about missing files; this adds about a third to each unpacked `dist`. `@pithyjs/compiler`'s bundled template parser no longer points at a source map it does not ship.

## 0.1.0-beta.5

### Patch Changes

- 2cccf68: The published packages now install and load outside this monorepo. Relative imports in `dist` carry their `.js` or `/index.js` extension, so Node can load them; before this, `@pithyjs/vite-plugin` failed on its first import from a `vite.config`. `@pithyjs/compiler` ships its own copy of the private `@pithyjs/template-parse`, which made `npm install` fail with a 404. It also lists `parse5`, which its type declarations import. `@pithyjs/vite-plugin` imports the compiler, design-system and shared packages instead of their source files, and lists the Babel packages it loads at runtime as dependencies. It resolves `@babel/preset-typescript` from its own location, so a project whose installer does not hoist dependencies can still build. `@pithyjs/design-system` exports `./layout`. `@pithyjs/ui-kit` declares `@pithyjs/vite-plugin` as an optional peer dependency, because `@pithyjs/ui-kit/compiler`'s types use it.

## 0.1.0-beta.4

### Patch Changes

- Updated dependencies [97c6939]
  - @pithyjs/shared@0.1.0-beta.3

## 0.1.0-beta.3

### Patch Changes

- Updated dependencies [59302f3]
  - @pithyjs/shared@0.1.0-beta.2

## 0.1.0-beta.2

### Patch Changes

- Updated dependencies [71e6337]
  - @pithyjs/shared@0.1.0-beta.1

## 0.1.0-beta.1

### Minor Changes

- 3acc843: Gate the colour channel variables (`-rgb`/`-l`/`-c`/`-h`) on detected usage,
  **off by default**.

  `@pithyjs/design-system` gains three public exports — `CHANNEL_SUFFIXES` and
  `ChannelVarFilter` from `./palette`, and a `keepChannelVar` option on
  `themeToCss` / `themeModeCssVars` / `colorTokenCssVars`. Omit the filter and all
  five forms ship exactly as before, byte for byte.

  `@pithyjs/vite-plugin` gains `gateChannelVars`, `channelVarSafelist` and
  `channelVarScanRoots`. `gateChannelVars` defaults to `false`: detection is a
  scan of source text, and review found eight distinct positions where it read a
  live reference as a comment. It fails open everywhere it is uncertain and warns
  when it degrades, so it is safe to opt into — measured saving on
  `apps/basic-app` is −13,468 bytes raw / −1,455 gzip.

  Also fixes two alias-resolution bugs in the plugin that are independent of the
  gate: a RegExp `find` with a capture group (`/^@pithyjs\/(.*)$/` →
  `packages/$1/src`, the canonical monorepo alias) resolved to a literal `$1`
  path, and a string `find` was matched by exact equality rather than Vite's
  segment-boundary prefix rule. Either left ui-kit's utility classes unharvested
  in JIT mode, rendering its components unstyled. A sticky or global alias RegExp
  is also no longer left with `lastIndex` advanced, which broke Vite's own module
  resolution for the rest of the build.
