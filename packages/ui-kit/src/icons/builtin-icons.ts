/** @codex
{
  "id": "pithy.ui-kit.builtin-icons",
  "title": "Built-in Functional Icon Catalog",
  "category": "types"
}
*/

/**
 * Built-in **functional** icon catalog.
 *
 * These are icons UI Kit components need in order to *function* (a copy
 * button's copy/check affordance, a dismiss control's ×, a disclosure
 * chevron). They ship inside the library so a component never depends on the
 * host app having stocked a matching SVG in its sprite.
 *
 * This is deliberately **not** a general-purpose icon library — decorative and
 * content icons stay app-owned via `registerIconSprite()` and the
 * `pithyIcons()` Vite plugin. Keeping this set small keeps the bundle small.
 *
 * Conventions (kept generic so any component can reuse them):
 * - `viewBox="0 0 24 24"`, no `width`/`height` — sized by `.ui-icon` CSS tokens
 * - `stroke="currentColor"` — inherits color from the design system
 * - no component-specific classes (unlike the internal `shared/icons.ts`
 *   variants, which are pre-sized/classed for form and navbar chrome)
 */

/** Clipboard/copy affordance */
const COPY_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="14" height="14" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;

/** Checkmark — success / confirmed / "copied" state */
const CHECK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

/** Close / dismiss */
const CLOSE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`;

/** Disclosure chevron */
const CHEVRON_DOWN_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;

/** Triangle alert — error / warning state */
const ALERT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

/** Circle-info — informational note (circle with an "i") */
const INFO_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

/** Lightbulb — tip / suggestion */
const TIP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5.76.76 1.23 1.52 1.41 2.5"/></svg>`;

/** Octagon-alert — danger / stop (a distinct shape from the warning triangle) */
const OCTAGON_ALERT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86L7.86 2z"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;

/** Eye — reveal (e.g. password visibility) */
const EYE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;

/** Magnifier — search affordance (leading icon of a search field) */
const SEARCH_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><line x1="16" y1="16" x2="21" y2="21"/></svg>`;

/** Eye-off — hide (e.g. password visibility) */
const EYE_OFF_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

/**
 * The default built-in catalog, keyed by icon name.
 *
 * Seeds the built-in registry (see `./builtin.ts`). Names here are the same
 * names an app would use in its own sprite — so an app can override any of
 * these simply by shipping a same-named SVG, since sprite lookup runs first.
 *
 * Frozen, and typed `Readonly`: `resetBuiltinIcons()` repopulates the registry
 * from this object, so it has to stay the pristine default set. Overrides
 * belong in the registry (`registerBuiltinIcon()`), never here.
 */
/** @codexApi {"parent":"pithy.ui-kit.builtin-icons","name":"BUILTIN_ICONS","stability":"experimental","signature":"Readonly<Record<string, string>>"} */
export const BUILTIN_ICONS: Readonly<Record<string, string>> = Object.freeze({
  copy: COPY_ICON,
  check: CHECK_ICON,
  close: CLOSE_ICON,
  'chevron-down': CHEVRON_DOWN_ICON,
  alert: ALERT_ICON,
  info: INFO_ICON,
  tip: TIP_ICON,
  'octagon-alert': OCTAGON_ALERT_ICON,
  eye: EYE_ICON,
  'eye-off': EYE_OFF_ICON,
  search: SEARCH_ICON,
});
