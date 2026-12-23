/** @codex
{
  "id": "pithy.template-transform",
  "title": "Template Transform",
  "category": "compiler",
  "description": "Babel pass that compiles html`…` tagged templates and literal html() calls in a TypeScript module, shared by htmlTransformPlugin and package builds.",
  "since": "0.1.0",
  "stability": "experimental",
  "risk": "high",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "transform.test.ts" },
    "integration": { "required": true, "covered": true },
    "e2e": { "required": false, "covered": false }
  }
}
*/

import * as babel from '@babel/core';
import pithyBabelPlugin, {
  referencesCoreHtml,
} from './babelPlugin/babelPlugin';
import type { ComponentScopesMap } from './babelPlugin/extractUsedIdentifiers';

// Each alternative starts on a different character, so a failed match
// backtracks in linear time.
const COMMENT = String.raw`\/\*(?:[^*]|\*(?!\/))*\*\/|\/\/[^\n]*\n`;
const GAP = `(?:\\s|${COMMENT})*`;
const LIST = String.raw`(?:${COMMENT}|[^}/]|\/(?![*/]))*`;
const CORE_NAMED_IMPORT = new RegExp(
  String.raw`\bimport${GAP}(?:[\w$]+${GAP},${GAP})?\{(${LIST})\}${GAP}from${GAP}['"]@pithyjs\/core['"]`,
  'g'
);
const CORE_NAMESPACE_IMPORT = new RegExp(
  String.raw`\bimport${GAP}\*${GAP}as${GAP}[\w$]+${GAP}from${GAP}['"]@pithyjs\/core['"]`
);
const LOADS_CORE = new RegExp(
  String.raw`\b(?:import|require)${GAP}\(${GAP}(['"\`])@pithyjs\/core\1`
);
// `.html`, `['html']`, or `html` destructured.
const READS_HTML = new RegExp(
  String.raw`\.${GAP}html\b|\[${GAP}['"]html['"]${GAP}\]|[{,]${GAP}['"]?html['"]?${GAP}[,}=:]`
);
// Only a parse can tie the read to the core module.
const mayReadCoreHtml = (code: string): boolean =>
  (CORE_NAMESPACE_IMPORT.test(code) || LOADS_CORE.test(code)) &&
  READS_HTML.test(code);
const importsCoreHtml = (code: string): boolean => {
  for (const [, names] of code.matchAll(CORE_NAMED_IMPORT)) {
    if (/\bhtml\b/.test(names.replace(new RegExp(COMMENT, 'g'), ' ')))
      return true;
  }
  return false;
};

/**
 * Whether the template transform may read `code`: it holds an `html` tagged
 * template, imports `html` (an alias included) from `@pithyjs/core`, or may
 * read `html` off a namespace import, `import()` or `require()` of it.
 * Any other module skips Babel, so syntax only esbuild handles still builds.
 *
 * @param code - The module source.
 * @returns `true` when the transform parses it.
 */
/** @codexApi {"parent":"pithy.template-transform","name":"readsTemplates","stability":"experimental","signature":"(code: string) => boolean"} */
export function readsTemplates(code: string): boolean {
  return holdsTemplate(code) || mayReadCoreHtml(code);
}

