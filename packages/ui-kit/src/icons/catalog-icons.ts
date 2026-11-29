/** @codex
{
  "id": "pithy.ui-kit.catalog-icons",
  "title": "PIDL Catalog Icon Glyphs",
  "category": "types"
}
*/

/**
 * Glyphs for the `icon` field every PIDL spec declares.
 *
 * Distinct from `BUILTIN_ICONS`, which is the *functional* set a component
 * needs in order to work (a copy button's checkmark, a disclosure chevron).
 * These are *identity* glyphs: what a catalog, palette or picker shows to
 * stand for a component. Keeping them in their own module behind its own
 * subpath means a consumer that only renders components never bundles them.
 *
 * Names a spec shares with `BUILTIN_ICONS` (`search`, `check`, `info`,
 * `alert`, `chevron-down`) are deliberately absent here — the functional
 * glyph already fits, and a near-duplicate would be one more thing to keep
 * consistent.
 */

const SVG_OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" ' +
  'stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
  'stroke-linejoin="round" aria-hidden="true">';

/** Wrap path data in the shared 24×24 currentColor frame. */
const glyph = (body: string): string => `${SVG_OPEN}${body}</svg>`;

/**
 * The catalog glyphs, keyed by the name a PIDL spec's `icon` field carries.
 *
 * Frozen: `registerCatalogIcons()` seeds the built-in registry from this
 * object, so it has to stay the pristine set. Overrides belong in the
 * registry via `registerBuiltinIcon()`, or in the app's own sprite.
 */
