import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';
import {
  COLOR_TOKENS,
  getContrastRatioRgb,
  oklchToRgb,
  type OKLCHColor,
  type RGBColor,
  type ThemeDefinition,
} from '@pithyjs/design-system/colors';
import { readFileSync } from 'node:fs';
// Puts the stylesheet in the module graph, so `vitest --changed` selects these
// tests when only it changes. Vitest stubs CSS to '' here, hence the read below.
import '../../src/atoms/content/badge/badge.scss';

/**
 * WCAG contrast of `subtle` and `outline` Badge text for every mode, scheme and
 * opaque surface of a theme, computed from the compiled rules the way Chromium
 * paints them. Rounding to 8-bit before compositing puts it up to ~0.1 from a
 * float-precision Chromium measurement.
 */

/** AA for normal text, plus that ~0.1. */
const FLOOR = 4.6;

const ROOT = path.resolve(__dirname, '../..');
const BADGE = path.resolve(ROOT, 'src/atoms/content/badge/badge.scss');

const workspaceImporter: sass.FileImporter<'sync'> = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash);
    const roots: Record<string, string> = {
      'design-system': '../design-system/src',
      'ui-kit': './src',
    };
    const root = roots[pkg];
    if (!root) return null;
    return new URL(pathToFileURL(path.resolve(ROOT, root + sub)).href);
  },
};

interface Recipe {
  schemes: string[];
  /** Accent alpha of the background, 0 for none. */
  tint: number;
  /** Share of `--color-text` in the text colour. */
  text: number;
}

const MIX_TEXT =
  /(?:^|;)\s*color:\s*color-mix\(in oklab, var\(--_badge-color\), var\(--color-text\) ([\d.]+)%\)/;
const MIX_TINT =
  /background-color:\s*color-mix\(in oklch, var\(--_badge-color\) ([\d.]+)%, transparent\)/;

function recipes(): Record<'subtle' | 'outline', Recipe> {
  const css = sass.compileString(readFileSync(BADGE, 'utf8'), {
    url: pathToFileURL(BADGE),
    style: 'expanded',
    importers: [workspaceImporter],
  }).css;
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const body = (selector: string): string =>
    rules.find(m => m[1].trim() === selector)?.[2] ?? '';
  const schemes = [
    ...new Set(
      rules.flatMap(m =>
        [...m[1].matchAll(/\.ui-badge\[data-color=([a-z-]+)\]/g)].map(x => x[1])
      )
    ),
  ];
  const read = (variant: string, tinted: boolean): Recipe => {
    const rule = body(`.ui-badge[data-variant=${variant}]`);
    const text = rule.match(MIX_TEXT);
    const tint = tinted ? rule.match(MIX_TINT) : null;
    if (!text || (tinted && !tint) || schemes.length === 0) {
      throw new Error(
        `The ${variant} Badge rule no longer has the shape badge-contrast.ts models.`
      );
    }
    return {
      schemes,
      tint: tint ? Number(tint[1]) / 100 : 0,
      text: Number(text[1]) / 100,
    };
  };
  return { subtle: read('subtle', true), outline: read('outline', false) };
}

// Theme lightness is 0–100.
const toLab = ({ l, c, h }: OKLCHColor) => {
  const rad = (h * Math.PI) / 180;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
};
const fromLab = ([l, a, b]: number[]): OKLCHColor => ({
  l,
  c: Math.hypot(a, b),
  h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
});
const over = (top: RGBColor, alpha: number, base: RGBColor): RGBColor => {
  const blend = (t: number, b: number) =>
    Math.round(t * alpha + b * (1 - alpha));
  return {
    r: blend(top.r, base.r),
    g: blend(top.g, base.g),
    b: blend(top.b, base.b),
  };
};

/** Combinations checked, and those under AA, as readable lines. */
export function badgeContrast(theme: ThemeDefinition): {
  checked: number;
  failing: string[];
} {
  const surfaces = COLOR_TOKENS.surfaces.filter(s => s !== 'overlay');
  let checked = 0;
  const failing: string[] = [];
  for (const [variant, recipe] of Object.entries(recipes())) {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = theme[mode] as Record<string, OKLCHColor>;
      const text = toLab(tokens.text);
      for (const scheme of recipe.schemes) {
        const accent = tokens[scheme];
        const lab = toLab(accent);
        const fg = oklchToRgb(
          fromLab(
            lab.map((v, i) => v * (1 - recipe.text) + text[i] * recipe.text)
          )
        );
        for (const surface of surfaces) {
          const bg = over(
            oklchToRgb(accent),
            recipe.tint,
            oklchToRgb(tokens[surface])
          );
          const ratio = getContrastRatioRgb(fg, bg);
          checked++;
          if (ratio < FLOOR) {
            failing.push(
              `${variant} ${mode} ${scheme} on ${surface}: ${ratio.toFixed(2)}`
            );
          }
        }
      }
    }
  }
  return { checked, failing };
}