const holdsTemplate = (code: string): boolean =>
  code.includes('html`') ||
  /\bhtml\s*(?:!|\s+as\s+[\w.]+)?[\s)]*`/.test(code) ||
  importsCoreHtml(code);

const DECORATOR_DIALECTS: babel.ParserOptions['plugins'][] = [
  [
    'typescript',
    'decorators-legacy',
    'decoratorAutoAccessors',
    'explicitResourceManagement',
  ],
  [
    'typescript',
    ['decorators', {}],
    'decoratorAutoAccessors',
    'explicitResourceManagement',
  ],
];

const dropTypeOnlyImportEquals = (): babel.PluginObj => ({
  visitor: {
    TSImportEqualsDeclaration(path) {
      if (path.node.importKind === 'type') path.remove();
    },
  },
});

/** @codexApi {"parent":"pithy.template-transform","name":"TemplateDetection","stability":"experimental","signature":"type TemplateDetection = 'yes' | 'no' | 'unknown'"} */
export type TemplateDetection = 'yes' | 'no' | 'unknown';

/**
 * Whether the template transform has work in `code`. A module that only loads
 * core is parsed, with Babel config ignored, to tie an `html` read to core;
 * `'unknown'` means that parse failed.
 *
 * @param code - The module source.
 * @param id - Its path.
 * @returns `'yes'`, `'no'`, or `'unknown'`.
 */
/** @codexApi {"parent":"pithy.template-transform","name":"detectTemplates","stability":"experimental","signature":"(code: string, id: string) => TemplateDetection"} */
export function detectTemplates(code: string, id: string): TemplateDetection {
  if (holdsTemplate(code)) return 'yes';
  if (!mayReadCoreHtml(code)) return 'no';
  const ast = parseModule(code, id, false);
  if (!ast) return 'unknown';
  return referencesCoreHtml(ast) ? 'yes' : 'no';
}

// `null` when no decorator dialect parses it, or Babel config ignores it.
function parseModule(
  code: string,
  id: string,
  babelrc: boolean
): babel.types.File | null {
  for (const plugins of DECORATOR_DIALECTS) {
    try {
      return babel.parseSync(code, {
        filename: id,
        configFile: false,
        babelrc,
        parserOpts: {
          sourceType: 'module',
          plugins: [...(plugins ?? [])],
          createParenthesizedExpressions: true,
        },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'BABEL_PARSE_ERROR') throw err;
    }
  }
  return null;
}

const parsedTo = (err: unknown): number => (err as { pos?: number }).pos ?? -1;

/**
 * Runs Babel over a TypeScript module, trying legacy then standard decorators
 * and throwing the parse error that got furthest.
 *
 * @param code - The module source.
 * @param options - Babel options; `parserOpts` is set here.
 * @returns Babel's result.
 */
/** @codexApi {"parent":"pithy.template-transform","name":"transformTypeScriptModule","stability":"experimental","signature":"(code: string, options: Omit<babel.TransformOptions, 'parserOpts'>) => babel.BabelFileResult | null"} */
export function transformTypeScriptModule(
  code: string,
  options: Omit<babel.TransformOptions, 'parserOpts'>
): babel.BabelFileResult | null {
  let parseError: unknown;
  for (const plugins of DECORATOR_DIALECTS) {
    try {
      return babel.transformSync(code, {
        ...options,
        plugins: [dropTypeOnlyImportEquals, ...(options.plugins ?? [])],
        parserOpts: {
          sourceType: 'module',
          // A config plugin's manipulateOptions pushes onto this list.
          plugins: [...(plugins ?? [])],
          createParenthesizedExpressions: true,
        },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'BABEL_PARSE_ERROR') throw err;
      if (parseError === undefined || parsedTo(err) > parsedTo(parseError))
        parseError = err;
    }
  }
  throw parseError;
}

/** @codexApi {"parent":"pithy.template-transform","name":"TransformTemplatesOptions","stability":"experimental","signature":"interface TransformTemplatesOptions"} */
export interface TransformTemplatesOptions {
  /** Map of component names to variables they inject into children's scope. */
  componentScopes?: ComponentScopesMap;
  /** Compile templates ahead of time. `false` only injects each tagged template's context, for the runtime compiler. Default: false. */
  aot?: boolean;
  /** Throw if any template falls back to the runtime compiler. Default: false. */
  strictAot?: boolean;
  /** Emit a source map. Default: true. */
  sourceMaps?: boolean;
  /**
   * Guard DEV-only code with `import.meta.env?.DEV` so the output runs in
   * native Node. Leave off for a module Vite builds. Default: false.
   */
  nodeSafeDevGuard?: boolean;
}

/** @codexApi {"parent":"pithy.template-transform","name":"TransformTemplatesResult","stability":"experimental","signature":"interface TransformTemplatesResult"} */
export interface TransformTemplatesResult {
  code: string;
  map: babel.BabelFileResult['map'] | null;
  /** How many templates were compiled to factories. */
  factories: number;
}

/**
 * Compiles the `html` templates in one TypeScript module: `html\`…\`` tagged
 * templates and literal `html(template, context)` calls. The output is still
 * TypeScript. `htmlTransformPlugin` runs this on every `.ts` and compiled
 * `.pithy` module.
 *
 * @param code - The module source.
 * @param id - Its path; it seeds the scope ids and is named in warnings.
 * @param options - AOT, strictness, component scopes and source maps.
 * @returns The transformed module, or `null` when it holds no template.
 */
