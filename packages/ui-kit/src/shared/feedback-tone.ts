/** @codex
{
  "id": "pithy.ui-kit.feedback-tone",
  "title": "Feedback Tone Foundation",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Canonical "feedback tone" vocabulary shared by status-driven components
 * (Callout, Toast, and future Alert/Banner/InlineMessage/…). One tone drives an
 * accent color, an icon glyph, and a screen-reader severity label — defined
 * ONCE here so every component speaks the same vocabulary and stays visually and
 * semantically consistent.
 *
 * Components support whichever subset they need and narrow the type accordingly:
 * - Callout: `info | tip | warning | danger` (docs asides; `tip` = a suggestion)
 * - Toast:   `info | success | warning | danger` (transient status)
 *
 * The matching CSS lives in `shared/_feedback-tone.scss` (accent switching +
 * tinting mixins); keep the two in sync.
 */

/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"Tone","stability":"experimental","signature":"type Tone = 'info' | 'success' | 'tip' | 'warning' | 'danger'"} */
export type Tone = 'info' | 'success' | 'tip' | 'warning' | 'danger';

/** All canonical tones, in severity-ish order. */
export const TONES: readonly Tone[] = [
  'info',
  'success',
  'tip',
  'warning',
  'danger',
];

/**
 * Tone → design-system semantic color token name (the accent). `tip` reuses the
 * success green — it's a positive/suggestion tone distinguished from `success`
 * by its icon and label, not its hue. Consumed by the SCSS `tone-accents` mixin;
 * exposed here for any JS that needs the token name.
 */
/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"TONE_COLOR","stability":"experimental","signature":"Readonly<Record<Tone, string>>"} */
export const TONE_COLOR: Readonly<Record<Tone, string>> = {
  info: '--color-info',
  success: '--color-success',
  tip: '--color-success',
  warning: '--color-warning',
  danger: '--color-danger',
};

/**
 * Tone → built-in icon glyph name (resolved via the `Icon` component's fallback
 * registry, so no host sprite setup is needed). Each tone has a distinct glyph
 * *shape* so tone is never conveyed by color alone (WCAG 1.4.1): triangle for
 * `warning`, octagon for `danger`, circle-info / lightbulb / check for the rest.
 */
/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"TONE_ICON","stability":"experimental","signature":"Readonly<Record<Tone, string>>"} */
export const TONE_ICON: Readonly<Record<Tone, string>> = {
  info: 'info',
  success: 'check',
  tip: 'tip',
  warning: 'alert',
  danger: 'octagon-alert',
};

/**
 * Tone → visually-hidden severity label spoken before the message, so the tone
 * reaches assistive tech as text (the icons are decorative). Components render
 * this inside their live region / before the body.
 */
/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"TONE_LABEL","stability":"experimental","signature":"Readonly<Record<Tone, string>>"} */
export const TONE_LABEL: Readonly<Record<Tone, string>> = {
  info: 'Information',
  success: 'Success',
  tip: 'Tip',
  warning: 'Warning',
  danger: 'Danger',
};

/**
 * Deprecated tone spellings still accepted, mapped to their canonical name.
 * `Callout` shipped `warn` before the vocabulary was unified, and persisted
 * site-builder documents / app code still carry it — so it is normalised here
 * (in production too, not just DEV) rather than silently falling back to `info`
 * and losing the caution semantics.
 */
/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"TONE_ALIASES","stability":"experimental","signature":"Readonly<Record<string, Tone>>"} */
export const TONE_ALIASES: Readonly<Record<string, Tone>> = {
  warn: 'warning',
};

/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"ResolveToneOptions","stability":"experimental","signature":"interface ResolveToneOptions<T extends Tone>"} */
export interface ResolveToneOptions<T extends Tone = Tone> {
  /** The tones the calling component supports (default: every {@link Tone}). */
  valid?: readonly T[];
  /** Returned when the value is not supported (default: `"info"`). */
  fallback?: T;
  /**
   * Component label for DEV diagnostics, e.g. `"<Callout>"`. Omit to stay
   * silent.
   */
  component?: string;
  /**
   * What the component calls this prop, so the DEV message matches its public
   * API (Toast exposes it as `variant`). Default `"tone"`.
   */
  noun?: string;
}

/**
 * Narrow an untrusted value to a supported {@link Tone}: resolves deprecated
 * aliases, restricts to the component's subset, and falls back with a DEV
 * warning. The single place tone validation lives — components must not
 * re-implement the includes/fallback/warn dance.
 *
 * @param tone - the value to validate
 * @param options - see {@link ResolveToneOptions}
 */
/** @codexApi {"parent":"pithy.ui-kit.feedback-tone","name":"resolveTone","stability":"experimental","signature":"<T extends Tone>(tone: unknown, options?: ResolveToneOptions<T>) => T"} */
export function resolveTone<T extends Tone = Tone>(
  tone: unknown,
  options: ResolveToneOptions<T> = {}
): T {
  const {
    valid = TONES as readonly T[],
    fallback = 'info' as T,
    component,
    noun = 'tone',
  } = options;

  const aliased = TONE_ALIASES[tone as string];
  const canonical = (aliased ?? tone) as T;

  if (valid.includes(canonical)) {
    if (import.meta.env?.DEV && aliased && component) {
      console.warn(
        `${component} ${noun} "${String(tone)}" is deprecated — use "${canonical}".`
      );
    }
    return canonical;
  }

  if (import.meta.env?.DEV && component) {
    console.warn(
      `${component} Invalid ${noun}: "${String(tone)}". Expected one of: ${valid.join(
        ', '
      )}. Falling back to "${fallback}".`
    );
  }
  return fallback;
}
