import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sass from 'sass';

/** Resolve workspace `@pithyjs/*` imports to source, as the build does. */
const workspaceImporter: sass.FileImporter<'sync'> = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash);
    const roots: Record<string, string> = {
      'design-system': '../../../design-system/src',
      'ui-kit': '../../src',
    };
    const root = roots[pkg];
    if (!root) return null;
    // Global URL: `node:url`'s class is another realm's under vitest.
    return new URL(pathToFileURL(path.resolve(__dirname, root + sub)).href);
  },
};

export function compileScss(fromSrc: string): string {
  return sass.compile(path.resolve(__dirname, '../../src', fromSrc), {
    style: 'compressed',
    importers: [workspaceImporter],
  }).css;
}

/** Declarations of the rule whose selector is exactly `selector`. */
export function ruleBody(css: string, selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => sel.split(',').some(s => s.trim() === selector))
    .flatMap(([, , body]) => body.split(';').map(d => d.trim()));
}
