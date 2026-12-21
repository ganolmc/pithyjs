/**
 * Compiles a `.pithy` module's TypeScript the way the running Vite compiles a
 * `.ts` file: Oxc with `config.oxc` from Vite 8, esbuild with `config.esbuild`
 * before it. Vite is imported only when a transform runs (htmlTransform loads
 * without it).
 */
import type { ResolvedConfig } from 'vite';

type SourceMap = Awaited<
  ReturnType<typeof import('vite').transformWithEsbuild>
>['map'];
type Result = { code: string; map: SourceMap | null };
type OxcResult = Result & { helpersUsed?: Record<string, string> };

/** Vite 8's `transformWithOxc`; the installed types predate it. */
type OxcTransform = (
  code: string,
  filename: string,
  options: Record<string, unknown>,
  inMap?: object,
  config?: ResolvedConfig,
  watcher?: unknown
) => Promise<OxcResult>;

/** What the running Vite contributes to a transform. */
export interface TsContext {
  config?: ResolvedConfig;
  /** The dev server's watcher, so a tsconfig.json edit reloads. */
  watcher?: unknown;
  /** A tsconfig as JSON, in place of the `tsconfig.json` lookup. */
  tsconfigRaw?: string;
  sourcemap?: boolean;
  inMap?: object;
}

const HELPER_IMPORT =
  /\b(?:from|import)\s*\(?\s*["']@oxc-project\/runtime\/helpers\//;

/** The hook context's Vite environment (Vite 6+), as far as these hooks read it. */
export interface HookEnvironment {
  plugins?: readonly { name: string }[];
  config?: { build?: { sourcemap?: unknown } };
}

/** The current environment of a hook's `this`, when Vite supplies one. */
export function hookEnvironment(ctx: unknown): HookEnvironment | undefined {
  return (ctx as { environment?: HookEnvironment } | undefined)?.environment;
}

/** Whether a transform should return a map: always in dev, per environment in a build. */
export function wantsSourceMap(
  env: HookEnvironment | undefined,
  config: ResolvedConfig | undefined
): boolean {
  if (config?.command !== 'build') return true;
  return !!(env?.config?.build?.sourcemap ?? config.build?.sourcemap);
}

/**
 * The file a module id names. A `?` query is dropped; a `#` is kept when the
 * path before the query already names a `.pithy` or `.ts` file.
 */
export function moduleFile(id: string): string {
  const path = id.split('?', 1)[0];
  return /\.(?:pithy|ts)$/.test(path) ? path : path.split('#', 1)[0];
}

/**
 * Compiles TypeScript to JavaScript in one pass, so TypeScript semantics such as
 * parameter properties and decorators are applied together with the lowering.
 */
export async function compileTs(
  code: string,
  id: string,
  ctx: TsContext = {}
): Promise<Result> {
  const vite = await import('vite');
  const oxc = (vite as unknown as { transformWithOxc?: OxcTransform })
    .transformWithOxc;
  const { config, watcher, tsconfigRaw, sourcemap = true, inMap } = ctx;
  const file = moduleFile(id);
  if (oxc) {
    // Oxc finds a tsconfig only for a TypeScript extension.
    const tsFile = `${file}.ts`;
    const result = await oxc(
      code,
      tsFile,
      {
        ...oxcOptions(config),
        lang: 'ts',
        sourcemap,
        ...(tsconfigRaw === undefined
          ? {}
          : { tsconfig: JSON.parse(tsconfigRaw) }),
      },
      inMap,
      config,
      watcher
    );
    if (
      config?.command === 'serve' &&
      !readOption(config, 'oxc') &&
      usesHelpers(result)
    ) {
      throw new Error(
        `[pithy] ${file} needs Oxc runtime helpers, which Vite's dev server resolves only while \`oxc\` is enabled. ` +
          'Remove `oxc: false`, or avoid the syntax that needs them.'
      );
    }
    const map = result.map ?? null;
    if (map?.sources)
      map.sources = map.sources.map(s => (s === tsFile ? file : s));
    return { code: result.code, map };
  }
  const { code: js, map } = await vite.transformWithEsbuild(
    code,
    file,
    {
      ...esbuildOptions(config),
      loader: 'ts',
      sourcemap,
      ...(tsconfigRaw === undefined ? {} : { tsconfigRaw }),
    },
    inMap,
    config,
    watcher as Parameters<typeof vite.transformWithEsbuild>[5]
  );
  return { code: js, map: sourcemap ? map : null };
}

function usesHelpers(result: OxcResult): boolean {
  if (result.helpersUsed) return Object.keys(result.helpersUsed).length > 0;
  return HELPER_IMPORT.test(result.code);
}

/** A config key read without the installed Vite's types, which differ by major. */
function readOption(config: ResolvedConfig, key: 'oxc' | 'esbuild') {
  return (config as unknown as Record<string, unknown>)[key] as
    | Record<string, unknown>
    | false
    | undefined;
}

/**
 * What Vite 8's `vite:oxc` passes for a `.ts` module in dev, minus its file
 * filters. Vite's build compiles `.ts` without `define`; this keeps it.
 */
function oxcOptions(config?: ResolvedConfig): Record<string, unknown> {
  const oxc = config && readOption(config, 'oxc');
  if (!oxc) return {};
  const {
    jsxInject: _i,
    include: _in,
    exclude: _ex,
    jsxRefreshInclude: _ri,
    jsxRefreshExclude: _re,
    ...options
  } = oxc;
  if (options.jsx && typeof options.jsx === 'object')
    options.jsx = { ...options.jsx, refresh: false };
  return options;
}

/** What Vite 4–7's `vite:esbuild` passes for a `.ts` module, minus its file filters. */
function esbuildOptions(config?: ResolvedConfig): Record<string, unknown> {
  const esbuild = config && readOption(config, 'esbuild');
  if (!esbuild) return {};
  const { jsxInject: _i, include: _in, exclude: _ex, ...options } = esbuild;
  return {
    target: 'esnext',
    ...options,
    minify: false,
    minifyIdentifiers: false,
    minifySyntax: false,
    minifyWhitespace: false,
    treeShaking: false,
    keepNames: false,
    supported: {
      'dynamic-import': true,
      'import-meta': true,
      ...(options.supported as object | undefined),
    },
  };
}
