// The hash is of content, not mtimes: tsc does not re-emit unchanged output.
// Each package's build runs `--unstamp $$` first and `--stamp $$` last, all in
// one `&&` chain. The hash is taken before compiling, so an edit saved during a
// build is not stamped as built; the old stamp goes then, because a failed tsc
// build still emits; a killed chain never reaches --stamp, where pnpm would
// still run a postbuild hook; and `$$`, the chain's shell, names each build's
// pending hash, so builds of one package that overlap are seen and none of
// them stamps.
// A dependency enters a package's hash through its stamp, the build the
// package consumed (compiler bundles template-parse), not through its source.
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const stamps = join(repo, 'node_modules', '.cache', 'pithy-build');
const skipDirs = new Set(['dist', 'node_modules', 'tests', 'demo', 'coverage']);
// A SKILL.md is a build input: @pithyjs/mcp bundles the skills.
const skipFiles =
  /^(?!SKILL\.md$).*\.md$|\.tsbuildinfo$|\.(test|spec)\.[cm]?[jt]sx?$|^vitest\..*config\./;
const rootInputs = [
  'pnpm-lock.yaml',
  'tsconfig.json',
  'scripts/add-js-extensions.mjs',
];

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const stampFile = name => join(stamps, `${name.replace('/', '__')}.hash`);
const readStamp = name =>
  existsSync(stampFile(name)) ? readFileSync(stampFile(name), 'utf8') : 'none';

const packages = new Map();
for (const d of readdirSync(join(repo, 'packages'), { withFileTypes: true })) {
  const file = join(repo, 'packages', d.name, 'package.json');
  if (d.isDirectory() && existsSync(file)) {
    const pkg = readJson(file);
    packages.set(pkg.name, { dir: join(repo, 'packages', d.name), pkg });
  }
}

const workspaceDeps = pkg =>
  Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })
    .filter(([, spec]) => spec.startsWith('workspace:'))
    .map(([name]) => name)
    .filter(name => packages.has(name))
    .sort();

const contentHash = dir => {
  const hash = createHash('sha1');
  for (const file of rootInputs) hash.update(readFileSync(join(repo, file)));
  const walk = sub => {
    const entries = readdirSync(join(dir, sub), { withFileTypes: true }).sort(
      (a, b) => (a.name < b.name ? -1 : 1)
    );
    for (const e of entries) {
      const path = join(sub, e.name);
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name) && !e.name.startsWith('.')) walk(path);
      } else if (e.isFile() && !skipFiles.test(e.name)) {
        hash
          .update(path)
          .update('\0')
          .update(readFileSync(join(dir, path)));
      }
    }
  };
  walk('');
  return hash.digest('hex');
};

const hashes = new Map();
const packageHash = name => {
  if (!hashes.has(name)) {
    const { dir, pkg } = packages.get(name);
    const hash = createHash('sha1').update(contentHash(dir));
    for (const dep of workspaceDeps(pkg)) {
      const built = packages.get(dep).pkg.scripts?.build;
      hash.update(built ? readStamp(dep) : packageHash(dep));
    }
    hashes.set(name, hash.digest('hex'));
  }
  return hashes.get(name);
};

