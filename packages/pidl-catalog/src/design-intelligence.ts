/** @codex { "id": "pithy.pidl-catalog.design-intelligence", "title": "Design Intelligence Rules", "category": "feature" } */

/**
 * Design Intelligence rules — psychology-backed composition rules.
 *
 * These rules are injected into the AI system prompt to guide page generation.
 * They encode design psychology research (Halo Effect, Cognitive Fluency,
 * Peak-End Rule) and section composition constraints.
 */

export const DESIGN_INTELLIGENCE_RULES = `
## Design Intelligence Rules

### Halo Effect
- Use high-quality hero imagery and typography to create positive first impressions
- The first section sets the perceived quality for the entire page
- Pair professional imagery with clean, spacious layouts

### Cognitive Fluency
- Prefer familiar layouts (centered hero, grid features, closing CTA)
- Use clear visual hierarchy with consistent heading levels
- Limit choices: 3-5 feature cards, 2-3 pricing tiers, 1-2 CTAs per section

### Peak-End Rule
- End every page with a strong CTA section or compelling closing message
- The last section the user sees disproportionately affects their memory of the page
- Footer should reinforce trust (links, contact info, social proof)

### Section Composition Guidelines
- Hero: max 1 primary CTA + 1 secondary CTA. No more.
- Features grid: 3 or 6 items for visual balance. Avoid 4 (awkward 2x2).
- CTA sections: single focused action. Multiple CTAs dilute effectiveness.
- Contact: label + value pairs. Validate all URLs with isSafeHref().
`.trim();
