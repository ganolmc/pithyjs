/** @codex { "id": "pithy.pidl-catalog.radius-psychology", "title": "Radius Psychology Guidance", "category": "feature" } */

/**
 * Radius Psychology guidance — research-backed corner-radius rules,
 * injected into the AI system prompt so generated sites use a corner style that
 * fits the user's industry / use-case / mood.
 *
 * Corner radius is a fast, strong personality signal: sharp corners read
 * precise / serious / technical; gently rounded corners read friendly /
 * approachable / trustworthy; large "bubble" radii read playful / casual /
 * youthful. Maps onto the design system's radius presets (sharp / subtle /
 * rounded / bubble). Intentionally compact for the 0.1 release.
 */

export const RADIUS_PSYCHOLOGY_GUIDANCE = `
## Corner Radius Psychology (shape personality)

Corner radius is a quick, strong signal of brand personality. Sharp corners read
precise, serious, technical, authoritative; gently rounded corners read friendly,
approachable, trustworthy, modern; large/pill radii read playful, casual,
youthful. Pick the corner style that matches the brand.

### Radius preset → use-case
- sharp (0) → editorial, finance / legal / enterprise, luxury & high-fashion,
  technical / developer tools — precision and authority
- subtle (small) → professional & corporate, B2B SaaS, healthcare-adjacent —
  modern and neutral without being stiff
- rounded (default) → most consumer & marketing sites, healthcare, education,
  nonprofits — friendly, warm, trustworthy
- bubble (large / pill) → playful consumer apps, kids / family, food & lifestyle,
  creative / fun brands — casual and energetic

### Applying it
For a NEW page or site built from scratch, emit ONE \`theme.setPreset\` mutation
to set the corner style — exact shape:
\`{ "op": "theme.setPreset", "module": "radius", "value": "rounded" }\`
\`value\` MUST be one of: sharp, subtle, rounded, bubble. Do this only for new
builds, not for small content edits, and never when the user asks to keep the
current style.
`.trim();
