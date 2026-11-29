/** @codex { "id": "pithy.pidl-catalog.borders-psychology", "title": "Borders Psychology Guidance", "category": "feature" } */

/**
 * Borders Psychology guidance — research-backed border-weight rules,
 * injected into the AI system prompt so generated sites use a border style that
 * fits the user's industry / use-case / mood.
 *
 * Border weight signals structure and definition: minimal/none reads airy,
 * modern, content-first; subtle reads gently defined; standard reads clear and
 * structured; strong reads bold, utilitarian, data-dense. Maps onto the design
 * system's border presets (minimal / subtle / standard / strong). Intentionally
 * compact for the 0.1 release.
 */

export const BORDERS_PSYCHOLOGY_GUIDANCE = `
## Border Psychology (structure & definition)

Border weight signals how structured vs. airy a UI feels. Minimal/none reads
modern, open, content-first; subtle reads gently defined and calm; standard reads
clear, organized, professional; strong reads bold, utilitarian, information-dense.
Pick the weight that matches the brand and how much structure the content needs.

### Border preset → use-case
- minimal → editorial, luxury, photography, minimalist & high-design brands —
  rely on whitespace, not lines
- subtle → most consumer & marketing sites, wellness, calm brands — light
  definition
- standard (default) → SaaS, business, forms-heavy or app-like products — clear,
  organized structure
- strong → dashboards, data tables, enterprise & admin tools — maximum
  delineation for dense information

### Applying it
For a NEW page or site built from scratch, emit ONE \`theme.setPreset\` mutation
to set the border weight — exact shape:
\`{ "op": "theme.setPreset", "module": "borders", "value": "subtle" }\`
\`value\` MUST be one of: minimal, subtle, standard, strong. Do this only for new
builds, not for small content edits, and never when the user asks to keep the
current style.
`.trim();
