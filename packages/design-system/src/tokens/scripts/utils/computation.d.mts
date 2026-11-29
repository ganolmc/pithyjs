export declare function computeRadius(
  levelIndex: number,
  scale: { baseRadius: number; scaleFactor: number; maxRadius: number; pill: number }
): number;

export declare function computeShadow(
  levelIndex: number,
  base: { blur: number; offsetX: number; offsetY: number; spread: number; opacity: number; color: number[] },
  ratios: { softnessRatio: number; depthRatio: number; spreadRatio: number; contrastRatio: number }
): { blur: number; offsetX: number; offsetY: number; spread: number; opacity: number; color: number[] };

export declare function computeInsetShadow(
  levelIndex: number,
  insetConfig: {
    baseBlur: number; blurMultiplier: number;
    baseOffset: number; offsetMultiplier: number;
    baseOpacity: number; opacityStep: number;
    color: number[];
  }
): { blur: number; offset: number; opacity: number; color: number[] };

export declare function computeBaseSpacing(
  levelIndex: number,
  scale: { baseSpace: number; scaleFactor: number }
): number;
