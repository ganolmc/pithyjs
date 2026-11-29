/** @codex
{
  "id": "pithy.ui-kit.chart-geometry-constants",
  "title": "Chart Geometry Constants",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Fixed `viewBox` geometry for the circular charts, lifted from the Gliora
 * dashboard source.
 *
 * These are SVG USER UNITS inside a `viewBox`, not CSS pixels: a
 * `viewBox="0 0 150 150"` rendered into a 300px box makes one user unit two
 * device pixels, and into a 75px box, half of one.
 */

/** Donut `viewBox` edge length, in user units. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"DONUT_VIEWBOX_SIZE","stability":"stable","signature":"150"} */
export const DONUT_VIEWBOX_SIZE = 150;

/** Donut centre, on both axes. Half of {@link DONUT_VIEWBOX_SIZE}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"DONUT_CENTER","stability":"stable","signature":"75"} */
export const DONUT_CENTER = 75;

/** Radius of the donut's stroked ring, measured to the centre of the stroke. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"DONUT_RADIUS","stability":"stable","signature":"62"} */
export const DONUT_RADIUS = 62;

/**
 * Donut ring thickness.
 *
 * Not a design token: this is intrinsic geometry, a fixed ratio of the
 * `viewBox` that keeps the ring's hole large enough for the centre label at
 * every rendered size. A `--border-width-*` token would be a *device*-pixel
 * value scaled by the viewBox transform, which is the wrong unit entirely.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"DONUT_STROKE_WIDTH","stability":"stable","signature":"19"} */
export const DONUT_STROKE_WIDTH = 19;

/** Gauge `viewBox` inline extent, in user units. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_VIEWBOX_WIDTH","stability":"stable","signature":"120"} */
export const GAUGE_VIEWBOX_WIDTH = 120;

/** Gauge `viewBox` block extent. Shorter than it is wide — it is a half circle. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_VIEWBOX_HEIGHT","stability":"stable","signature":"76"} */
export const GAUGE_VIEWBOX_HEIGHT = 76;

/** Gauge arc centre, inline axis. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_CENTER_X","stability":"stable","signature":"60"} */
export const GAUGE_CENTER_X = 60;

/** Gauge arc centre, block axis — the baseline the half circle springs from. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_CENTER_Y","stability":"stable","signature":"58"} */
export const GAUGE_CENTER_Y = 58;

/** Radius of the gauge arc, measured to the centre of the stroke. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_RADIUS","stability":"stable","signature":"46"} */
export const GAUGE_RADIUS = 46;

/** Gauge arc thickness. Intrinsic geometry — see {@link DONUT_STROKE_WIDTH}. */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"GAUGE_STROKE_WIDTH","stability":"stable","signature":"9"} */
export const GAUGE_STROKE_WIDTH = 9;

/**
 * The shortest arc that is worth drawing, in user units.
 *
 * A segment worth one part in a hundred thousand produces an arc a few
 * thousandths of a unit long. Drawing it anyway renders nothing, or a stray
 * anti-aliased pixel that reads as an artefact. Clamping it up to a visible
 * length makes the drawn arcs sum past the circumference, pushing every later
 * arc round the ring — a distortion that is invisible and permanent. So it is
 * OMITTED from the graphic and kept in the data table, which carries the exact
 * value and share for every segment drawn or not; the component can see how
 * many were dropped (`omittedCount`) if it wants to say so.
 *
 * Half a unit, because the donut's `viewBox` is 150 across: at the largest size
 * this kit renders a donut, that is well under one device pixel of arc.
 */
/** @codexApi {"parent":"pithy.ui-kit.chart-geometry-constants","name":"MIN_VISIBLE_ARC_LENGTH","stability":"stable","signature":"0.5"} */
export const MIN_VISIBLE_ARC_LENGTH = 0.5;

/**
 * Slack allowed when comparing a computed arc length against a threshold.
 *
 * An arc that is *meant* to be exactly {@link MIN_VISIBLE_ARC_LENGTH} long
 * arrives from two divisions and a subtraction, so it lands a few ulps either
 * side. Without the slack, whether it renders depends on rounding — the worst
 * kind of behaviour to have to explain. Six decimal places is seven orders of
 * magnitude below the threshold itself, so it can never admit a real
 * sub-pixel arc.
 */
export const ARC_EPSILON = 1e-6;
