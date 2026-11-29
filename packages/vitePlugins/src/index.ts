/** @codex
{
  "id": "pithy.vite-plugin",
  "title": "Vite Plugin Entry",
  "category": "plugin",
  "description": "Public entry point re-exporting all PithyJS Vite plugins.",
  "since": "0.0.1",
  "stability": "stable",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": true, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

/**
 * @pithyjs/vite-plugin
 *
 * Vite plugins for the PithyJS framework.
 *
 * @module @pithyjs/vite-plugin
 */

// Main .pithy file transform plugin
export { pithyPlugin } from './pithyPlugin/plugin';

// HTML template transform plugin (for html`` tagged templates)
export {
  htmlTransformPlugin,
  type HtmlTransformPluginOptions,
} from './htmlTransform/htmlTransform';
export type {
  ComponentScopesMap,
  ComponentScopeConfig,
} from './babelPlugin/extractUsedIdentifiers';

// The plugin's component-attribute checks, callable without a build
export {
  validateTemplate,
  type ValidateTemplateOptions,
} from './babelPlugin/validateTemplate';
export type { TemplateFinding } from './babelPlugin/babelPlugin';

// Build optimization plugin (chunk naming, vendor splitting)
export { pithyBuild } from './buildPlugin/plugin';

// Router plugin (file-based routing)
export {
  pithyRouter,
  type PithyRouterPluginOptions,
} from './routerPlugin/plugin';

// Design system CSS tree-shaking plugin
export {
  designSystemPlugin,
  type DesignSystemPluginOptions,
} from './designSystemPlugin';

// SSR dev server plugin
export { pithySSR, type PithySSRPluginOptions } from './ssrPlugin/plugin';

// Icon sprite generation plugin
export { pithyIcons, type PithyIconsOptions } from './iconsPlugin';