/** @codexApi {"parent":"pithy.template-transform","name":"transformTemplates","stability":"experimental","signature":"(code: string, id: string, options?: TransformTemplatesOptions) => TransformTemplatesResult | null"} */
export function transformTemplates(
  code: string,
  id: string,
  options: TransformTemplatesOptions = {}
): TransformTemplatesResult | null {
  return transform(code, id, options, true);
}

function transform(
  code: string,
  id: string,
  options: TransformTemplatesOptions,
  babelrc: boolean
): TransformTemplatesResult | null {
  const detected = detectTemplates(code, id);
  if (detected === 'no') return null;
  if (detected === 'unknown' && babelrc) {
    // Only configured syntax can confirm the read. Without it the module is
    // left to esbuild, as before; the strict wrapper reports the parse error.
    const ast = parseModule(code, id, true);
    if (!ast || !referencesCoreHtml(ast)) return null;
  }
  const result = transformTypeScriptModule(code, {
    filename: id,
    plugins: [
      () =>
        pithyBabelPlugin({
          componentScopes: options.componentScopes,
          aot: options.aot ?? false,
          strictAot: options.strictAot,
          nodeSafeDevGuard: options.nodeSafeDevGuard,
          filename: id,
        }),
    ],
    configFile: false,
    // A `.babelrc` or `.babelignore` beside the file must not skip the strict pass.
    ...(babelrc ? {} : { babelrc: false }),
    sourceMaps: options.sourceMaps ?? true,
  });
  // Babel returns null for a file its config ignores.
  if (result === null && options.strictAot) {
    throw new Error(
      `[pithy:aot:jit-fallback] Babel config ignores ${id}, so its templates were not compiled.`
    );
  }
  return {
    code: result?.code ?? code,
    map: result?.map ?? null,
    factories:
      (result?.metadata as { pithyFactories?: number } | undefined)
        ?.pithyFactories ?? 0,
  };
}

/**
 * {@link transformTemplates} for a package build: always AOT, throws on any
 * template that would need the runtime compiler, guards DEV-only code so the
 * output also runs in native Node, and ignores any file-relative Babel config.
 *
 * @param code - The module source.
 * @param id - Its path.
 * @param options - Component scopes and source maps.
 * @returns The transformed module, or `null` when it holds no template.
 */
/** @codexApi {"parent":"pithy.template-transform","name":"compileTemplatesStrict","stability":"experimental","signature":"(code: string, id: string, options?: Pick<TransformTemplatesOptions, 'componentScopes' | 'sourceMaps'>) => TransformTemplatesResult | null"} */
export function compileTemplatesStrict(
  code: string,
  id: string,
  options: Pick<
    TransformTemplatesOptions,
    'componentScopes' | 'sourceMaps'
  > = {}
): TransformTemplatesResult | null {
  return transform(
    code,
    id,
    { ...options, aot: true, strictAot: true, nodeSafeDevGuard: true },
    false
  );
}
