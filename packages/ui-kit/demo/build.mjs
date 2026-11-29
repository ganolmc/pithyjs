/**
 * Build the three artifacts `charts-demo.html` loads.
 *
 * The artifacts stay gitignored — half a megabyte of derived CSS in git drifts
 * from its sources with nothing keeping it honest. But gitignoring the output
 * of a build that only exists as PROSE leaves a page that renders blank after a
 * clone, and reproducing it means rewriting a workspace importer from a comment.
 * So the generator is committed and its output is not, which is what the
 * gitignore entry was reaching for.
 *
 *   node packages/ui-kit/demo/build.mjs
 *   python3 -m http.server 4830 --directory packages/ui-kit/demo
 *   open http://localhost:4830/charts-demo.html
 *
 */

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as sass from 'sass';
import * as esbuild from 'esbuild';

const DEMO = path.dirname(fileURLToPath(import.meta.url));
const UI_KIT = path.resolve(DEMO, '..');
const PACKAGES = path.resolve(UI_KIT, '..');

/**
 * Resolve `@pithyjs/<pkg>/<sub>` to `packages/<pkg>/src/<sub>`.
 *
 * Apps compile these through Vite, which does this via the workspace's own
 * resolution; there is no standalone sass CLI path in this repo, which is why
 * the importer has to exist here at all.
 */
const workspaceImporter = {
  findFileUrl(url) {
    if (!url.startsWith('@pithyjs/')) return null;
    const rest = url.slice('@pithyjs/'.length);
    const slash = rest.indexOf('/');
    const pkg = slash === -1 ? rest : rest.slice(0, slash);
    const sub = slash === -1 ? '' : rest.slice(slash + 1);
    return pathToFileURL(path.join(PACKAGES, pkg, 'src', sub));
  },
};

const SASS_OPTIONS = {
  importers: [workspaceImporter],
  loadPaths: [path.resolve(PACKAGES, '../node_modules')],
  silenceDeprecations: ['import', 'global-builtin', 'color-functions'],
};

/** Compile one SCSS entrypoint into the demo directory. */
function compileFile(entry, outFile) {
  const { css } = sass.compile(entry, SASS_OPTIONS);
  writeFileSync(path.join(DEMO, outFile), css);
  return css.length;
}

/** Compile a synthesised entrypoint into the demo directory. */
function compileSource(source, outFile) {
  const { css } = sass.compileString(source, SASS_OPTIONS);
  writeFileSync(path.join(DEMO, outFile), css);
  return css.length;
}

/**
 * Every design-system style layer.
 *
 * The package publishes one SCSS entry per layer and no aggregate, so the
 * aggregate is synthesised here rather than invented in the package: an app
 * pulls the layers it wants, and a harness that has to render every component
 * wants all of them. Each `@use` carries its own namespace because several
 * layers would otherwise default to `index`, which is a hard Sass error.
 */
const DESIGN_SYSTEM_LAYERS = [
  'colors',
  'typography',
  'spacing',
  'radius',
  'borders',
  'shadows',
  'motion',
  'layout',
  'iconography',
  'a11y',
];

function designSystemEntry() {
  return DESIGN_SYSTEM_LAYERS.map(layer => {
    const file = path.join(
      PACKAGES,
      'design-system/src',
      layer,
      'styles/index.scss'
    );
    if (!existsSync(file)) {
      throw new Error(
        `Design-system layer "${layer}" has no styles/index.scss at ${file}. ` +
          `Update DESIGN_SYSTEM_LAYERS in this script.`
      );
    }
    return `@use ${JSON.stringify(pathToFileURL(file).href)} as ds-${layer};`;
  }).join('\n');
}

/**
 * Bundle the chart components for the browser.
 *
 * From `src`, not `dist`: `dist` is only present after a build, and bundling
 * source keeps the harness usable in a fresh clone. `import.meta.env.DEV` is
 * defined as true so the components' DEV warnings — the ones this harness
 * exists to provoke — actually fire.
 */
async function bundle() {
  const stage = mkdtempSync(path.join(tmpdir(), 'pithy-charts-demo-'));
  const entry = path.join(stage, 'entry.js');
  writeFileSync(
    entry,
    [
      `export { Donut } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/donut/Donut.ts'))};`,
      `export { Gauge } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/gauge/Gauge.ts'))};`,
      `export { Bars } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/bars/Bars.ts'))};`,
      `export { StackedBar } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/stacked-bar/StackedBar.ts'))};`,
      `export { LineArea } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/line-area/LineArea.ts'))};`,
      `export { Line } from ${JSON.stringify(path.join(UI_KIT, 'src/atoms/data/line/Line.ts'))};`,
      // The harness needs a real signal to drive the async cases — a chart whose
      // data arrives after construction is a SHAPE, and it cannot be shown with
      // a plain accessor that never notifies.
      `export { signal } from ${JSON.stringify(path.join(PACKAGES, 'signals/src/index.ts'))};`,
    ].join('\n')
  );
  try {
    const result = await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      format: 'esm',
      outfile: path.join(DEMO, 'ui-kit-charts.js'),
      resolveExtensions: ['.ts', '.js'],
      define: { 'import.meta.env': '{"DEV":true}' },
      metafile: true,
    });
    return Object.values(result.metafile.outputs)[0].bytes;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

const dsBytes = compileSource(designSystemEntry(), 'design-system.css');
console.log(`design-system.css  ${dsBytes} bytes`);

const uiBytes = compileFile(
  path.join(UI_KIT, 'src/styles/index.scss'),
  'ui-kit.css'
);
console.log(`ui-kit.css         ${uiBytes} bytes`);

const jsBytes = await bundle();
console.log(`ui-kit-charts.js   ${jsBytes} bytes`);

/**
 * Emit `index.html` — `charts-demo.html` with version-stamped asset URLs.
 *
 * `python3 -m http.server` sends `Last-Modified` and no `Cache-Control`, so a
 * browser is free to reuse `ui-kit.css` from cache without revalidating. It
 * does. Twice now a rebuilt stylesheet has been reviewed as though it were the
 * old one, and "is this stale?" is not a question a visual review should ever
 * have to ask — it makes a fix that landed look like a fix that did not.
 *
 * The committed `charts-demo.html` stays the source of truth and is still
 * directly openable; this is the copy to point a browser at.
 */
const stamp = Date.now();
const page = readFileSync(path.join(DEMO, 'charts-demo.html'), 'utf8').replace(
  /(\.\/(?:design-system\.css|ui-kit\.css|ui-kit-charts\.js))/g,
  `$1?v=${stamp}`
);
writeFileSync(path.join(DEMO, 'index.html'), page);
console.log(`index.html         cache-busted at ?v=${stamp}`);
