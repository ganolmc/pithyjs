// Builds a package that ships AOT-compiled templates. Run in the package
// directory:
//
//   node ../template-transform/scripts/build-package.mjs [--project tsconfig.json] [--scopes dist/compiler.js] [--then <command>]...
//
// Copies `src` to `.aot/<run>/src` once, and both passes read that copy:
//   1. `tsc` type-checks it and emits JavaScript, declarations and maps into
//      `dist`, or nothing on an error. Outputs no source accounts for are
//      deleted.
//   2. Every template in the copy is compiled with `compileTemplatesStrict`,
//      `tsc` emits the compiled files again, and their JavaScript and maps
//      replace pass 1's. Declarations stay pass 1's.
// Then fails if any file in `dist` can still reach core's runtime `html`,
// and runs each `--then` command. Builds of one package take turns, through
// the last `--then`.
import remapping from '@jridgewell/remapping';
import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compileTemplatesStrict } from '../dist/index.js';
import { acquireLock } from './build-lock.mjs';
import { runtimeHtmlUsesIn } from './runtime-html.mjs';

// The build runs as the leader of its own process group, and its lock is
// held while any process in the group lives: a killed build's tsc or
// `--then` command can outlive it and still write `dist`. Windows has no
// process groups; there the lock follows the build's own process.
const groupFlag = 'PITHY_BUILD_PACKAGE_GROUP';
if (process.platform !== 'win32' && !process.env[groupFlag]) {
  const child = spawn(process.execPath, process.argv.slice(1), {
    detached: true,
    stdio: 'inherit',
    env: { ...process.env, [groupFlag]: '1' },
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.on(signal, () => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // Already gone.
      }
    });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 128 : 1)));
  await new Promise(() => {});
}

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};
const cwd = process.cwd();
const project = resolve(cwd, option('--project', 'tsconfig.json'));
const scopesModule = option('--scopes');
const then = args.flatMap((a, i) => (a === '--then' ? [args[i + 1]] : []));
const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
const req = createRequire(join(cwd, 'package.json'));
const ts = req('typescript');
const tscBin = req.resolve('typescript/bin/tsc');

const walk = dir =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]
  );
const inside = (dir, f) => f === dir || f.startsWith(dir + sep);
const disjoint = (a, b) => !inside(a, b) && !inside(b, a);
class BuildError extends Error {}
const fail = message => {
  throw new BuildError(message);
};
const parseConfig = file => {
  const { config, error } = ts.readConfigFile(file, ts.sys.readFile);
  if (error) fail(ts.flattenDiagnosticMessageText(error.messageText, '\n'));
  return {
    config,
    parsed: ts.parseJsonConfigFileContent(
      config,
      ts.sys,
      dirname(file),
      undefined,
      file
    ),
  };
};

const aot = join(cwd, '.aot');
mkdirSync(aot, { recursive: true });

// Each build's tsc writes the same `dist` files, and so do the `--then`
// commands; another build would read them half-written.
let release;
try {
  release = acquireLock(aot, {
    onTimeout() {
      throw new Error(
        `another build has held the lock in ${relative(cwd, aot)} for 10 minutes`
      );
    },
  });
} catch (e) {
  console.error(`build-package (${pkg.name}): ${e.message}`);
  process.exit(1);
}

// With the lock held, any stage left here is a killed build's.
for (const e of readdirSync(aot))
  if (e.startsWith('run-'))
    rmSync(join(aot, e), { recursive: true, force: true });
const stage = mkdtempSync(join(aot, 'run-'));
// A failed command's child may still be writing `dist`: only a successful
// build marks the lock free, and a failed one holds it while its process
// group lives.
let succeeded = false;

