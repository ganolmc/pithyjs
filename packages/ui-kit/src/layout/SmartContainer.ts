/** @codex
{
  "id": "pithy.ui-kit.smart-container",
  "title": "<SmartContainer> Layout Component",
  "category": "feature"
}
*/

import { renderChildren } from '@pithyjs/core';
import { captureSlot } from '../shared/slots';
import {
  GAP_CLASS,
  ALIGN_CLASS,
  JUSTIFY_CLASS,
  CSS_LENGTH_PATTERN,
  type AlignItems,
  type JustifyContent,
} from '../shared/common';
import { GRID_COLS_CLASS, RESPONSIVE_GRID_COLS } from '../shared/grid';
import {
  RECIPE_ITEMS,
  DENSITY_ITEMS,
  DENSITY_RATIO,
  type Recipe,
  type Density,
} from '../shared/smart-container';
import { applyElementDensity, type SpacingSize } from '@pithyjs/design-system';

/** @codexApi {"parent":"pithy.ui-kit.smart-container","name":"SmartContainerProps","stability":"stable","signature":"interface SmartContainerProps"} */
export interface SmartContainerProps {
  /** Layout recipe (default: "auto-grid") */
  recipe?: Recipe;
  /** Minimum item width for auto-grid recipe, e.g. "14rem", "250px" */
  minItem?: string;
  /** Gap between children — maps to u-gap-* utilities (default: "md") */
  gap?: SpacingSize;
  /** Density scaling: compact (0.9), normal (1.0), relaxed (1.25) */
  density?: Density;
  /** Cross-axis alignment — maps to u-items-* utilities */
  align?: AlignItems;
  /** Main-axis justification — maps to u-justify-* utilities */
  justify?: JustifyContent;
  /** Max column count for equal-cards recipe (2-6, default: 3) */
  lanes?: number;
  /** HTML tag to render (default: "div") */
  as?: keyof HTMLElementTagNameMap;
}

function clampLanes(n: number): number {
  if (!Number.isFinite(n)) return 3;
  return Math.max(2, Math.min(6, Math.round(n)));
}

/**
 * Build classes for the equal-cards recipe based on lanes count.
 * Maps lane count to responsive grid column breakpoint classes.
 */
function buildLaneClasses(lanes: number): string[] {
  const classes = [GRID_COLS_CLASS[1]]; // base: 1 column
  if (lanes >= 2) classes.push(RESPONSIVE_GRID_COLS.sm[2]);
  if (lanes >= 3) classes.push(RESPONSIVE_GRID_COLS.md[3]);
  // For lanes=6 use lg:5 to avoid a 4→6 jump at xl
  if (lanes >= 4 && lanes <= 5) classes.push(RESPONSIVE_GRID_COLS.lg[4]);
  if (lanes === 6) classes.push(RESPONSIVE_GRID_COLS.lg[5]);
  if (lanes >= 5) classes.push(RESPONSIVE_GRID_COLS.xl[Math.min(lanes, 6)]);
  return classes;
}