const entryFiles = pkg => {
  const leaves = [];
  const walk = v => {
    if (typeof v === 'string') leaves.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(pkg.exports);
  if (!leaves.length) leaves.push(pkg.main, pkg.types);
  // A bin is run, not imported, so exports do not name it.
  walk(pkg.bin);
  return leaves.filter(e => e && !e.includes('*'));
};

const overlap = 'overlap';
const isLive = id => {
  const pid = Number(id);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const absentEntry = ({ dir, pkg }) =>
  entryFiles(pkg).find(e => !existsSync(join(dir, e)));

const mode = process.argv[2];
if (mode === '--stamp' || mode === '--unstamp') {
  const { name } = readJson(join(process.cwd(), 'package.json'));
  const id = process.argv[3] ?? '';
  const pending = `${stampFile(name)}.pending-${id}`;
  const dirty = `${stampFile(name)}.dirty`;
  mkdirSync(stamps, { recursive: true });
  if (mode === '--unstamp') {
    rmSync(stampFile(name), { force: true });
    const tainted =
      existsSync(pending) && readFileSync(pending, 'utf8') === overlap;
    writeFileSync(pending, tainted ? overlap : packageHash(name));
    // Overlapping builds share dist/, so neither can vouch for what is left in
    // it. Writing our own file before scanning means at least one of two
    // concurrent unstamps sees the other.
    const prefix = `${relative(stamps, stampFile(name))}.pending-`;
    const overlapping = [];
    for (const f of readdirSync(stamps)) {
      const other = f.slice(prefix.length);
      if (!f.startsWith(prefix) || other === id) continue;
      const path = join(stamps, f);
      let age;
      try {
        age = Date.now() - statSync(path).mtimeMs;
      } catch (e) {
        if (e.code === 'ENOENT') continue;
        throw e;
      }
      if (isLive(other) && age < 864e5) {
        overlapping.push(path);
      } else {
        rmSync(path, { force: true });
      }
    }
    if (overlapping.length) {
      for (const path of [pending, ...overlapping, dirty]) {
        writeFileSync(path, overlap);
      }
    }
    // Incremental tsc trusts its buildinfo and emits nothing into a deleted
    // dist/, or over one an overlapping build left with another's buildinfo.
    // The marker outlives the overlap because a late compiler can still write
    // buildinfo after this cleanup; only a clean stamp clears it.
    // Some packages keep it in dist/ (`tsBuildInfoFile`).
    if (absentEntry(packages.get(name)) || existsSync(dirty)) {
      for (const dir of ['.', 'dist']) {
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir)) {
          if (f.endsWith('.tsbuildinfo')) rmSync(join(dir, f), { force: true });
        }
      }
    }
  } else if (existsSync(pending) && readFileSync(pending, 'utf8') === overlap) {
    rmSync(pending, { force: true });
    writeFileSync(dirty, overlap);
    console.warn(
      `${name}: not stamped, because another build of it ran at the same time. Build it again.`
    );
  } else if (existsSync(pending)) {
    renameSync(pending, stampFile(name));
    rmSync(dirty, { force: true });
  } else {
    console.warn(
      `${name}: not stamped, because no --unstamp ran in this build.`
    );
  }
  process.exit(0);
}

const warnStale = process.argv.includes('--warn-stale');
const app = resolve(
  process.argv.slice(2).find(a => !a.startsWith('--')) ?? process.cwd()
);

const needed = new Set();
const appPkg = readJson(join(app, 'package.json'));
// --self: the package's own build too, for a script that runs its dist.
const queue = [
  ...workspaceDeps(appPkg),
  ...(process.argv.includes('--self') ? [appPkg.name] : []),
];
while (queue.length) {
  const name = queue.pop();
  if (needed.has(name)) continue;
  needed.add(name);
  queue.push(...workspaceDeps(packages.get(name).pkg));
}

const missing = [];
const stale = [];
for (const name of [...needed].sort()) {
  const entry = packages.get(name);
  if (!entry.pkg.scripts?.build) continue;
  const absent = absentEntry(entry);
  if (absent) {
    missing.push(
      `  ${name}: not built (${relative(repo, join(entry.dir, absent))} missing)`
    );
  } else if (
    !existsSync(stampFile(name)) ||
    readFileSync(stampFile(name), 'utf8') !== packageHash(name)
  ) {
    stale.push(
      `  ${name}: stale (its source or a dependency changed since its last build)`
    );
  }
}

const report = [...missing, ...stale].join('\n');
if (missing.length || (stale.length && !warnStale)) {
  console.error(
    `${relative(repo, app)} cannot run on these workspace packages:\n${report}\n` +
      'Run `pnpm build` from the repo root.'
  );
  process.exit(1);
}
// Dev serves aliased packages from src/, so a stale dist/ there only matters
// to vite.config plugins and unaliased packages: worth a warning, not a stop.
if (stale.length) {
  console.warn(
    `warning: ${relative(repo, app)} loads some of these from dist/, which is stale:\n${report}\n` +
      'Run `pnpm build` from the repo root.'
  );
}