try {
  const { config, parsed } = parseConfig(project);
  // The generated configs list the files this parse found, so tsc never sees
  // an error in the project's own include or options. 18003, no inputs, is
  // reported below.
  const configErrors = parsed.errors.filter(
    d => d.category === ts.DiagnosticCategory.Error && d.code !== 18003
  );
  if (configErrors.length)
    fail(
      configErrors
        .map(
          d =>
            `${relative(cwd, project)}: error TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`
        )
        .join('\n')
    );
  if (!parsed.options.rootDir || !parsed.options.outDir)
    fail(`${project} must set rootDir and outDir`);
  // Pass 1's emitted files decide what is pruned, and without JavaScript
  // that is every entry.
  if (parsed.options.emitDeclarationOnly)
    fail(`${project} sets emitDeclarationOnly; this build emits JavaScript`);
  // Pass 2 rewrites only external maps.
  if (parsed.options.inlineSourceMap)
    fail(`${project} sets inlineSourceMap; use sourceMap`);
  // The runtime scan reads JavaScript modules only, and the entry check
  // expects declarations beside them.
  if (parsed.options.jsx === ts.JsxEmit.Preserve)
    fail(`${project} sets jsx: preserve; this build emits .js only`);
  if (parsed.options.declarationDir)
    fail(
      `${project} sets declarationDir; declarations go beside the JavaScript`
    );
  // tsc gives `/`-separated paths; `resolve` makes them native, as on Windows.
  const rootDir = resolve(parsed.options.rootDir);
  const outDir = resolve(parsed.options.outDir);
  // Pruning walks all of outDir, and the copy is taken from all of rootDir.
  if (
    [rootDir, outDir].some(d => !inside(cwd, d) || !disjoint(d, aot)) ||
    !disjoint(rootDir, outDir)
  )
    fail(
      'rootDir and outDir must be separate directories below the package, apart from each other and .aot'
    );
  // Staged at the same depth as the real dirs, so the maps' relative
  // `sources` read the same from either.
  const stagedSrc = join(stage, relative(cwd, rootDir));
  const stagedOut = join(stage, relative(cwd, outDir));
  cpSync(rootDir, stagedSrc, { recursive: true });

  // The project's own root files, as tsc -p resolves them; a file under
  // rootDir is named by its copy.
  const files = parsed.fileNames.map(f => {
    const real = resolve(f);
    return relative(
      stage,
      inside(rootDir, real) ? join(stagedSrc, relative(rootDir, real)) : real
    );
  });
  const writeConfig = (name, compilerOptions) => {
    const file = join(stage, name);
    writeFileSync(
      file,
      JSON.stringify({
        extends: relative(stage, project),
        compilerOptions: {
          rootDir: relative(stage, stagedSrc),
          noEmit: false,
          ...compilerOptions,
        },
        files,
        include: [],
        // `extends` does not carry references; without them tsc pulls sibling
        // sources into the program (TS6059).
        references: (config.references ?? []).map(r => ({
          ...r,
          path: relative(stage, resolve(dirname(project), r.path)),
        })),
      })
    );
    return file;
  };
  // Returns the files tsc wrote.
  const tsc = (file, what) => {
    const run = spawnSync(
      process.execPath,
      [
        tscBin,
        '-p',
        file,
        '--listEmittedFiles',
        ...(process.stdout.isTTY ? ['--pretty'] : []),
      ],
      { cwd, encoding: 'utf8' }
    );
    const written = [];
    const report = `${run.stdout}${run.stderr}`
      .split('\n')
      .filter(line => {
        const m = line.match(/^TSFILE: (.*?)\r?$/);
        if (m) written.push(resolve(cwd, m[1]));
        return !m;
      })
      .join('\n');
    // Report the real paths, not the copy's, and the project the generated
    // config extends; tsc may print either separator.
    const both = p => [p, p.split(sep).join('/')];
    let shown = report;
    for (const [from, to] of [
      ...both(file).map(f => [f, project]),
      ...both(relative(cwd, file)).map(f => [f, relative(cwd, project)]),
      ...both(`${relative(cwd, stage)}${sep}`).map(f => [f, '']),
    ])
      shown = shown.split(from).join(to);
    process.stdout.write(shown);
    if (run.status !== 0) fail(`tsc over ${what} exited ${run.status}`);
    return written;
  };

  // Pass 1, into the real outDir. `noEmitOnError`: a failed check emits
  // nothing, so every output tsc writes is one a successful run accounts for.
  // The project's own composite setting, so tsc still rejects an import of
  // a file the project does not list (TS6307); its build info stays in the
  // stage, so every build emits every file.
  const pass1 = writeConfig('tsconfig.pass1.json', {
    outDir: relative(stage, outDir),
    tsBuildInfoFile: 'pass1.tsbuildinfo',
    declaration: !!(parsed.options.declaration || parsed.options.composite),
    declarationMap: !!parsed.options.declarationMap,
    noEmitOnError: true,
  });
  const staged = parseConfig(pass1).parsed;
  // Pruning against an empty program would delete all of `dist`.
  if (!staged.fileNames.some(f => !/\.d\.[cm]?ts$/.test(f)))
    fail(`${project} includes no source files`);
  // tsc leaves a deleted source's outputs behind, and `files` would ship
  // them. JSON is pruned only where a run recorded tsc owning it, so another
  // build step's JSON stays. Recorded before tsc runs, so a run killed after
  // emitting still leaves a record of the JSON it may have written.
  const record = join(aot, 'outputs.json');
  // Renamed into place, so a killed write leaves the previous record.
  const writeRecord = paths => {
    writeFileSync(`${record}.tmp`, JSON.stringify(paths));
    renameSync(`${record}.tmp`, record);
  };
  let recorded = [];
  try {
    recorded = JSON.parse(readFileSync(record, 'utf8'));
  } catch {
    // Absent, or cut short by a killed build: nothing recorded.
  }
  const owned = new Set(recorded);
  // The program's files under the copy, imported or included.
  const program = ts
    .createProgram({
      rootNames: staged.fileNames,
      options: staged.options,
      projectReferences: staged.projectReferences,
    })
    .getSourceFiles()
    .map(({ fileName }) => resolve(fileName))
    .filter(f => inside(stagedSrc, f));
  // JSON in the program is all tsc can emit.
  if (staged.options.resolveJsonModule)
    for (const f of program) {
      if (!f.endsWith('.json')) continue;
      const out = join(outDir, relative(stagedSrc, f));
      if (!existsSync(out)) owned.add(out);
    }

  // TypeScript's JavaScript and declaration output for each input.
  const outputs = {
    '.ts': ['.js', '.d.ts'],
    '.tsx': ['.js', '.d.ts'],
    '.mts': ['.mjs', '.d.mts'],
    '.cts': ['.cjs', '.d.cts'],
    '.js': ['.js', '.d.ts'],
    '.jsx': ['.js', '.d.ts'],
    '.mjs': ['.mjs', '.d.mts'],
    '.cjs': ['.cjs', '.d.cts'],
  };
  const outputsOf = f => {
    const ext = f.match(/(?<!\.d)\.([cm]?[jt]s|[jt]sx)$/)?.[0];
    if (!ext) return [];
    const base = join(outDir, relative(stagedSrc, f)).slice(0, -ext.length);
    const [js, dts] = outputs[ext];
    return [base + js, ...(staged.options.declaration ? [base + dts] : [])];
  };
  // Pruning would delete an entry the package declares and tsc does not
  // emit; checked against the program before tsc writes, and after.
  const entries = [pkg.main, pkg.types, pkg.typings, pkg.exports].flatMap(
    function leaves(v) {
      if (typeof v === 'string') return [v];
      return v && typeof v === 'object' ? Object.values(v).flatMap(leaves) : [];
    }
  );
  const checkEntries = emits => {
    for (const entry of entries) {
      const f = resolve(cwd, entry);
      if (
        /\.(d\.)?[cm]?[jt]s$/.test(f) &&
        !f.includes('*') &&
        inside(outDir, f) &&
        !emits.has(f)
      )
        fail(`${project} does not emit ${entry}, which package.json declares`);
    }
  };
  checkEntries(new Set(program.flatMap(outputsOf)));
  writeRecord([...owned]);

  // What tsc wrote, which includes a module the project only imports. A
  // failed run owns the JSON it created: none after a failed check, some
  // after a failed write.
  let written;
  try {
    written = tsc(pass1, 'the source');
  } catch (e) {
    const before = new Set(recorded);
    writeRecord([
      ...recorded,
      ...[...owned].filter(f => !before.has(f) && existsSync(f)),
    ]);
    throw e;
  }
  const expected = new Set(written.filter(f => inside(outDir, f)));
  checkEntries(expected);
  const sourceExt = /(?<!\.d)\.([cm]?ts|tsx)$/;
  // The program's TypeScript sources; pass 2 fails on one tsc did not emit.
  const sources = program.filter(f => sourceExt.test(f));
  for (const f of expected) {
    if (!f.endsWith('.map') || !existsSync(f)) continue;
    const map = JSON.parse(readFileSync(f, 'utf8'));
    if (map.sourceRoot) continue;
    map.sources = map.sources.map(s => {
      const abs = resolve(dirname(f), s);
      return inside(stagedSrc, abs)
        ? relative(dirname(f), join(rootDir, relative(stagedSrc, abs)))
            .split(sep)
            .join('/')
        : s;
    });
    writeFileSync(f, JSON.stringify(map));
  }

  const emitted = /\.[cm]?js(\.map)?$|\.d\.[cm]?ts(\.map)?$/;
  // `force`: an overlapping build may have pruned it first.
  for (const f of walk(outDir))
    if ((emitted.test(f) || owned.has(f)) && !expected.has(f))
      rmSync(f, { force: true });
  writeRecord([...expected]);

  // Pass 2. The scopes module is pass 1's output.
  const componentScopes = scopesModule
    ? (await import(pathToFileURL(resolve(cwd, scopesModule)).href))
        .componentScopes
    : undefined;
  const compiled = new Map();
  for (const file of sources) {
    const rel = relative(stagedSrc, file);
    const id = relative(cwd, join(rootDir, rel));
    const original = readFileSync(file, 'utf8');
    let result;
    try {
      result = compileTemplatesStrict(original, `${pkg.name}/${id}`, {
        componentScopes,
      });
    } catch (e) {
      fail(e.message);
    }
    if (!result?.factories) continue;
    if (rel.endsWith('.cts'))
      fail(
        `${id}: a compiled template reads import.meta, which CommonJS output cannot hold; move it to a .ts or .mts file`
      );
    writeFileSync(file, `// @ts-nocheck\n${result.code}`);
    compiled.set(rel, { original, map: result.map });
  }

  if (compiled.size) {
    tsc(
      writeConfig('tsconfig.pass2.json', {
        outDir: relative(stage, stagedOut),
        composite: false,
        incremental: false,
        declaration: false,
        declarationMap: false,
      }),
      'the compiled copy'
    );
    // After the byte order mark `emitBOM` writes, which stays.
    const nocheck = /^(\uFEFF?)\/\/ @ts-nocheck\r?\n/;
    for (const [rel, { original, map: babelMap }] of compiled) {
      const target = outputsOf(join(stagedSrc, rel))[0];
      const out = relative(outDir, target);
      const js = join(stagedOut, out);
      if (!existsSync(js) || !existsSync(target))
        fail(`${out} was not emitted`);
      let code = readFileSync(js, 'utf8');
      const strip = code.match(nocheck);
      if (strip) code = strip[1] + code.slice(strip[0].length);
      const mapFile = `${js}.map`;
      if (!existsSync(mapFile)) {
        writeFileSync(target, code);
        continue;
      }
      // tsc maps the emitted JS to the compiled copy; Babel maps the copy
      // (shifted a line by `@ts-nocheck`) to the original source.
      const tsMap = JSON.parse(readFileSync(mapFile, 'utf8'));
      const shifted = babelMap && {
        ...babelMap,
        mappings: `;${babelMap.mappings}`,
      };
      const composed = remapping(tsMap, (_file, ctx) =>
        shifted && ctx.depth === 1 ? shifted : null
      );
      composed.file = tsMap.file;
      composed.sourceRoot = tsMap.sourceRoot;
      composed.sources = tsMap.sources;
      composed.sourcesContent = tsMap.sourcesContent ? [original] : undefined;
      // Dropping the comment drops the first generated line's mappings.
      if (strip)
        composed.mappings = composed.mappings.slice(
          composed.mappings.indexOf(';') + 1
        );
      writeFileSync(target, code);
      writeFileSync(`${target}.map`, JSON.stringify(composed));
    }
  }

  const uses = runtimeHtmlUsesIn(outDir, cwd);
  if (uses.length)
    fail(
      `these can still reach core's runtime html, which a consumer may not load:\n  ${uses.join('\n  ')}`
    );
  console.log(
    `build-package (${pkg.name}): ${compiled.size} file(s) AOT-compiled`
  );
  for (const command of then) {
    const run = spawnSync(command, { cwd, shell: true, stdio: 'inherit' });
    if (run.status !== 0) fail(`${command} exited ${run.status}`);
  }
  succeeded = true;
} catch (e) {
  if (!(e instanceof BuildError)) throw e;
  console.error(`build-package (${pkg.name}): ${e.message}`);
  process.exitCode = 1;
} finally {
  rmSync(stage, { recursive: true, force: true });
  release(succeeded);
}
