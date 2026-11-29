/** @codex
{
  "id": "pithy.vite-plugin-icons.exports",
  "title": "Vite Icons Plugin Entry",
  "category": "plugin",
  "description": "Public entry point re-exporting the icon sprite Vite plugin and its types.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

export { pithyIcons } from './plugin';
export type { PithyIconsOptions } from './types';
