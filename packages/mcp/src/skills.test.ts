import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packSkills } from '@pithyjs/skills-pack/generate';
import { describe, expect, it } from 'vitest';

import {
  bundledSkillsDir,
  installSkills,
  readProjectVersions,
  skillsMismatch,
} from './skills.js';
import { PACKAGE_DIR, REPO_ROOT } from './test-support/repo.js';

const SKILLS_PACK = join(REPO_ROOT, 'packages/skills-pack');

const temp = (prefix: string) => mkdtempSync(join(tmpdir(), prefix));

function write(file: string, data: string) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

/** A project with `deps` installed under node_modules. */
function project(deps: Record<string, string>) {
  const dir = temp('pithy-skills-project-');
  for (const [name, version] of Object.entries(deps)) {
    write(
      join(dir, 'node_modules', name, 'package.json'),
      JSON.stringify({ name, version })
    );
  }
  return dir;
}

/** A bundle with two skills and a manifest naming `versions`. */
function bundle(versions: Record<string, string>, tag = 'v1') {
  const dir = temp('pithy-skills-bundle-');
  write(join(dir, 'pithy-signals', 'SKILL.md'), `signals ${tag}\n`);
  write(join(dir, 'pithy-router', 'SKILL.md'), `router ${tag}\n`);
  write(
    join(dir, 'pithyjs-skills.json'),
    `${JSON.stringify({ versions }, null, 2)}\n`
  );
  return dir;
}

function files(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else
        out[relative(dir, p).split('\\').join('/')] = readFileSync(p, 'utf8');
    }
  };
  walk(dir);
  return out;
}

const BUNDLED = {
  '@pithyjs/core': '0.1.0-beta.23',
  '@pithyjs/ui-kit': '1.0.0-beta.29',
};

describe('readProjectVersions', () => {
  it('reads installed versions and omits packages that are not installed', () => {
    const dir = project({ '@pithyjs/core': '0.1.0-beta.30' });
    expect(
      readProjectVersions(dir, ['@pithyjs/core', '@pithyjs/ui-kit'])
    ).toEqual({ '@pithyjs/core': '0.1.0-beta.30' });
  });

  it('finds a package hoisted to a parent node_modules, the nearest first, like Node', () => {
    const root = project({
      '@pithyjs/core': '0.1.0-beta.30',
      '@pithyjs/router': '0.1.0-beta.9',
    });
    const app = join(root, 'apps', 'site');
    write(
      join(app, 'node_modules/@pithyjs/router/package.json'),
      JSON.stringify({ version: '0.1.0-beta.12' })
    );
    expect(
      readProjectVersions(app, ['@pithyjs/core', '@pithyjs/router'])
    ).toEqual({
      '@pithyjs/core': '0.1.0-beta.30',
      '@pithyjs/router': '0.1.0-beta.12',
    });
  });

  it.each([
    ['finds the real workspace root through a symlink', undefined],
    [
      'ignores the symlink parent node_modules',
      '0.1.0-beta.1' as string | undefined,
    ],
  ])('%s, as Node does', (_label, aliasParentCore) => {
    const root = project({ '@pithyjs/core': '0.2.0-beta.3' });
    const app = join(root, 'apps', 'site');
    mkdirSync(app, { recursive: true });
    const aliasParent = project(
      aliasParentCore ? { '@pithyjs/core': aliasParentCore } : {}
    );
    const alias = join(aliasParent, 'site');
    symlinkSync(app, alias);
    expect(readProjectVersions(alias, ['@pithyjs/core'])).toEqual({
      '@pithyjs/core': '0.2.0-beta.3',
    });
  });

  it('omits a package whose package.json is corrupt', () => {
    const dir = project({});
    write(join(dir, 'node_modules/@pithyjs/core/package.json'), '{nope');
    expect(readProjectVersions(dir, ['@pithyjs/core'])).toEqual({});
  });
});

