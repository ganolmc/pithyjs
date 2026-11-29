# Design Tokens - Single Source of Truth

## 📝 The Source: `tokens.json`

All design token values are defined in **ONE place**:

```
packages/design-system/src/typography/tokens.json
```

This JSON file is the **single source of truth**. Both TypeScript and SCSS files are **auto-generated** from it.

## How It Works

1. **Edit** `tokens.json` (the only file you need to edit)
2. **Run** `pnpm generate:tokens` (or just `pnpm build`)
3. **Auto-generates** (via `src/typography/scripts/generate-tokens.mjs`):
   - `design-tokens.ts` (TypeScript constants)
   - `_design-tokens.scss` (SCSS variables + helper functions)

## Making Changes

### ✅ Correct: Edit JSON
```json
// src/typography/tokens.json
{
  "spacing": {
    "md": { "value": "1.5rem", "comment": "24px" }
  }
}
```

Then run:
```bash
pnpm generate:tokens
```

### ❌ Wrong: Edit Generated Files
DO NOT edit `design-tokens.ts` or `_design-tokens.scss` directly!
They have warnings at the top and will be overwritten.

## Usage

### TypeScript
```typescript
import { SPACING_TOKENS } from '@pithyjs/design-system';
const padding = SPACING_TOKENS.md; // '1.5rem'
```

### SCSS
```scss
@import '@pithyjs/design-system/src/typography/styles/design-tokens';
.my-component {
  padding: spacing(md); // var(--spacing-md, 1.5rem)
}
```
