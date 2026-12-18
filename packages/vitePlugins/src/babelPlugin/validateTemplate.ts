/** @codex { "id": "pithy.babel.validate-template", "title": "Template Validation", "category": "compiler", "risk": "medium" } */

import {
  detectTemplates,
  pithyBabelPlugin,
  transformTypeScriptModule,
  type ComponentScopesMap,
  type TemplateFinding,
} from '@pithyjs/template-transform';
import { compilePithyModule } from '../pithyPlugin/plugin';

const UNNAMED = 'module.ts';

/** @codexApi {"parent":"pithy.babel.validate-template","name":"ValidateTemplateOptions","stability":"experimental","signature":"interface ValidateTemplateOptions"} */
export interface ValidateTemplateOptions {
  /** The module's path or id. Without it the module is read as `.ts` and findings carry no location. */
  filename?: string;
  /**
   * The map `htmlTransformPlugin` is given. Pass ui-kit's `componentScopes`
   * for an app's findings: without it `<For>`'s loop names read as unbound.
   */
  componentScopes?: ComponentScopesMap;
  /** For a `.pithy` file, esbuild's tsconfig as JSON, in place of the `tsconfig.json` above `filename`. */
  tsconfigRaw?: string;
}

/**
 * The component-attribute findings the Vite plugin warns about, for one module,
 * without building it.
 *
 * Runs the steps the plugin chain runs: a `.pithy` file is compiled and
 * transpiled as `pithyPlugin` does, then the plugin's own Babel pass checks it.
 * A finding's `message`, `line` and `column` are those the dev server and the
 * build print; for a `.pithy` file they refer to the compiled module. Like the
 * chain, it checks `.ts` and `.pithy` files only, skips a module with no `html`
 * template, and returns `[]` for both.
 *
 * @param code - A `.ts` module using `html` templates, or a `.pithy` file.
 * @param options - The filename and the component scopes.
 * @returns One finding per attribute, in source order; empty when all is well.
 * @throws The parser's error when a module the transform reads does not parse,
 *   as the build would.
 */
/** @codexApi {"parent":"pithy.babel.validate-template","name":"validateTemplate","stability":"experimental","signature":"(code: string, options?: ValidateTemplateOptions) => Promise<TemplateFinding[]>"} */
export async function validateTemplate(
  code: string,
  options: ValidateTemplateOptions = {}
): Promise<TemplateFinding[]> {
  const id = options.filename;
  const filename = id?.split(/[?#]/, 1)[0] ?? UNNAMED;
  const isPithy = filename.endsWith('.pithy');
  if (!isPithy && !filename.endsWith('.ts')) return [];

  const source = isPithy
    ? (await compilePithyModule(code, id ?? filename, options.tsconfigRaw)).code
    : code;
  // The Vite pass skips an unknown module it cannot parse either.
  if (detectTemplates(source, filename) !== 'yes') return [];
  const findings: TemplateFinding[] = [];
  transformTypeScriptModule(source, {
    filename,
    plugins: [
      () =>
        pithyBabelPlugin({
          filename,
          componentScopes: options.componentScopes,
          onFinding: finding => findings.push(finding),
        }),
    ],
    configFile: false,
    babelrc: false,
    code: false,
  });
  if (id !== undefined) return findings;
  return findings.map(f => {
    const at = f.message.lastIndexOf(` (${UNNAMED}`);
    return {
      ...f,
      file: null,
      message: at < 0 ? f.message : f.message.slice(0, at),
    };
  });
}
