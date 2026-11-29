/** @codex { "id": "pithy.pidl-catalog.motion-psychology", "title": "Motion Psychology Guidance", "category": "feature" } */

/**
 * Motion Psychology guidance — research-backed motion rules,
 * injected into the AI system prompt so generated sites use a motion style
 * (transition speed + easing personality) that fits the user's industry /
 * use-case / mood.
 *
 * Motion conveys brand temperament: calm/slow reads premium, elegant, serious;
 * smooth reads polished, professional; snappy reads energetic, playful,
 * responsive; minimal reads fast, utilitarian, performance-first. Maps onto the
 * design system's motion presets (calm / smooth / snappy / minimal). Motion
 * always honors `prefers-reduced-motion` automatically. Intentionally compact
 * for the 0.1 release.
 */

export const MOTION_PSYCHOLOGY_GUIDANCE = `
## Motion Psychology (transition personality)

Motion sets brand temperament. Calm (slow, gentle) reads premium, elegant,
serious; smooth reads polished and professional; snappy (quick, lively) reads
energetic, playful, responsive; minimal (near-instant) reads fast, utilitarian,
performance-first. Pick the motion that matches the brand. (Motion automatically
respects \`prefers-reduced-motion\` — you don't need to handle that.)

### Motion preset → use-case
- calm → luxury, wellness/spa, editorial, high-end brands — unhurried, refined
- smooth (default) → most marketing sites, SaaS, healthcare, general business —
  polished and professional
- snappy → consumer apps, startups, playful/creative brands, e-commerce —
  energetic and responsive
- minimal → dashboards, productivity & enterprise tools, data-heavy or
  performance-critical UIs — fast and unobtrusive

### Applying it
For a NEW page or site built from scratch, emit ONE \`theme.setPreset\` mutation
to set the motion style — exact shape:
\`{ "op": "theme.setPreset", "module": "motion", "value": "smooth" }\`
\`value\` MUST be one of: calm, smooth, snappy, minimal. Do this only for new
builds, not for small content edits, and never when the user asks to keep the
current style.

(Motion intensity — a fine multiplier on the chosen preset — is available as an
editor refinement; you do not control it.)
`.trim();
