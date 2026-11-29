/** @codex { "id": "pithy.pidl-catalog.spacing-psychology", "title": "Spacing Psychology Guidance", "category": "feature" } */

/**
 * Spacing Psychology guidance — research-backed density/scale rules,
 * injected into the AI system prompt so generated sites use spacing that fits the
 * user's industry / use-case / mood.
 *
 * Whitespace carries meaning: generous spacing reads premium / calm / trustworthy
 * / modern; tight spacing reads value / utilitarian / information-rich. Crucially
 * this is **context-dependent** — the openness that makes a product feel premium
 * can make an information-heavy service feel incomplete (minimalist legal/finance
 * pages test LOWER on trust than denser ones). So density must match the use-case,
 * not default to "more space = better".
 *
 * Maps onto the design system's spacing presets — density (compact / comfortable
 * / spacious) and scale ratio (geometric / golden / moderate). Intentionally
 * compact for the 0.1 release.
 */

export const SPACING_PSYCHOLOGY_GUIDANCE = `
## Spacing Psychology (density & rhythm)

Whitespace is a signal, not just a gap. Generous spacing reads premium, calm,
sophisticated, modern, and trustworthy; tight spacing reads efficient,
utilitarian, value-oriented, and information-rich. Pick a density that matches
the user's use-case.

### IMPORTANT — the context paradox
More whitespace is NOT universally better. Open, airy layouts elevate products
and luxury/brand sites, but for information-dense or credibility-by-detail
use-cases (legal, finance, news/editorial, dashboards, comparison/data,
enterprise tools) too much whitespace reads as incomplete or unprofessional and
LOWERS trust. Match density to the job.

### Density → use-case
- spacious → luxury, fashion, beauty, premium products, portfolios, agencies,
  wellness/spa, photography, single-focus landing/hero pages
- comfortable (default) → most marketing sites, general business, SaaS,
  healthcare, education, nonprofits — the safe choice when unsure
- compact → dashboards & admin, data/comparison tables, news/editorial, legal /
  finance / professional services, enterprise & productivity tools

### Scale ratio (secondary — affects size contrast between spacing steps)
- geometric (2.0x) → bold, high-contrast rhythm — impactful, modern, marketing
- golden (1.618x) → balanced, harmonious — editorial, refined brands
- moderate (1.5x) → subtle, uniform steps — dense/utilitarian, content-heavy UIs

### Applying it
For a NEW page or site built from scratch, emit a \`theme.setSpacing\` mutation to
set the density (and optionally the scale) — exact shapes:
\`{ "op": "theme.setSpacing", "token": "--space-density", "value": "spacious" }\`
\`{ "op": "theme.setSpacing", "token": "--space-scale", "value": "geometric" }\`
\`--space-density\` value MUST be one of: compact, comfortable, spacious.
\`--space-scale\` value MUST be one of: geometric, golden, moderate.
Do this only for new builds, not for small content edits, and never when the user
asks to keep the current spacing.
`.trim();