describe('installSkills', () => {
  // A real workspace app with core hoisted to its root, reached by a symlink
  // whose parent holds another core.
  function aliasedApp(rootCore: string, aliasParentCore: string) {
    const root = project({ '@pithyjs/core': rootCore });
    const app = join(root, 'apps', 'site');
    mkdirSync(app, { recursive: true });
    const alias = join(project({ '@pithyjs/core': aliasParentCore }), 'site');
    symlinkSync(app, alias);
    return alias;
  }

  it('installs through a symlink when the core the app loads matches', () => {
    const alias = aliasedApp('0.1.0-beta.30', '0.2.0-beta.1');
    expect(
      installSkills({ projectDir: alias, bundleDir: bundle(BUNDLED) }).ok
    ).toBe(true);
  });

  it('refuses through a symlink when the core the app loads does not match', () => {
    const alias = aliasedApp('0.2.0-beta.1', '0.1.0-beta.30');
    const r = installSkills({ projectDir: alias, bundleDir: bundle(BUNDLED) });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('0.2.0-beta.1');
    expect(existsSync(join(alias, '.claude'))).toBe(false);
  });

  it('writes every bundled file and the manifest under .claude/skills', () => {
    const dir = project({ '@pithyjs/core': '0.1.0-beta.40' });
    const from = bundle(BUNDLED);
    const r = installSkills({ projectDir: dir, bundleDir: from });
    expect(r.ok).toBe(true);
    expect(files(join(dir, '.claude/skills'))).toEqual(files(from));
    expect(r.written.sort()).toEqual(Object.keys(files(from)).sort());
  });

  it('refuses, writing nothing, when no package the skills describe is installed', () => {
    const dir = project({ 'left-pad': '1.0.0' });
    const r = installSkills({ projectDir: dir, bundleDir: bundle(BUNDLED) });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/@pithyjs\/core/);
    expect(r.message).toMatch(/--force/);
    expect(existsSync(join(dir, '.claude'))).toBe(false);
  });

  it('refuses on a release-line mismatch, naming the package and both versions', () => {
    const dir = project({
      '@pithyjs/core': '0.1.0-beta.30',
      '@pithyjs/ui-kit': '1.1.0',
    });
    const r = installSkills({ projectDir: dir, bundleDir: bundle(BUNDLED) });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/@pithyjs\/ui-kit/);
    expect(r.message).toMatch(/1\.1\.0/);
    expect(r.message).toMatch(/1\.0\.0-beta\.29/);
    expect(r.message).toMatch(/@pithyjs\/mcp/);
    expect(r.message).not.toMatch(/@pithyjs\/core/);
    expect(existsSync(join(dir, '.claude'))).toBe(false);
  });

  it('treats a stable release as another line than its prerelease', () => {
    const dir = project({ '@pithyjs/core': '0.1.0' });
    const r = installSkills({
      projectDir: dir,
      bundleDir: bundle({ '@pithyjs/core': '0.1.0-beta.3' }),
    });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/0\.1\.0-beta\.3/);
  });

  it('installs past either refusal with force', () => {
    const none = project({});
    expect(
      installSkills({
        projectDir: none,
        bundleDir: bundle(BUNDLED),
        force: true,
      }).ok
    ).toBe(true);
    const other = project({ '@pithyjs/core': '0.2.0' });
    expect(
      installSkills({
        projectDir: other,
        bundleDir: bundle(BUNDLED),
        force: true,
      }).ok
    ).toBe(true);
    expect(
      existsSync(join(other, '.claude/skills/pithy-signals/SKILL.md'))
    ).toBe(true);
  });

  it('overwrites an earlier install and leaves other skills alone', () => {
    const dir = project({ '@pithyjs/core': '0.1.0-beta.23' });
    installSkills({ projectDir: dir, bundleDir: bundle(BUNDLED, 'old') });
    write(join(dir, '.claude/skills/mine/SKILL.md'), 'mine\n');
    const from = bundle(
      { ...BUNDLED, '@pithyjs/core': '0.1.0-beta.24' },
      'new'
    );
    expect(installSkills({ projectDir: dir, bundleDir: from }).ok).toBe(true);
    expect(files(join(dir, '.claude/skills'))).toEqual({
      ...files(from),
      'mine/SKILL.md': 'mine\n',
    });
  });

  it('fails with a message when the bundle is missing', () => {
    const r = installSkills({
      projectDir: project({ '@pithyjs/core': '0.1.0-beta.23' }),
      bundleDir: join(temp('pithy-skills-none-'), 'skills'),
    });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/bundled skills/);
  });
});

