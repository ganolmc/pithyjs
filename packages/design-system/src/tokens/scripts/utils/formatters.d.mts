export declare function formatShadow(shadow: {
  blur: number; offsetX: number; offsetY: number; spread: number; opacity: number; color: number[];
}): string;

export declare function formatInsetShadow(shadow: {
  blur: number; offset: number; opacity: number; color: number[];
}): string;

export declare function formatRem(value: number, precision?: number): string;
export declare function formatPx(value: number): string;
export declare function formatSpacing(value: number): string;
