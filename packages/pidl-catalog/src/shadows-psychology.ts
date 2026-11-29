/** @codex { "id": "pithy.pidl-catalog.shadows-psychology", "title": "Shadows Psychology Guidance", "category": "feature" } */

/**
 * Shadows Psychology guidance — research-backed depth/elevation
 * rules, injected into the AI system prompt so generated sites use a shadow
 * style that fits the user's industry / use-case / mood.
 *
 * Shadow depth signals materiality and hierarchy: flat reads modern / minimal /
 * editorial; soft reads gentle / calm / approachable; elevated reads tactile /
 * app-like / clear-hierarchy; dramatic reads bold / energetic / attention-
 * grabbing. Maps onto the design system's shadow presets (flat / soft /
 * elevated / dramatic). Intentionally compact for the 0.1 release.
 */

export const SHADOWS_PSYCHOLOGY_GUIDANCE = `
## Shadow / Depth Psychology (elevation personality)

Shadow depth signals materiality and hierarchy. Flat (no shadows) reads modern,
minimal, editorial, content-first; soft reads gentle, calm, approachable;
elevated reads tactile, app-like, with clear visual hierarchy; dramatic reads
bold, energetic, attention-grabbing. Pick the depth that matches the brand.

### Shadow preset → use-case
- flat → editorial, news, minimalist & high-design brands, content-heavy sites,
  luxury (flatness can read refined) — clean and modern
- soft → healthcare, wellness, education, calm consumer brands — gentle depth
- elevated (default) → SaaS, dashboards, app-like products, most marketing
  sites — tactile and clearly layered
- dramatic → bold landing pages, events, entertainment, promotions — high-energy
  emphasis

### Applying it
For a NEW page or site built from scratch, emit ONE \`theme.setPreset\` mutation
to set the shadow depth — exact shape:
\`{ "op": "theme.setPreset", "module": "shadows", "value": "elevated" }\`
\`value\` MUST be one of: flat, soft, elevated, dramatic. Do this only for new
builds, not for small content edits, and never when the user asks to keep the
current style.

(Brand-tinted shadows — blending the primary hue into shadows for extra cohesion
— are available as an editor refinement; you do not control them.)
`.trim();
