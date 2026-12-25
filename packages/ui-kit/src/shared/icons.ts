/** @codex { "id": "pithy.ui-kit.shared-icons", "title": "Shared Inline SVG Icons", "category": "types" } */

/**
 * Inline SVG icon constants shared across UI Kit form components.
 * No icon dependency — sized via CSS tokens, uses currentColor for theming.
 */

// -- State icons — used by Input, Select, Textarea --------------------------

/** Checkmark icon for success state */
export const CHECK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;

/** Triangle alert icon for the form-field error state (Input/Select/Textarea).
 *  Tone-driven components (Callout, Toast) get their glyphs from the built-in
 *  icon registry via the shared feedback-tone foundation, not from here. */
export const ALERT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;

// -- Select-specific icons --------------------------------------------------

/** Chevron down icon for select trigger */
export const CHEVRON_DOWN_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;

// -- Input-specific icons ---------------------------------------------------

/** Eye icon for password visibility toggle (show) */
export const EYE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;

/** Eye-off icon for password visibility toggle (hide) */
export const EYE_OFF_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>`;

/** Hamburger icon — three lines morph to an X via CSS when aria-expanded="true" */
export const HAMBURGER_ICON = `<svg class="ui-navbar-hamburger" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true" focusable="false"><line class="ui-navbar-hamburger-line" data-line="top" x1="4" y1="7" x2="20" y2="7"/><line class="ui-navbar-hamburger-line" data-line="mid" x1="4" y1="12" x2="20" y2="12"/><line class="ui-navbar-hamburger-line" data-line="bot" x1="4" y1="17" x2="20" y2="17"/></svg>`;

export const CLOSE_ICON = `<svg class="ui-navbar-close-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>`;

// -- SideNav chrome ---------------------------------------------------------

/** Three lines: opens the SideNav drawer. */
export const MENU_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`;

/** A panel with a side column: collapses and expands the SideNav. */
export const PANEL_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9.5 4v16"/></svg>`;
