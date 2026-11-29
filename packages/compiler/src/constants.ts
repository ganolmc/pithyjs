/** @codex
{
  "id": "pithy.compiler.constants",
  "title": "Compiler Constants",
  "category": "compiler"
}
*/

/** SVG namespace URI for `document.createElementNS`. */
export const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * SVG elements that need `document.createElementNS(SVG_NS, tag)`.
 * All entries are lowercase to match `tag.toLowerCase()` lookups.
 */
export const SVG_TAGS = new Set([
  'svg',
  'circle',
  'path',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
  'g',
  'defs',
  'use',
  'symbol',
  'text',
  'tspan',
  'textpath',
  'clippath',
  'mask',
  'pattern',
  'image',
  'foreignobject',
  'lineargradient',
  'radialgradient',
  'stop',
  'filter',
  'feblend',
  'fecolormatrix',
  'fecomponenttransfer',
  'fecomposite',
  'feconvolvematrix',
  'fediffuselighting',
  'fedisplacementmap',
  'feflood',
  'fegaussianblur',
  'feimage',
  'femerge',
  'femergenode',
  'femorphology',
  'feoffset',
  'fespecularlighting',
  'fetile',
  'feturbulence',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'marker',
  'desc',
  'title',
  'metadata',
]);

/** @codexApi {"parent":"pithy.compiler.constants","name":"isSvgNode","stability":"stable","signature":"(node: { svg?: boolean; tagName?: string; originalTagName?: string }) => boolean"} */
export function isSvgNode(node: {
  svg?: boolean;
  tagName?: string;
  originalTagName?: string;
}): boolean {
  return (
    node.svg ??
    SVG_TAGS.has((node.originalTagName ?? node.tagName ?? '').toLowerCase())
  );
}

/** @codexApi {"parent":"pithy.compiler.constants","name":"elementTagName","stability":"stable","signature":"(node: { svg?: boolean; isComponent?: boolean; tagName?: string; originalTagName?: string }) => string"} */
export function elementTagName(node: {
  svg?: boolean;
  isComponent?: boolean;
  tagName?: string;
  originalTagName?: string;
}): string {
  const tag = node.originalTagName ?? node.tagName ?? 'div';
  if (!isSvgNode(node) || node.isComponent) return tag;
  const lower = tag.toLowerCase();
  return SVG_CAMEL_TAGS.get(lower) ?? lower;
}

// The HTML parser's SVG tag case table: every other SVG tag name is lowercase.
const SVG_CAMEL_TAGS = new Map(
  [
    'altGlyph',
    'altGlyphDef',
    'altGlyphItem',
    'animateColor',
    'animateMotion',
    'animateTransform',
    'clipPath',
    'feBlend',
    'feColorMatrix',
    'feComponentTransfer',
    'feComposite',
    'feConvolveMatrix',
    'feDiffuseLighting',
    'feDisplacementMap',
    'feDistantLight',
    'feFlood',
    'feFuncA',
    'feFuncB',
    'feFuncG',
    'feFuncR',
    'feGaussianBlur',
    'feImage',
    'feMerge',
    'feMergeNode',
    'feMorphology',
    'feOffset',
    'fePointLight',
    'feSpecularLighting',
    'feSpotLight',
    'feTile',
    'feTurbulence',
    'foreignObject',
    'glyphRef',
    'linearGradient',
    'radialGradient',
    'textPath',
  ].map(name => [name.toLowerCase(), name])
);

// The HTML parser's SVG attribute case table: every other name on an SVG element is lowercase.
const SVG_CAMEL_ATTRS = new Map(
  [
    'attributeName',
    'attributeType',
    'baseFrequency',
    'baseProfile',
    'calcMode',
    'clipPathUnits',
    'diffuseConstant',
    'edgeMode',
    'filterUnits',
    'glyphRef',
    'gradientTransform',
    'gradientUnits',
    'kernelMatrix',
    'kernelUnitLength',
    'keyPoints',
    'keySplines',
    'keyTimes',
    'lengthAdjust',
    'limitingConeAngle',
    'markerHeight',
    'markerUnits',
    'markerWidth',
    'maskContentUnits',
    'maskUnits',
    'numOctaves',
    'pathLength',
    'patternContentUnits',
    'patternTransform',
    'patternUnits',
    'pointsAtX',
    'pointsAtY',
    'pointsAtZ',
    'preserveAlpha',
    'preserveAspectRatio',
    'primitiveUnits',
    'refX',
    'refY',
    'repeatCount',
    'repeatDur',
    'requiredExtensions',
    'requiredFeatures',
    'specularConstant',
    'specularExponent',
    'spreadMethod',
    'startOffset',
    'stdDeviation',
    'stitchTiles',
    'surfaceScale',
    'systemLanguage',
    'tableValues',
    'targetX',
    'targetY',
    'textLength',
    'viewBox',
    'viewTarget',
    'xChannelSelector',
    'yChannelSelector',
    'zoomAndPan',
  ].map(name => [name.toLowerCase(), name])
);

/** @codexApi {"parent":"pithy.compiler.constants","name":"svgAttrName","stability":"internal","signature":"(name: string) => string"} */
export function svgAttrName(name: string): string {
  const lower = name.toLowerCase();
  return SVG_CAMEL_ATTRS.get(lower) ?? lower;
}
