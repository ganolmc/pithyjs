/** @codex
{
  "id": "pithy.design-system.tokens.computation",
  "title": "Token Computation Utilities",
  "category": "runtime"
}
*/

/**
 * Shared computation functions for token generation
 */

/**
 * Compute radius value using exponential scale
 * @param {number} levelIndex - 1-based level index
 * @param {object} scale - Scale config with baseRadius, scaleFactor, maxRadius, pill
 * @returns {number} Computed radius in px
 */
export function computeRadius(levelIndex, scale) {
  if (levelIndex === 5) return scale.pill;
  const computed = scale.baseRadius * Math.pow(scale.scaleFactor, levelIndex - 1);
  if (levelIndex === 4) return Math.min(Math.round(computed), scale.maxRadius);
  return Math.round(computed);
}

/**
 * Compute shadow values based on level and ratios
 * @param {number} levelIndex - 1-based level index
 * @param {object} base - Base shadow config
 * @param {object} ratios - Shadow ratio config
 * @returns {object} Computed shadow values
 */
export function computeShadow(levelIndex, base, ratios) {
  const blur = Math.round(base.blur * levelIndex * ratios.softnessRatio * 100) / 100;
  const offsetX = Math.round(base.offsetX * levelIndex * ratios.depthRatio * 100) / 100;
  const offsetY = Math.round(base.offsetY * levelIndex * ratios.depthRatio * 100) / 100;
  const spread = Math.round(base.spread * levelIndex * ratios.spreadRatio * 100) / 100;
  const opacity = Math.round(base.opacity * (1 + (levelIndex - 1) * ratios.contrastRatio * 0.2) * 1000) / 1000;

  return { blur, offsetX, offsetY, spread, opacity: Math.min(opacity, 1), color: base.color };
}

/**
 * Compute inset shadow values
 * @param {number} levelIndex - 1-based level index
 * @param {object} insetConfig - Inset shadow configuration
 * @returns {object} Computed inset shadow values
 */
export function computeInsetShadow(levelIndex, insetConfig) {
  const blur = insetConfig.baseBlur + (levelIndex - 1) * insetConfig.blurMultiplier;
  const offset = insetConfig.baseOffset + (levelIndex - 1) * insetConfig.offsetMultiplier;
  const opacity = Math.round((insetConfig.baseOpacity + (levelIndex - 1) * insetConfig.opacityStep) * 1000) / 1000;
  return { blur, offset, opacity: Math.min(opacity, 1), color: insetConfig.color };
}

/**
 * Compute base spacing value using exponential scale
 * @param {number} levelIndex - 1-based level index
 * @param {object} scale - Scale config with baseSpace and scaleFactor
 * @returns {number} Computed spacing value in rem
 */
export function computeBaseSpacing(levelIndex, scale) {
  return scale.baseSpace * Math.pow(scale.scaleFactor, levelIndex - 1);
}
