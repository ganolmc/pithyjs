/** @codex
{
  "id": "pithy.vite-plugin-design-system.exports",
  "title": "Design System Plugin Exports",
  "category": "plugin",
  "description": "Public entry point re-exporting the design system Vite plugin and its types.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

// Main plugin export
export { designSystemPlugin } from './plugin';

// Public types
export type { DesignSystemPluginOptions, GenerationResult } from './types';

// Virtual module ID (for documentation)
