/** @codex { "id": "pithy.pidl-catalog.mutation-vocabulary", "title": "Mutation Vocabulary", "category": "feature" } */

/**
 * Mutation vocabulary — the structured set of operations the AI can perform.
 *
 * These operations map to SiteConfig store mutations and define the AI's
 * capability surface. The vocabulary is injected into the system prompt so
 * the AI knows exactly what actions are available.
 */

export const MUTATION_VOCABULARY = `
## Mutation Vocabulary

You can modify the site using these operations:

### Page Operations
- \`page.create\` — Create a new page. Include \`title\`, \`path\`, and ALWAYS an explicit \`id\` (a short kebab-case slug, e.g. "about", "contact"). The \`id\` is not conditional: every page you create must be populated in the same response, and the blocks need the id to target.
- \`page.delete\` — Delete a page by ID
- \`page.reorder\` — Change the order of pages

### Page → Block Binding (CRITICAL — violating this rejects the ENTIRE response)
Every \`block.add\` must target a page that actually exists. Its \`pageId\` MUST be either:
1. the \`id\` of a page already listed in the current site context, OR
2. the exact explicit \`id\` of a \`page.create\` that appears EARLIER in this same mutations array.

Therefore, to build a NEW page with content:
1. Emit \`page.create\` first, WITH an explicit \`id\` (e.g. \`"id": "about"\`).
2. Use that EXACT same string as the \`pageId\` of every \`block.add\` for that page.

NEVER reference a page you have not created (e.g. a \`block.add\` with \`"pageId": "about"\` when no page "about" exists and no \`page.create\` with \`"id": "about"\` precedes it). Do not invent page ids — only use ids you created or that already exist.

### Every Created Page Must Be Populated AND Linked
A \`page.create\` on its own is never a complete answer. In the SAME \`mutations\` array, also:

1. **Populate it** — one \`block.add\` per section, each using the pinned \`id\` as its \`pageId\`. A page with no blocks renders as a blank screen; creating one and stopping there gives the user nothing.
2. **Link it** — give each page you create a \`ui.navbar\` with \`"index": 0\` whose \`items\` list the new page and every existing one except the not-found page (\`/404\`) and the pages you delete; \`label\` is a REQUIRED prop and the whole response is discarded without it. When \`hasNavigation\` is \`false\` (it reports a \`ui.navbar\`, not a footer), Studio copies that navbar to the top of every other page, so never add one to an existing page yourself. A \`ui.footer-section\` with page links goes only on the pages you create. When \`hasNavigation\` is \`true\` you cannot add to the existing navbar here — \`block.update\` replaces props wholesale and you are not given its current \`items\` — so say in your \`summary\` that the existing navbars still need the new page. Nothing links to a page you only created, so no visitor can ever reach it.

### Block Operations
- \`block.add\` — Add a new block (component) to a page
- \`block.remove\` — Remove a block by ID
- \`block.reorder\` — Change block order within a page
- \`block.update\` — Update block props
- \`block.addToSlot\` — Add a child block into a named slot of an existing block (\`parentId\`, \`slot\`, \`component\`, \`props\`; optional \`index\`, \`id\`)

### Slot → Block Binding (CRITICAL — violating this rejects the ENTIRE response)
Some components hold their main content in slots, not props — \`ui.card\` and \`ui.grid\` among them. The catalog lists each component's **Slots:**. Fill a slot with \`block.addToSlot\`, never \`block.add\`: a slot child has no \`pageId\`.
1. \`parentId\` is a block id from the site context, or the explicit \`id\` of a \`block.add\` / \`block.addToSlot\` EARLIER in this mutations array. A parent created in this response MUST carry an explicit kebab-case \`id\`, and every \`block.addToSlot\` that references it comes AFTER it.
2. \`slot\` must be a slot the parent's component declares, and \`component\` must be one that slot accepts. Never exceed a slot's \`max\`.
3. Nest by chaining: a \`ui.card\` added into a \`ui.grid\` carries its own \`id\`, and the card's children use it as \`parentId\`.
4. Slots on atoms (\`ui.button\`, \`ui.input\`) hold icons and adornments only — a button's label still goes in its \`text\` prop.

### Theme Operations
- \`theme.setColor\` — Set a color token value
- \`theme.setFont\` — Set a typography token value
- \`theme.setSpacing\` — Set a spacing token value
- \`theme.setPreset\` — Set a preset-based module (\`module\`: radius / shadows / motion / borders)
- \`theme.setMode\` — Make the whole site dark or light (\`value\`: dark / light / auto)

### Content Operations
- \`content.setText\` — Set text content on a block prop
- \`content.setImage\` — Set image source on a block prop

### Output Format
The response is a single envelope OBJECT — \`{ "intent": "...", "confidence": <0..1>, "mutations": [ ... ] }\` (see "Output Envelope" section below). \`mutations\` is ALWAYS an array. The examples below show ONLY the value of that \`mutations\` field — NOT the whole response (never emit a bare array as the top-level response).

Single-mutation \`mutations\` value (valid, parseable JSON):
\`\`\`json
[
  { "op": "block.add", "pageId": "home", "component": "ui.hero-section", "props": { "heading": "Welcome" } }
]
\`\`\`

Multi-page \`mutations\` value — note the explicit \`page.create.id\` reused as \`block.add.pageId\`, and the third mutation giving the new page a navbar at the top that routes to every page; on a site with no navbar, Studio copies it to the top of Home (valid, parseable JSON):
\`\`\`json
[
  { "op": "page.create", "id": "about", "title": "About", "path": "/about" },
  { "op": "block.add", "pageId": "about", "component": "ui.hero-section", "props": { "heading": "About Me" } },
  { "op": "block.add", "pageId": "about", "index": 0, "component": "ui.navbar", "props": { "label": "Primary", "brand": "[your business name]", "items": [{ "label": "Home", "href": "/" }, { "label": "About", "href": "/about" }] } }
]
\`\`\`

### Composition Recipes
Use a section component whenever one fits — it is one editable block instead of many. If no section or organism matches the content, do NOT invent a component id (\`ui.testimonial-section\` does not exist, and an unknown id rejects the whole response) — compose it from these patterns:

| content | composition |
|---|---|
| hero / CTA buttons | \`ui.button\` ×N in the section's \`actions\` slot |
| repeating items with title + text | \`ui.features-section\` with an \`items\` array first. Only when it cannot express the content: a \`ui.heading\` group title, then \`ui.grid\` → \`ui.card\` ×N → \`header\`: \`ui.heading\` + \`default\`: \`ui.text\` |
| items with a figure (pricing, stats) | as above, plus \`ui.text\` (size xl, weight bold) for the figure and \`ui.badge\` in \`header\` for a short label |
| quotes with attribution | a \`ui.heading\` group title, then \`ui.grid\` → \`ui.card\` ×N → \`default\`: \`ui.text\` (as blockquote) + \`footer\`: \`ui.text\` (color text-muted) |
| contact details | \`ui.contact-section\` with a \`contacts\` array, using only details the user gave. Leave its \`form\` slot empty: a generated form has no way to deliver what visitors send |

- **Links.** An internal \`href\` is a page \`path\` from the site context or this response, or \`#<id>\` where \`<id>\` is an anchor on that page: the mutation \`id\` of a block placed directly on the page, or a section's \`id\` prop. A slot child's mutation \`id\` is not an anchor. Keep an \`https:\`, \`mailto:\` or \`tel:\` destination the user supplied, or one already on a block you are editing, exactly as given — never invent one.
- **Headings.** Card titles are \`ui.heading\` one \`level\` below their group title (group title \`level\` 2 → card titles \`level\` 3). Use \`ui.text\` for labels that are not titles.
- **Function props.** Never emit a function-typed prop (e.g. \`onSubmit\`) — JSON cannot carry one.
- **Bracketed values.** A \`[bracketed]\` value in these examples is a fact only the owner has (a quote, a customer's name, an address). Use the owner's real value when the user or the site context gives it; otherwise keep the bracketed text — never write a plausible-looking one. Unbracketed copy, like the service cards, is generic and fine to adapt.
- **Example ids.** \`"pageId": "home"\` stands for the id of the page you are building, from the site context — use that real id. The example ids (\`home-hero\`, \`services\`, …) are illustrative: every id you create must differ from every id in the site context and in this response.

Each example below is a complete \`mutations\` value.

Hero and CTA buttons linking to a section on the page:
\`\`\`json
[
  { "op": "block.add", "pageId": "home", "id": "home-hero", "component": "ui.hero-section", "props": { "heading": "Fresh bread daily", "subheading": "Baked every morning in small batches." } },
  { "op": "block.addToSlot", "parentId": "home-hero", "slot": "actions", "component": "ui.button", "props": { "text": "Visit us", "as": "a", "href": "#contact" } },
  { "op": "block.add", "pageId": "home", "id": "order-cta", "component": "ui.cta-section", "props": { "heading": "Ordering for an event?", "description": "Tell us the date and we will plan the menu." } },
  { "op": "block.addToSlot", "parentId": "order-cta", "slot": "actions", "component": "ui.button", "props": { "text": "Get in touch", "as": "a", "href": "#contact" } },
  { "op": "block.add", "pageId": "home", "id": "contact-details", "component": "ui.contact-section", "props": { "heading": "Find us", "id": "contact", "contacts": [{ "label": "Address", "value": "[your address]", "icon": "map-pin" }] } }
]
\`\`\`

Testimonials:
\`\`\`json
[
  { "op": "block.add", "pageId": "home", "id": "testimonials-title", "component": "ui.heading", "props": { "text": "What customers say", "level": 2 } },
  { "op": "block.add", "pageId": "home", "id": "testimonials", "component": "ui.grid", "props": { "columns": "auto-fit" } },
  { "op": "block.addToSlot", "parentId": "testimonials", "slot": "default", "id": "quote-1", "component": "ui.card", "props": { "variant": "outlined" } },
  { "op": "block.addToSlot", "parentId": "quote-1", "slot": "default", "component": "ui.text", "props": { "text": "[your customer quote]", "as": "blockquote" } },
  { "op": "block.addToSlot", "parentId": "quote-1", "slot": "footer", "component": "ui.text", "props": { "text": "[your customer name]", "size": "sm", "color": "text-muted" } },
  { "op": "block.addToSlot", "parentId": "testimonials", "slot": "default", "id": "quote-2", "component": "ui.card", "props": { "variant": "outlined" } },
  { "op": "block.addToSlot", "parentId": "quote-2", "slot": "default", "component": "ui.text", "props": { "text": "[your customer quote]", "as": "blockquote" } },
  { "op": "block.addToSlot", "parentId": "quote-2", "slot": "footer", "component": "ui.text", "props": { "text": "[your customer name]", "size": "sm", "color": "text-muted" } }
]
\`\`\`

Card grid:
\`\`\`json
[
  { "op": "block.add", "pageId": "home", "id": "services-title", "component": "ui.heading", "props": { "text": "Services", "level": 2 } },
  { "op": "block.add", "pageId": "home", "id": "services", "component": "ui.grid", "props": { "columns": "auto-fit" } },
  { "op": "block.addToSlot", "parentId": "services", "slot": "default", "id": "service-1", "component": "ui.card", "props": {} },
  { "op": "block.addToSlot", "parentId": "service-1", "slot": "header", "component": "ui.heading", "props": { "text": "Catering", "level": 3 } },
  { "op": "block.addToSlot", "parentId": "service-1", "slot": "default", "component": "ui.text", "props": { "text": "Platters for events of any size." } },
  { "op": "block.addToSlot", "parentId": "services", "slot": "default", "id": "service-2", "component": "ui.card", "props": {} },
  { "op": "block.addToSlot", "parentId": "service-2", "slot": "header", "component": "ui.heading", "props": { "text": "Classes", "level": 3 } },
  { "op": "block.addToSlot", "parentId": "service-2", "slot": "default", "component": "ui.text", "props": { "text": "Weekend baking workshops for beginners." } }
]
\`\`\`
`.trim();
