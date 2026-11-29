// @pithyjs/template-parse is private, so the published compiler ships its own copy.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPECIFIER = '@pithyjs/template-parse';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const vendored = join(dist, 'internal', 'template-parse.js');

// The package's ESM build is one file with no imports. A path, not
// import.meta.resolve, which needs Node 20.6.
const source = fileURLToPath(
  new URL(`../node_modules/${SPECIFIER}/dist/esm/index.js`, import.meta.url)
);
if (/^\s*import\s|\brequire\(/m.test(readFileSync(source, 'utf8'))) {
  throw new Error(
    `${source} has imports; copying it alone is no longer enough`
  );
}
mkdirSync(dirname(vendored), { recursive: true });
// Its source map is not copied, so drop the comment that points at it.
writeFileSync(
  vendored,
  readFileSync(source, 'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n')
);

// Not readdirSync({ recursive }), which Node 20.0 ignores.
const walk = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );
const files = walk(dist).filter(f => f.endsWith('.js') && f !== vendored);

// tsc is incremental, so a rebuild can leave files that were rewritten last time.
let users = 0;
for (const file of files) {
  const code = readFileSync(file, 'utf8');
  let target = relative(dirname(file), vendored).split(sep).join('/');
  if (!target.startsWith('.')) target = `./${target}`;
  if (code.includes(SPECIFIER))
    writeFileSync(file, code.replaceAll(`'${SPECIFIER}'`, `'${target}'`));
  if (readFileSync(file, 'utf8').includes(`'${target}'`)) users++;
}

const left = files.filter(f => readFileSync(f, 'utf8').includes(SPECIFIER));
if (users === 0 || left.length) {
  throw new Error(
    `template-parse inlining failed: ${users} users, unrewritten: ${left.join(', ')}`
  );
}
