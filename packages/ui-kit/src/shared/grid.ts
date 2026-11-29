/**
 * Grid-specific utility class maps.
 *
 * Full class strings are written out explicitly so the design-system JIT
 * scanner detects them on startup — dynamic template literals like
 * `u-grid-cols-${bp}-${n}` produce incomplete fragments the scanner can't match.
 */

// -- Grid column classes (1-12) ---------------------------------------------

export const GRID_COLS_CLASS: Record<number, string> = {
  1: 'u-grid-cols-1',
  2: 'u-grid-cols-2',
  3: 'u-grid-cols-3',
  4: 'u-grid-cols-4',
  5: 'u-grid-cols-5',
  6: 'u-grid-cols-6',
  7: 'u-grid-cols-7',
  8: 'u-grid-cols-8',
  9: 'u-grid-cols-9',
  10: 'u-grid-cols-10',
  11: 'u-grid-cols-11',
  12: 'u-grid-cols-12',
};

// -- Responsive grid column classes (sm/md/lg/xl × 1-12) --------------------

const GRID_COLS_SM_CLASS: Record<number, string> = {
  1: 'u-grid-cols-sm-1',
  2: 'u-grid-cols-sm-2',
  3: 'u-grid-cols-sm-3',
  4: 'u-grid-cols-sm-4',
  5: 'u-grid-cols-sm-5',
  6: 'u-grid-cols-sm-6',
  7: 'u-grid-cols-sm-7',
  8: 'u-grid-cols-sm-8',
  9: 'u-grid-cols-sm-9',
  10: 'u-grid-cols-sm-10',
  11: 'u-grid-cols-sm-11',
  12: 'u-grid-cols-sm-12',
};

const GRID_COLS_MD_CLASS: Record<number, string> = {
  1: 'u-grid-cols-md-1',
  2: 'u-grid-cols-md-2',
  3: 'u-grid-cols-md-3',
  4: 'u-grid-cols-md-4',
  5: 'u-grid-cols-md-5',
  6: 'u-grid-cols-md-6',
  7: 'u-grid-cols-md-7',
  8: 'u-grid-cols-md-8',
  9: 'u-grid-cols-md-9',
  10: 'u-grid-cols-md-10',
  11: 'u-grid-cols-md-11',
  12: 'u-grid-cols-md-12',
};

const GRID_COLS_LG_CLASS: Record<number, string> = {
  1: 'u-grid-cols-lg-1',
  2: 'u-grid-cols-lg-2',
  3: 'u-grid-cols-lg-3',
  4: 'u-grid-cols-lg-4',
  5: 'u-grid-cols-lg-5',
  6: 'u-grid-cols-lg-6',
  7: 'u-grid-cols-lg-7',
  8: 'u-grid-cols-lg-8',
  9: 'u-grid-cols-lg-9',
  10: 'u-grid-cols-lg-10',
  11: 'u-grid-cols-lg-11',
  12: 'u-grid-cols-lg-12',
};

const GRID_COLS_XL_CLASS: Record<number, string> = {
  1: 'u-grid-cols-xl-1',
  2: 'u-grid-cols-xl-2',
  3: 'u-grid-cols-xl-3',
  4: 'u-grid-cols-xl-4',
  5: 'u-grid-cols-xl-5',
  6: 'u-grid-cols-xl-6',
  7: 'u-grid-cols-xl-7',
  8: 'u-grid-cols-xl-8',
  9: 'u-grid-cols-xl-9',
  10: 'u-grid-cols-xl-10',
  11: 'u-grid-cols-xl-11',
  12: 'u-grid-cols-xl-12',
};

/** Breakpoint name → column count → class name */
export const RESPONSIVE_GRID_COLS: Record<string, Record<number, string>> = {
  sm: GRID_COLS_SM_CLASS,
  md: GRID_COLS_MD_CLASS,
  lg: GRID_COLS_LG_CLASS,
  xl: GRID_COLS_XL_CLASS,
};

// -- Grid row classes (1-6) -------------------------------------------------

export const GRID_ROWS_CLASS: Record<number, string> = {
  1: 'u-grid-rows-1',
  2: 'u-grid-rows-2',
  3: 'u-grid-rows-3',
  4: 'u-grid-rows-4',
  5: 'u-grid-rows-5',
  6: 'u-grid-rows-6',
};

// -- Column span classes (1-12) ---------------------------------------------

export const COL_SPAN_CLASS: Record<number, string> = {
  1: 'u-col-span-1',
  2: 'u-col-span-2',
  3: 'u-col-span-3',
  4: 'u-col-span-4',
  5: 'u-col-span-5',
  6: 'u-col-span-6',
  7: 'u-col-span-7',
  8: 'u-col-span-8',
  9: 'u-col-span-9',
  10: 'u-col-span-10',
  11: 'u-col-span-11',
  12: 'u-col-span-12',
};

// -- Column start classes (1-13) --------------------------------------------

export const COL_START_CLASS: Record<number, string> = {
  1: 'u-col-start-1',
  2: 'u-col-start-2',
  3: 'u-col-start-3',
  4: 'u-col-start-4',
  5: 'u-col-start-5',
  6: 'u-col-start-6',
  7: 'u-col-start-7',
  8: 'u-col-start-8',
  9: 'u-col-start-9',
  10: 'u-col-start-10',
  11: 'u-col-start-11',
  12: 'u-col-start-12',
  13: 'u-col-start-13',
};

// -- Column end classes (1-13) ----------------------------------------------

export const COL_END_CLASS: Record<number, string> = {
  1: 'u-col-end-1',
  2: 'u-col-end-2',
  3: 'u-col-end-3',
  4: 'u-col-end-4',
  5: 'u-col-end-5',
  6: 'u-col-end-6',
  7: 'u-col-end-7',
  8: 'u-col-end-8',
  9: 'u-col-end-9',
  10: 'u-col-end-10',
  11: 'u-col-end-11',
  12: 'u-col-end-12',
  13: 'u-col-end-13',
};

// -- Row span classes (1-6) -------------------------------------------------

export const ROW_SPAN_CLASS: Record<number, string> = {
  1: 'u-row-span-1',
  2: 'u-row-span-2',
  3: 'u-row-span-3',
  4: 'u-row-span-4',
  5: 'u-row-span-5',
  6: 'u-row-span-6',
};

// -- Row start classes (1-7) ------------------------------------------------

export const ROW_START_CLASS: Record<number, string> = {
  1: 'u-row-start-1',
  2: 'u-row-start-2',
  3: 'u-row-start-3',
  4: 'u-row-start-4',
  5: 'u-row-start-5',
  6: 'u-row-start-6',
  7: 'u-row-start-7',
};

// -- Row end classes (1-7) --------------------------------------------------

export const ROW_END_CLASS: Record<number, string> = {
  1: 'u-row-end-1',
  2: 'u-row-end-2',
  3: 'u-row-end-3',
  4: 'u-row-end-4',
  5: 'u-row-end-5',
  6: 'u-row-end-6',
  7: 'u-row-end-7',
};

// -- Place-self classes -----------------------------------------------------

export const PLACE_SELF_ITEMS = [
  'auto',
  'start',
  'end',
  'center',
  'stretch',
] as const;
export type PlaceSelf = (typeof PLACE_SELF_ITEMS)[number];

export const PLACE_SELF_CLASS: Record<PlaceSelf, string> = {
  auto: 'u-place-self-auto',
  start: 'u-place-self-start',
  end: 'u-place-self-end',
  center: 'u-place-self-center',
  stretch: 'u-place-self-stretch',
};