/**
 * Higher-level layout component providing 5 opinionated responsive
 * layout recipes that adapt to container width via CSS container queries.
 *
 * Unlike Grid/Stack (low-level primitives), SmartContainer provides
 * common layout patterns that "just work" responsively.
 *
 * @example
 * ```html
 * <!-- Auto-grid: items flow into columns based on minimum width -->
 * <SmartContainer recipe="'auto-grid'" minItem="'14rem'" gap="'lg'">
 *   <div>Card 1</div>
 *   <div>Card 2</div>
 *   <div>Card 3</div>
 * </SmartContainer>
 *
 * <!-- Stack-to-row: vertical on mobile, horizontal on wider containers -->
 * <SmartContainer recipe="'stack-to-row'">
 *   <div>Left</div>
 *   <div>Right</div>
 * </SmartContainer>
 *
 * <!-- Equal cards: responsive grid capped at N columns -->
 * <SmartContainer recipe="'equal-cards'" lanes="4">
 *   <div>Card 1</div>
 *   <div>Card 2</div>
 *   <div>Card 3</div>
 *   <div>Card 4</div>
 * </SmartContainer>
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.smart-container","name":"SmartContainer","stability":"stable","signature":"(props?: SmartContainerProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function SmartContainer({
  recipe: rawRecipe = 'auto-grid',
  minItem = undefined,
  gap: rawGap = 'md',
  density: rawDensity = 'normal',
  align: rawAlign = undefined,
  justify: rawJustify = undefined,
  lanes: rawLanes = 3,
  as = 'div',
}: SmartContainerProps = {}): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  // Validate and fall back unconditionally (not just DEV) to prevent undefined class names in production
  const hasOwn = Object.prototype.hasOwnProperty;
  const validRecipe = (RECIPE_ITEMS as readonly string[]).includes(rawRecipe);
  const validGap = hasOwn.call(GAP_CLASS, rawGap);
  const validDensity = (DENSITY_ITEMS as readonly string[]).includes(
    rawDensity
  );
  const validAlign = rawAlign == null || hasOwn.call(ALIGN_CLASS, rawAlign);
  const validJustify =
    rawJustify == null || hasOwn.call(JUSTIFY_CLASS, rawJustify);

  if (import.meta.env?.DEV) {
    if (!validRecipe) {
      const valid = RECIPE_ITEMS.join(', ');
      console.warn(
        `[<SmartContainer>] Invalid recipe value: "${rawRecipe}". Expected one of: ${valid}. Falling back to "auto-grid".`
      );
    }
    if (!validGap) {
      const valid = Object.keys(GAP_CLASS).join(', ');
      console.warn(
        `[<SmartContainer>] Invalid gap value: "${rawGap}". Expected one of: ${valid}. Falling back to "md".`
      );
    }
    if (!validDensity) {
      const valid = DENSITY_ITEMS.join(', ');
      console.warn(
        `[<SmartContainer>] Invalid density value: "${rawDensity}". Expected one of: ${valid}. Falling back to "normal".`
      );
    }
    if (!validAlign) {
      const valid = Object.keys(ALIGN_CLASS).join(', ');
      console.warn(
        `[<SmartContainer>] Invalid align value: "${rawAlign}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (!validJustify) {
      const valid = Object.keys(JUSTIFY_CLASS).join(', ');
      console.warn(
        `[<SmartContainer>] Invalid justify value: "${rawJustify}". Expected one of: ${valid}. Ignoring.`
      );
    }
    if (rawRecipe !== 'equal-cards' && rawLanes !== 3) {
      console.warn(
        `[<SmartContainer>] lanes prop is only used with the "equal-cards" recipe. Ignoring.`
      );
    }
    if (rawRecipe !== 'auto-grid' && minItem != null) {
      console.warn(
        `[<SmartContainer>] minItem prop is only used with the "auto-grid" recipe. Ignoring.`
      );
    }
    if (
      (rawRecipe === 'auto-grid' || !validRecipe) &&
      minItem != null &&
      !CSS_LENGTH_PATTERN.test(minItem)
    ) {
      console.warn(
        `[<SmartContainer>] Suspicious minItem value: "${minItem}". Expected a CSS length (e.g. "250px", "14rem"). Note: fr units are not valid inside minmax().`
      );
    }
  }

  const recipe = validRecipe ? rawRecipe : ('auto-grid' as Recipe);
  const gap = validGap ? rawGap : 'md';
  const density = validDensity ? rawDensity : ('normal' as Density);
  const align = validAlign ? rawAlign : undefined;
  const justify = validJustify ? rawJustify : undefined;
  const lanes = clampLanes(rawLanes);

  // Common classes for all recipes
  const gapClass = GAP_CLASS[gap];
  const alignClass = align ? ALIGN_CLASS[align] : '';
  const justifyClass = justify ? JUSTIFY_CLASS[justify] : '';

  // Build recipe-specific inner classes
  let innerClasses: string[];

  switch (recipe) {
    case 'auto-grid':
      innerClasses = [
        'u-grid',
        'u-grid-auto-fit',
        gapClass,
        alignClass,
        justifyClass,
      ];
      break;

    case 'stack-to-row':
      innerClasses = ['u-sc-stack-to-row', gapClass, alignClass, justifyClass];
      break;

    case 'row-wrap':
      innerClasses = [
        'u-flex',
        'u-flex-wrap',
        gapClass,
        alignClass,
        justifyClass,
      ];
      break;

    case 'sidebar':
      innerClasses = ['u-sc-sidebar', gapClass, alignClass, justifyClass];
      break;

    case 'equal-cards':
      innerClasses = [
        'u-grid',
        ...buildLaneClasses(lanes),
        ...(align ? [] : ['u-items-stretch']),
        gapClass,
        alignClass,
        justifyClass,
      ];
      break;
  }

  // Add child control class for grid-based recipes
  if (
    recipe === 'auto-grid' ||
    recipe === 'sidebar' ||
    recipe === 'equal-cards'
  ) {
    innerClasses.push('u-sc-child-span');
  }
  // Add collapse control class for all recipes
  innerClasses.push('u-sc-child-collapse');

  // Filter empty strings
  innerClasses = innerClasses.filter(Boolean);

  // Compile children through full pipeline
  const { el: childFragment, destroy } = renderChildren();

  // Double-nesting: outer = container-type, inner = recipe layout
  const outer = document.createElement(as);
  outer.classList.add('u-container-inline');

  const inner = document.createElement('div');
  for (const cls of innerClasses) inner.classList.add(cls);

  // Set CSS variables
  if (recipe === 'auto-grid' && minItem) {
    inner.style.setProperty('--grid-auto-min', minItem);
  }

  applyElementDensity(outer, DENSITY_RATIO[density]);

  captureSlot(inner, 'default');
  inner.appendChild(childFragment);
  outer.appendChild(inner);

  return {
    el: outer,
    destroy: () => {
      destroy();
      inner.replaceChildren();
      outer.replaceChildren();
    },
  };
}
