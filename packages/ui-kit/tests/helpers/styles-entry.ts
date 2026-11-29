import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export const repoRoot = (() => {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'packages', 'design-system'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('repo root not found');
    dir = parent;
  }
  return dir;
})();

/**
 * Compile `@pithyjs/ui-kit/styles` the way a consumer's bundler would.
 *
 * Requires `// @vitest-environment node`: Sass's importer API type-checks the
 * URL it is handed against the ambient `URL`, which jsdom replaces.
 */
export async function compileStylesEntry(): Promise<string> {
  const sass = await import('sass');
  const entry = join(repoRoot, 'packages/ui-kit/src/styles/index.scss');
  const require = createRequire(entry);
  const { css } = sass.compile(entry, {
    importers: [
      {
        // The package export map first, falling back to the package's `src/`
        // (which is how every app in this repo aliases it). The fallback is
        // load-bearing for specifiers the design-system export map does not
        // cover, e.g. `typography/_generated/tokens`.
        findFileUrl(url: string) {
          if (!url.startsWith('@pithyjs/')) return null;
          try {
            return pathToFileURL(require.resolve(url));
          } catch {
            const [, pkg, ...rest] = url.split('/');
            return pathToFileURL(
              join(repoRoot, 'packages', pkg, 'src', ...rest)
            );
          }
        },
      },
    ],
  });
  return css;
}
