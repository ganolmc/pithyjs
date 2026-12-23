// Node's ESM loader needs a full path, so `./foo` in a published dist must be
// `./foo.js` or `./foo/index.js`. tsc (moduleResolution "node") emits neither.
// Covers `.mjs`/`.cjs` and their declarations, which an `.mts`/`.cts` emits.
// Usage: node add-js-extensions.mjs <dist-dir>
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const dist = resolve(process.argv[2] ?? 'dist');
const exists = p => existsSync(p) && statSync(p).isFile();

function target(spec, from) {
  if (!/^\.\.?(\/|$)/.test(spec)) return null;
  // Already explicit, or not a module tsc emitted (.scss, .pithy, ?raw).
  if (/\.(m?js|cjs|json)$/.test(spec) || /[?#]/.test(spec)) return null;
  // A .js file must point at emitted JS; a .d.ts may point at a .d.ts.
  const exts = /\.d\.[cm]?ts$/.test(from) ? ['.js', '.d.ts'] : ['.js'];
  const base = resolve(from, '..', spec);
  // `.` and `..` name a directory, never a sibling file.
  const isDir = spec === '.' || spec === '..';
  if (!isDir && exts.some(e => exists(base + e))) return `${spec}.js`;
  if (exts.some(e => exists(join(base, `index${e}`))))
    return `${spec}/index.js`;
  if (/\.[a-z]+$/i.test(spec)) return null;
  throw new Error(`${from}: cannot resolve '${spec}'`);
}

// Not readdirSync({ recursive }), which Node 20.0 ignores.
const walk = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );

let changed = 0;
for (const file of walk(dist)) {
  if (!/\.[cm]?js$|\.d\.[cm]?ts$/.test(file)) continue;
  let code = readFileSync(file, 'utf8');
  // preProcessFile skips comments and strings. Its pos is the opening quote,
  // so locate the specifier itself from there.
  const refs = ts.preProcessFile(code, true, true).importedFiles;
  let edits = 0;
  for (const ref of [...refs].sort((a, b) => b.pos - a.pos)) {
    const next = target(ref.fileName, file);
    if (!next) continue;
    const at = code.indexOf(ref.fileName, ref.pos);
    if (at < 0 || at > ref.pos + 1)
      throw new Error(`${file}: lost '${ref.fileName}' at ${ref.pos}`);
    code = code.slice(0, at) + next + code.slice(at + ref.fileName.length);
    edits++;
  }
  if (edits) {
    writeFileSync(file, code);
    changed++;
  }
}
console.log(`add-js-extensions: ${changed} files updated in ${dist}`);
