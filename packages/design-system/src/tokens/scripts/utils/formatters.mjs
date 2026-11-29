/** @codex
{
  "id": "pithy.design-system.tokens.formatters",
  "title": "Token Formatting Utilities",
  "category": "runtime"
}
*/

/**
 * Value formatting helpers for token generation
 */

/**
 * Format shadow object to CSS string
 * @param {object} shadow - Shadow with blur, offsetX, offsetY, spread, opacity, color
 * @returns {string} CSS box-shadow value
 */
export function formatShadow(shadow) {
  const { blur, offsetX, offsetY, spread, opacity, color } = shadow;
  const [r, g, b] = color;
  return `${offsetX}px ${offsetY}px ${blur}px ${spread}px rgba(${r}, ${g}, ${b}, ${opacity.toFixed(3)})`;
}

/**
 * Format inset shadow object to CSS string
 * @param {object} shadow - Inset shadow with blur, offset, opacity, color
 * @returns {string} CSS inset box-shadow value
 */
export function formatInsetShadow(shadow) {
  const { blur, offset, opacity, color } = shadow;
  const [r, g, b] = color;
  return `inset 0px ${offset}px ${blur}px 0px rgba(${r}, ${g}, ${b}, ${opacity.toFixed(3)})`;
}

/**
 * Format number to rem string
 * @param {number} value - Value to format
 * @param {number} precision - Decimal precision (default 4)
 * @returns {string} Value with rem unit
 */
export function formatRem(value, precision = 4) {
  return `${Math.round(value * Math.pow(10, precision)) / Math.pow(10, precision)}rem`;
}

/**
 * Format number to px string
 * @param {number} value - Value to format
 * @returns {string} Value with px unit
 */
export function formatPx(value) {
  return `${value}px`;
}

/**
 * Format spacing value to rem string (alias for consistency)
 * @param {number} value - Spacing value
 * @returns {string} Value with rem unit
 */
export function formatSpacing(value) {
  return formatRem(value, 4);
}