describe('skillsMismatch', () => {
  const installed = (manifest: string | null, deps: Record<string, string>) => {
    const dir = project(deps);
    if (manifest !== null)
      write(join(dir, '.claude/skills/pithyjs-skills.json'), manifest);
    return dir;
  };
  const manifest = (versions: Record<string, string>) =>
    JSON.stringify({ versions });

  it('is null when no skills are installed', () => {
    expect(skillsMismatch(installed(null, { '@pithyjs/core': '9.0.0' }))).toBe(
      null
    );
  });

  it('is null when every installed package is on the skills’ release line', () => {
    expect(
      skillsMismatch(
        installed(manifest(BUNDLED), { '@pithyjs/core': '0.1.0-beta.31' })
      )
    ).toBe(null);
  });

  it('ignores a package the skills name that the project does not install', () => {
    expect(
      skillsMismatch(
        installed(manifest(BUNDLED), { '@pithyjs/ui-kit': '1.0.5-beta.1' })
      )
    ).toBe(null);
  });

  it('names each mismatching package and the install command', () => {
    const msg = skillsMismatch(
      installed(manifest(BUNDLED), {
        '@pithyjs/core': '0.2.0-beta.1',
        '@pithyjs/ui-kit': '1.0.0',
      })
    );
    expect(msg).toMatch(/@pithyjs\/core 0\.1\.0-beta\.23/);
    expect(msg).toMatch(/0\.2\.0-beta\.1/);
    expect(msg).toMatch(/@pithyjs\/ui-kit/);
    expect(msg).toMatch(/npx @pithyjs\/mcp skills install/);
    expect(msg).not.toMatch(/\n/);
  });

  it('is null, and does not throw, on a corrupt or odd manifest', () => {
    for (const m of [
      '{nope',
      'null',
      '[]',
      '{"versions":3}',
      '{"versions":{"@pithyjs/core":7}}',
    ]) {
      expect(skillsMismatch(installed(m, { '@pithyjs/core': '0.2.0' }))).toBe(
        null
      );
    }
  });
});

describe('bundled skills', () => {
  const run = (out: string) =>
    spawnSync(
      process.execPath,
      [join(PACKAGE_DIR, 'scripts/build-skills.mjs'), out],
      { encoding: 'utf8' }
    );

  it('are the committed SKILL.md files and the zip’s manifest, byte for byte, every build', () => {
    const a = join(temp('pithy-skills-a-'), 'skills');
    const b = join(temp('pithy-skills-b-'), 'skills');
    expect(run(a).status).toBe(0);
    expect(run(b).status).toBe(0);
    const built = files(a);
    expect(files(b)).toEqual(built);

    const names = readdirSync(join(SKILLS_PACK, 'skills')).filter(n =>
      n.startsWith('pithy-')
    );
    expect(names).toHaveLength(5);
    for (const n of names) {
      expect(
        readFileSync(join(a, n, 'SKILL.md')).equals(
          readFileSync(join(SKILLS_PACK, 'skills', n, 'SKILL.md'))
        )
      ).toBe(true);
    }
    expect(Object.keys(built).sort()).toEqual(
      [...names.map(n => `${n}/SKILL.md`), 'pithyjs-skills.json'].sort()
    );

    const manifest = readFileSync(join(a, 'pithyjs-skills.json'));
    const { versions } = JSON.parse(manifest.toString('utf8'));
    const core = JSON.parse(
      readFileSync(join(REPO_ROOT, 'packages/core/package.json'), 'utf8')
    );
    expect(versions['@pithyjs/core']).toBe(core.version);
    // The zip STOREs its entries, so the manifest's bytes appear verbatim.
    expect(packSkills(SKILLS_PACK, versions).includes(manifest)).toBe(true);
  });

  it('ship in dist next to the module', () => {
    const dir = bundledSkillsDir();
    expect(dir).toBe(fileURLToPath(new URL('./skills/', import.meta.url)));
    expect(
      existsSync(join(PACKAGE_DIR, 'dist/skills/pithyjs-skills.json'))
    ).toBe(true);
  });
});
