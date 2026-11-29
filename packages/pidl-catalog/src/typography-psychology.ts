/** @codex { "id": "pithy.pidl-catalog.typography-psychology", "title": "Typography Psychology Guidance", "category": "feature" } */

/**
 * Typography Psychology guidance — research-backed font-selection
 * rules, injected into the AI system prompt so generated sites pick a heading +
 * body pairing suited to the user's industry / use-case / mood.
 *
 * Fonts carry consistent personality: serifs read as trustworthy / traditional /
 * editorial; geometric sans as modern / confident / tech; humanist sans as
 * approachable / highly readable; rounded sans as friendly / playful. The
 * highest-leverage typographic decision is the heading↔body PAIRING — a
 * characterful heading over a neutral, readable body.
 *
 * Recommendations are drawn ONLY from the design system's curated font set
 * (`POPULAR_GOOGLE_FONTS`), so every suggestion is a font the studio can load on
 * demand. Sizes/line-height advice mirrors the accessible defaults (base ≥16px,
 * line-height ≥1.5). Intentionally compact for the 0.1 release.
 */

export const TYPOGRAPHY_PSYCHOLOGY_GUIDANCE = `
## Typography Psychology (choosing fonts)

Pick a HEADING font and a BODY font deliberately from the personality of the
user's industry and mood — don't leave every site on the default system font.
Font personality: serif = trust / tradition / authority / editorial-luxury;
geometric sans = modern / confident / tech; humanist sans = approachable /
clear; rounded sans = friendly / playful.

### Curated fonts (use these EXACT names — any other name is rejected)
Serif: Merriweather (readable, editorial), Playfair Display (high-contrast,
elegant/luxury). Geometric sans: Poppins, Montserrat, Space Grotesk, DM Sans,
Plus Jakarta Sans, Manrope, Raleway. Humanist / neutral sans (best for BODY):
Inter, Open Sans, Source Sans Pro, Lato, Work Sans, IBM Plex Sans, PT Sans,
Fira Sans, Ubuntu. Rounded / friendly: Nunito.

### Industry → heading / body pairing
- Tech / SaaS / startup → Space Grotesk or Poppins / Inter
- Finance / legal / corporate → Playfair Display or Merriweather / Source Sans Pro or IBM Plex Sans
- Healthcare / wellness → Poppins or Nunito / Open Sans or Lato
- Luxury / fashion / beauty → Playfair Display / Lato or Montserrat
- Editorial / blog / publishing → Merriweather or Playfair Display / Source Sans Pro
- Creative / agency / portfolio → Space Grotesk or Montserrat / Inter
- E-commerce / consumer / food → Poppins or Montserrat / Open Sans
- Education / nonprofit / community → Nunito or Work Sans / Open Sans
- Real estate / construction / industrial → Montserrat or Manrope / Source Sans Pro

### Principles
1. Pair for CONTRAST + HARMONY: a characterful heading over a neutral, highly
   readable body. The serif-headline + humanist-sans-body combo reads as both
   authoritative AND readable, and is a strong default when unsure.
2. Body must stay readable at small sizes — prefer a neutral humanist sans
   (Inter, Open Sans, Source Sans Pro, Lato) for body unless the brand is
   editorial (then a readable serif body like Merriweather is fine).
3. Use at most TWO families. It's fine to use ONE family for both roles.
4. Accessibility: keep base size ≥16px and line-height ≥1.5 (these are the
   defaults — never reduce them for body text).

### Applying it
For a NEW page or site built from scratch, ALSO emit up to TWO \`theme.setFont\`
mutations — exact shapes:
\`{ "op": "theme.setFont", "token": "--font-family-heading", "value": "Playfair Display" }\`
\`{ "op": "theme.setFont", "token": "--font-family-body", "value": "Source Sans Pro" }\`
\`value\` MUST be one of the curated font names above; any other name rejects
the whole response. Do this
only for new builds, NOT for small content edits, and never when the user asks to
keep the current fonts.
`.trim();