/** @codexApi {"parent":"pithy.ui-kit.catalog-icons","name":"CATALOG_ICONS","stability":"experimental","signature":"Readonly<Record<string, string>>"} */
export const CATALOG_ICONS: Readonly<Record<string, string>> = Object.freeze({
  // -- Actions --------------------------------------------------------------
  'cursor-click': glyph(
    '<path d="M7 7l4.5 13 2-5.5L19 12.5 7 7z"/><path d="M3 3l1.5 1.5"/>' +
      '<path d="M3 8h2"/><path d="M8 3v2"/>'
  ),
  /** Circle, square and triangle — Icon, IconGroup */
  shapes: glyph(
    '<circle cx="7" cy="17" r="4"/><rect x="13" y="13" width="8" height="8" rx="1"/>' +
      '<path d="M12 3l4.5 8h-9L12 3z"/>'
  ),
  /** Pill with a knob — SegmentedControl, Toggle */
  'toggle-left': glyph(
    '<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="8" cy="12" r="2"/>'
  ),

  // -- Content --------------------------------------------------------------
  /** Framed block with a media band — Card, Tile, ActionTile */
  card: glyph(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>' +
      '<path d="M7 13h7"/><path d="M7 16h10"/>'
  ),
  tag: glyph(
    '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.2 8.2a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8l-8.2-8.2z"/>' +
      '<path d="M7 7h.01"/>'
  ),
  code: glyph(
    '<polyline points="8 6 2 12 8 18"/><polyline points="16 6 22 12 16 18"/>' +
      '<line x1="14" y1="4" x2="10" y2="20"/>'
  ),
  heading: glyph('<path d="M6 4v16"/><path d="M18 4v16"/><path d="M6 12h12"/>'),
  /** Four lines of body copy — Text, Prose, Textarea */
  text: glyph(
    '<path d="M4 6h16"/><path d="M4 10h16"/><path d="M4 14h16"/><path d="M4 18h10"/>'
  ),
  image: glyph(
    '<rect x="3" y="3" width="18" height="18" rx="2"/>' +
      '<circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>'
  ),
  'trending-up': glyph(
    '<polyline points="3 17 9 11 13 15 21 7"/><polyline points="21 12 21 7 16 7"/>'
  ),
  'panel-top': glyph(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M9 4v5"/>'
  ),

  // -- Data -----------------------------------------------------------------
  /** Columns on a baseline — Bars, StackedBar */
  'bar-chart': glyph(
    '<path d="M3 21h18"/><path d="M7 21V11"/><path d="M12 21V5"/><path d="M17 21v-7"/>'
  ),
  /** Circle cut by one slice — Donut, Gauge */
  'pie-chart': glyph('<circle cx="12" cy="12" r="9"/><path d="M12 3v9h9"/>'),
  /** Axes with a plotted line — Line, LineArea */
  'line-chart': glyph(
    '<path d="M4 4v16h16"/><polyline points="7 15 11 10 14 13 20 6"/>'
  ),

  // -- Forms ----------------------------------------------------------------
  /** Field with a text caret — Input, FormField */
  'form-input': glyph(
    '<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 10v4"/>'
  ),
  /** Track with a knob — Slider */
  'sliders-horizontal': glyph(
    '<path d="M3 12h4"/><path d="M13 12h8"/><circle cx="10" cy="12" r="3"/>'
  ),
  /** Concentric circles — Radio, RadioGroup */
  radio: glyph(
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>'
  ),
  upload: glyph(
    '<path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>' +
      '<polyline points="8 8 12 4 16 8"/><path d="M12 4v11"/>'
  ),

  // -- Layout ---------------------------------------------------------------
  /** Four cells — Grid, GridItem, FeaturesSection */
  'layout-grid': glyph(
    '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/>' +
      '<rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>'
  ),
  /** Two stacked bands — Stack, PageSection, SmartContainer */
  'layout-rows': glyph(
    '<rect x="3" y="4" width="18" height="6" rx="1"/><rect x="3" y="14" width="18" height="6" rx="1"/>'
  ),

  // -- Feedback -------------------------------------------------------------
  window: glyph(
    '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 9h20"/>' +
      '<path d="M5 6.5h.01"/><path d="M8 6.5h.01"/>'
  ),
  bell: glyph(
    '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>' +
      '<path d="M10.3 21a2 2 0 0 0 3.4 0"/>'
  ),

  // -- Forms (organisms) ----------------------------------------------------
  /** Clipboard with filled rows — Form, DynamicForm */
  'clipboard-list': glyph(
    '<path d="M16 4h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>' +
      '<rect x="8" y="2" width="8" height="4" rx="1"/>' +
      '<path d="M8 11h8"/><path d="M8 15h8"/><path d="M8 18h5"/>'
  ),
  /** Envelope — ContactSection, SubscribeForm */
  mail: glyph(
    '<rect x="2" y="5" width="20" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/>'
  ),

  // -- Navigation -----------------------------------------------------------
  'panel-left': glyph(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>'
  ),
  menu: glyph('<path d="M3 6h18"/><path d="M3 12h18"/><path d="M3 18h18"/>'),
  list: glyph(
    '<path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/>' +
      '<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/>'
  ),

  // -- Sections -------------------------------------------------------------
  megaphone: glyph(
    '<path d="M4 10.5L19 5v13L4 12.5v-2z"/>' +
      '<path d="M8 11.8V19a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-5.4"/>'
  ),
  'panel-bottom': glyph(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18"/>'
  ),
  sparkle: glyph(
    '<path d="M12 2.5l2.1 5.4 5.4 2.1-5.4 2.1L12 17.5l-2.1-5.4L4.5 10l5.4-2.1L12 2.5z"/>' +
      '<path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/>'
  ),

  // -- Named by an `<Icon>` inside a published example ------------------------
  share: glyph(
    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>' +
      '<line x1="8.6" y1="10.5" x2="15.4" y2="6.5"/><line x1="8.6" y1="13.5" x2="15.4" y2="17.5"/>'
  ),
  download: glyph(
    '<path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>' +
      '<polyline points="8 11 12 15 16 11"/><path d="M12 15V4"/>'
  ),
  send: glyph('<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>'),
  lock: glyph(
    '<rect x="4" y="10" width="16" height="11" rx="2"/>' +
      '<path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
  ),
});
