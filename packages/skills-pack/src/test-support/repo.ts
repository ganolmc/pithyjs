import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

export const REPO_ROOT = fileURLToPath(
  new URL('../../../../', import.meta.url)
);
export const PACKAGE_DIR = fileURLToPath(new URL('../../', import.meta.url));

export const readRepoFile = (file: string) =>
  readFileSync(join(REPO_ROOT, file), 'utf8');

export const readSkill = (name: string) =>
  readFileSync(join(PACKAGE_DIR, 'skills', name, 'SKILL.md'), 'utf8');

/** Package name → `packages/<dir>`, read from every manifest. */
function packageDirs(): Map<string, string> {
  const dirs = new Map<string, string>();
  for (const d of readdirSync(join(REPO_ROOT, 'packages'))) {
    const manifest = join(REPO_ROOT, 'packages', d, 'package.json');
    if (!existsSync(manifest)) continue;
    const { name } = JSON.parse(readFileSync(manifest, 'utf8'));
    dirs.set(name, `packages/${d}`);
  }
  return dirs;
}

/**
 * The source file behind an import specifier: the package's `exports` entry
 * for that subpath, mapped from `dist/*.js` to `src/*.ts`.
 */
function sourceEntry(specifier: string): string {
  const parts = specifier.split('/');
  const name = parts.slice(0, 2).join('/');
  const sub = parts.length > 2 ? `./${parts.slice(2).join('/')}` : '.';
  const dir = packageDirs().get(name);
  if (!dir) throw new Error(`no workspace package ${name}`);
  const manifest = JSON.parse(readRepoFile(`${dir}/package.json`));
  const target = manifest.exports?.[sub];
  const built: string =
    typeof target === 'string' ? target : (target?.import ?? target?.default);
  if (!built) throw new Error(`${name} exports no ${sub}`);
  const src = built.replace(/^\.\/dist\//, './src/').replace(/\.js$/, '.ts');
  const file = join(REPO_ROOT, dir, src);
  if (!existsSync(file)) throw new Error(`${specifier}: ${src} does not exist`);
  return file;
}

let program: { checker: ts.TypeChecker; program: ts.Program } | null = null;
const programFiles = new Set<string>();

function checkerFor(files: string[]) {
  const missing = files.some(f => !programFiles.has(f));
  if (!program || missing) {
    for (const f of files) programFiles.add(f);
    const p = ts.createProgram([...programFiles], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowJs: false,
      noEmit: true,
      skipLibCheck: true,
      types: [],
    });
    program = { program: p, checker: p.getTypeChecker() };
  }
  return program;
}

/** Every specifier's exported symbols, resolved by the TypeScript checker. */
export function exportsOf(
  specifiers: string[]
): Map<string, Map<string, ts.Symbol>> {
  const files = new Map(specifiers.map(s => [s, sourceEntry(s)]));
  const { program: p, checker } = checkerFor([...files.values()]);
  const out = new Map<string, Map<string, ts.Symbol>>();
  for (const [spec, file] of files) {
    const sf = p.getSourceFile(file);
    const mod = sf && checker.getSymbolAtLocation(sf);
    if (!mod) throw new Error(`${spec}: no module symbol for ${file}`);
    const map = new Map<string, ts.Symbol>();
    for (const s of checker.getExportsOfModule(mod)) map.set(s.name, s);
    out.set(spec, map);
  }
  return out;
}

const resolve = (checker: ts.TypeChecker, s: ts.Symbol) =>
  s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;

/** Property names of a class's instances. */
export function classMembers(spec: string, cls: string): Set<string> {
  const sym = exportsOf([spec]).get(spec)?.get(cls);
  if (!sym) return new Set();
  const { checker } = checkerFor([sourceEntry(spec)]);
  const type = checker.getDeclaredTypeOfSymbol(resolve(checker, sym));
  return new Set(checker.getPropertiesOfType(type).map(p => p.name));
}

/**
 * Parameter names of each call signature of an export, or of a class
 * member when `cls` is given. A destructured parameter is named `__0`.
 */
export function callParams(
  spec: string,
  name: string,
  cls?: string
): string[][] {
  const exported = exportsOf([spec]).get(spec);
  const { checker } = checkerFor([sourceEntry(spec)]);
  let type: ts.Type | undefined;
  let at: ts.Node | undefined;
  if (cls) {
    const c = exported?.get(cls);
    if (!c) return [];
    const real = resolve(checker, c);
    const member = checker
      .getPropertiesOfType(checker.getDeclaredTypeOfSymbol(real))
      .find(p => p.name === name);
    at = member?.valueDeclaration ?? member?.declarations?.[0];
    if (member && at) type = checker.getTypeOfSymbolAtLocation(member, at);
  } else {
    const s = exported?.get(name);
    if (!s) return [];
    const real = resolve(checker, s);
    at = real.valueDeclaration ?? real.declarations?.[0];
    if (at) type = checker.getTypeOfSymbolAtLocation(real, at);
  }
  return (type?.getCallSignatures() ?? []).map(c =>
    c.getParameters().map(p => p.name)
  );
}

/** Property names of a component function's first parameter type. */
export function propNames(spec: string, fn: string): Set<string> {
  const sym = exportsOf([spec]).get(spec)?.get(fn);
  if (!sym) return new Set();
  const { checker } = checkerFor([sourceEntry(spec)]);
  const real = resolve(checker, sym);
  const decl = real.valueDeclaration ?? real.declarations?.[0];
  if (!decl) return new Set();
  const type = checker.getTypeOfSymbolAtLocation(real, decl);
  const names = new Set<string>();
  for (const call of type.getCallSignatures()) {
    const param = call.getParameters()[0];
    if (!param) continue;
    const pType = checker.getNonNullableType(
      checker.getTypeOfSymbolAtLocation(param, decl)
    );
    for (const p of checker.getPropertiesOfType(pType)) names.add(p.name);
  }
  return names;
}
