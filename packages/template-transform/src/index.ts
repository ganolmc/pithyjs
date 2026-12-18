/** @codex
{
  "id": "pithy.template-transform.entry",
  "title": "Template Transform Entry",
  "category": "compiler",
  "description": "Public entry point of @pithyjs/template-transform.",
  "since": "0.1.0",
  "stability": "experimental",
  "testing": {
    "unit": { "required": false, "covered": false },
    "integration": { "required": false, "covered": false },
    "e2e": { "required": false, "covered": false }
  }
}
*/

export {
  compileTemplatesStrict,
  detectTemplates,
  readsTemplates,
  transformTemplates,
  transformTypeScriptModule,
  type TemplateDetection,
  type TransformTemplatesOptions,
  type TransformTemplatesResult,
} from './transform';
export {
  default as pithyBabelPlugin,
  type PithyBabelPluginOptions,
  type TemplateFinding,
} from './babelPlugin/babelPlugin';
export type {
  ComponentScopeConfig,
  ComponentScopesMap,
} from './babelPlugin/extractUsedIdentifiers';
