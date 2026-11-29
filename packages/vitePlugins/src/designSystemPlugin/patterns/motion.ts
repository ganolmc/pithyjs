/** @codex
{
  "id": "pithy.vite-plugin-design-system.patterns.motion",
  "title": "Motion/Animation Utility Patterns",
  "category": "plugin",
  "description": "Motion and animation utility pattern generator.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "patterns.test.ts" },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import type { UtilityPattern } from '../types';
import {
  DURATION_LEVELS,
  EASING_NAMES,
  ANIMATION_PATTERNS,
  TRANSITION_PROPERTIES,
  type DurationLevel,
  type EasingName,
  type AnimationPattern,
} from '@pithyjs/design-system/motion';

// ── Value Maps ──────────────────────────────────────────────────────

interface ContinuousAnimationConfig {
  duration: DurationLevel;
  easing: 'linear';
  mode: 'continuous';
}

interface DiscreteAnimationConfig {
  duration: DurationLevel;
  easing: EasingName;
  mode?: undefined;
}

type AnimationConfig = ContinuousAnimationConfig | DiscreteAnimationConfig;

/** Animation pattern → duration + easing/mode config (matches SCSS $_animation-configs) */
const ANIMATION_CONFIGS: Record<AnimationPattern, AnimationConfig> = {
  'fade-in': { duration: 'normal', easing: 'entrance' },
  'fade-out': { duration: 'normal', easing: 'exit' },
  'fade-scale-in': { duration: 'slow', easing: 'emphasized' },
  'slide-up': { duration: 'normal', easing: 'entrance' },
  'slide-down': { duration: 'normal', easing: 'entrance' },
  'slide-left': { duration: 'normal', easing: 'entrance' },
  'slide-right': { duration: 'normal', easing: 'entrance' },
  spin: { duration: 'deliberate', easing: 'linear', mode: 'continuous' },
};

export const DELAY_LEVELS = ['none', 'fast', 'normal', 'slow'] as const;

// ── Patterns ────────────────────────────────────────────────────────

export const motionPatterns: UtilityPattern[] = [
  // ── Duration ─────────────────────────────────────────
  {
    name: 'motion-duration',
    category: 'motion',
    pattern: new RegExp(`^u-motion-(${DURATION_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const level = match[1];
      return `.${className} {
  transition-duration: var(--motion-duration-${level}) !important;
}`;
    },
  },

  // ── Easing ───────────────────────────────────────────
  {
    name: 'easing',
    category: 'motion',
    pattern: new RegExp(`^u-ease-(${EASING_NAMES.join('|')})$`),
    generate: (className, match) => {
      const name = match[1];
      return `.${className} {
  transition-timing-function: var(--motion-easing-${name}) !important;
}`;
    },
  },

  // ── Animations ───────────────────────────────────────
  {
    name: 'animate',
    category: 'motion',
    pattern: new RegExp(`^u-animate-(${ANIMATION_PATTERNS.join('|')})$`),
    generate: (className, match) => {
      const pattern = match[1] as AnimationPattern;
      const config = ANIMATION_CONFIGS[pattern];
      if (!config) return null;
      if (config.mode === 'continuous') {
        // Continuous animations use literal `linear` easing — this is
        // intentional. `linear` is a CSS built-in, not a design-system
        // easing token, so there is no `--motion-easing-linear` variable.
        return `.${className} {
  animation: var(--motion-animation-${pattern}) var(--motion-duration-${config.duration}) ${config.easing} infinite;
}`;
      }
      return `.${className} {
  animation: var(--motion-animation-${pattern}) var(--motion-duration-${config.duration}) var(--motion-easing-${config.easing}) both;
}`;
    },
  },

  // ── Transition wiring (per-property) ─────────────────
  {
    name: 'transition-property',
    category: 'motion',
    pattern: new RegExp(`^u-transition-(${TRANSITION_PROPERTIES.join('|')})$`),
    generate: (className, match) => {
      const name = match[1];
      return `.${className} {
  transition: var(--motion-transition-${name});
}`;
    },
  },

  // ── Transition interactive ───────────────────────────
  {
    name: 'transition-interactive',
    category: 'motion',
    pattern: /^u-transition-interactive$/,
    generate: className => `.${className} {
  transition: var(--motion-transition-background), var(--motion-transition-border), var(--motion-transition-shadow);
}`,
  },

  // ── Transition all ───────────────────────────────────
  {
    name: 'transition-all',
    category: 'motion',
    pattern: /^u-transition-all$/,
    generate: className => `.${className} {
  transition: var(--motion-transition-color), var(--motion-transition-background), var(--motion-transition-border), var(--motion-transition-shadow), var(--motion-transition-transform), var(--motion-transition-opacity);
}`,
  },

  // ── Transition none ──────────────────────────────────
  {
    name: 'transition-none',
    category: 'motion',
    pattern: /^u-transition-none$/,
    generate: className => `.${className} {
  transition: none !important;
}`,
  },

  // ── Animation control ────────────────────────────────
  {
    name: 'animation-paused',
    category: 'motion',
    pattern: /^u-animation-paused$/,
    generate: className => `.${className} {
  animation-play-state: paused !important;
}`,
  },
  {
    name: 'animation-running',
    category: 'motion',
    pattern: /^u-animation-running$/,
    generate: className => `.${className} {
  animation-play-state: running !important;
}`,
  },
  {
    name: 'animation-none',
    category: 'motion',
    pattern: /^u-animation-none$/,
    generate: className => `.${className} {
  animation: none !important;
}`,
  },

  // ── Delay ────────────────────────────────────────────
  {
    name: 'delay',
    category: 'motion',
    pattern: new RegExp(`^u-delay-(${DELAY_LEVELS.join('|')})$`),
    generate: (className, match) => {
      const level = match[1];
      if (level === 'none') {
        return `.${className} {
  animation-delay: 0ms;
  transition-delay: 0ms;
}`;
      }
      return `.${className} {
  animation-delay: var(--motion-duration-${level});
  transition-delay: var(--motion-duration-${level});
}`;
    },
  },
];
