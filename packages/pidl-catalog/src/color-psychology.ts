/** @codex { "id": "pithy.pidl-catalog.color-psychology", "title": "Color Psychology Guidance", "category": "feature" } */

/**
 * Color Psychology guidance — research-backed color selection rules.
 *
 * Injected into the AI system prompt so the model chooses a brand `--color-primary`
 * (OKLCH) suited to the user's industry / use-case / mood, instead of defaulting
 * to blue. The design system re-derives the ENTIRE palette (surfaces, text,
 * borders, statuses, tints) from that single seed, so a well-chosen primary is
 * the highest-leverage decision the AI makes about a site's look.
 *
 * Hue values are OKLCH degrees; lightness/chroma ranges are tuned so the derived
 * palette stays accessible in BOTH light and dark mode. This is intentionally
 * compact for the 0.1 release — a heuristic the model applies, not an exhaustive
 * taxonomy.
 */

export const COLOR_PSYCHOLOGY_GUIDANCE = `
## Color Psychology (choosing the brand primary)

When building a site from scratch, choose \`--color-primary\` deliberately from the
psychology of the user's industry and mood — never leave it on the default blue.
Colors carry consistent emotional associations: blue = trust/calm, green =
growth/health, red = energy/appetite, purple = creativity/luxury, orange/yellow =
warmth/optimism, pink = warmth/approachability, near-neutral = premium/minimal.

### Industry → hue (OKLCH degrees)
- Healthcare / wellness / medical → calm blue (250), healing teal (195), or balanced green (150)
- Finance / banking / legal / insurance → deep trust blue (255–265), or low-chroma slate
- Tech / SaaS / startup → confident blue (255) or electric indigo/violet (280)
- Food / restaurant / coffee → appetite red (28), warm orange (55), or earthy brown (low-chroma 60)
- Eco / sustainability / outdoors / agriculture → natural green (145) or earthy olive (110)
- Beauty / fashion / lifestyle → magenta-pink (350) or soft violet (300)
- Education / nonprofit / community → friendly blue (250), optimistic teal (190), or warm orange (60)
- Luxury / premium → very low-chroma near-neutral, deep violet (300), with optional gold accent (85)
- Creative / entertainment / media → vivid violet (290) or energetic magenta (330)
- Real estate / construction / industrial → dependable blue (250) or strong slate, optional amber (70)
- Playful / kids → cheerful yellow (95) or friendly coral (30)

### Tuning lightness & chroma to personality
- Bold / energetic / youthful → higher chroma (0.16–0.22), lightness 60–70%
- Professional / trustworthy / calm → moderate chroma (0.08–0.14), lightness 50–60%
- Luxury / premium / minimal → low chroma (0.02–0.06), lightness 38–52%
- Friendly / approachable → warm hue, lightness 64–72%

### Selection strategy
1. Infer the industry AND the mood from the user's prompt (e.g. "modern coffee shop" → food + warm/inviting).
2. Pick a hue from the matching industry band above.
3. Set lightness & chroma from the brand personality.
4. Keep lightness roughly 45–70% so the design system can derive accessible contrast in BOTH light and dark mode.
5. Pick blue ONLY when it genuinely fits (trust-critical finance/health/tech) — otherwise differentiate.

Apply your choice as the single \`theme.setColor\` \`--color-primary\` mutation
described in the Output Envelope; the whole palette is derived from it.
`.trim();
