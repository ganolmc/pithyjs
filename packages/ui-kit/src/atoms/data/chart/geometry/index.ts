/**
 * Value-to-mark maths for every chart primitive in the kit, re-exported as one
 * surface so a maintainer looking for "how does a value become a mark" still
 * finds one place.
 *
 * The families are separate MODULES because they share nothing but their
 * discipline, and the rule that keeps them honest is that none may grow a
 * parameter shaped like another: `donutGeometry` takes no `orientation`,
 * `barsGeometry` takes no `radius`, `pointSeriesGeometry` takes no `total`.
 * Only {@link ./constants} and {@link ./math} are shared, and neither knows
 * what shape it is serving.
 *
 * Degenerate input is DATA, not a programming error. A total of zero, a segment
 * worth nothing, a `NaN` from an upstream API — none of them throw. Every
 * function returns finite numbers for every input and reports what it found
 * (`isEmpty`, `invalidIndices`, `isInvalid`) so the component can render an
 * honest empty or error state instead of a ring of `NaN`.
 */

export {
  DONUT_VIEWBOX_SIZE,
  DONUT_CENTER,
  DONUT_RADIUS,
  DONUT_STROKE_WIDTH,
  GAUGE_VIEWBOX_WIDTH,
  GAUGE_VIEWBOX_HEIGHT,
  GAUGE_CENTER_X,
  GAUGE_CENTER_Y,
  GAUGE_RADIUS,
  GAUGE_STROKE_WIDTH,
  MIN_VISIBLE_ARC_LENGTH,
} from './constants';

export {
  clampNumber,
  isPlottable,
  circleCircumference,
  semicircleLength,
  semicirclePath,
} from './math';

export {
  donutGeometry,
  type DonutArc,
  type DonutGeometry,
  type DonutGeometryOptions,
} from './donut';

export {
  gaugeGeometry,
  type GaugeGeometry,
  type GaugeGeometryOptions,
} from './gauge';

export {
  MIN_VISIBLE_BAR_PERCENT,
  formatBarWidth,
  barsGeometry,
  stackedBarGeometry,
  type BarMark,
  type BarsGeometry,
  type BarsGeometryOptions,
  type StackedSegment,
  type StackedBarGeometry,
  type StackedBarGeometryOptions,
} from './bars';

export {
  LINE_AREA_VIEWBOX_WIDTH,
  LINE_AREA_PLOT_HEIGHT,
  LINE_VIEWBOX_WIDTH,
  LINE_PLOT_HEIGHT,
  LINE_AREA_HEADROOM,
  LINE_HEADROOM,
  LINE_AREA_GRID_FRACTIONS,
  LINE_GRID_FRACTIONS,
  VALUE_AXIS_TARGET_TICKS,
  LINE_STROKE_WIDTH,
  LINE_GRID_STROKE_WIDTH,
  LINE_AREA_DOT_RADIUS,
  LINE_DOT_RADIUS,
  AXIS_THINNING_THRESHOLD,
  isPlottablePoint,
  pointSeriesGeometry,
  axisLabelVisibility,
  axisLabelPlacements,
  fitAxisLabels,
  type AxisLabelFit,
  type AxisLabelPlacement,
  type PointMark,
  type PointSeriesMarks,
  type PointSeriesGeometry,
  type PointSeriesGeometryOptions,
} from './series';
