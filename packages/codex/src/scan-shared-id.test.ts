import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scan } from './scan';

/**
 * Scanner-level coverage for one component id declared by several files.
 *
 * `combineFingerprints` is unit-tested on its own, but that leaves the
 * AGGREGATION untested: deleting the per-id collection in `scan` and going back
 * to last-file-wins kept every test green while restoring the original bug.
 * These drive `scan()` itself.
 */
const ID = 'test.shared.component';

// The annotation marker is assembled at runtime so the literal marker is never
// contiguous in THIS file's source. The repository scanner globs every package
// source file, which includes this test: written literally, the template below
// was parsed as a real annotation and produced a committed codex entry whose id
// was the un-interpolated placeholder.
//
// Note also that no comment here may contain a recursive glob, because the
// leading slash-star-star opens a JSDoc block as far as the annotation parser
// is concerned and would swallow the lines beneath it.
const AT = '@' + 'codex';

// NB: the body must be real CODE, not a comment. `normalizeSourceContent`
// strips every comment that is not a `@codex` JSDoc block, so a comment-only
// edit legitimately leaves the digest unchanged and would make this test lie.
const source = (fnName: string, body: string) =>
  [
    `/** ${AT}`,
    '{',
    `  "id": "${ID}",`,
    '  "title": "Shared Id Fixture",',
    '  "category": "runtime"',
    '}',
    '*/',
    '',
    `/** ${AT}Api {"parent":"${ID}","name":"${fnName}","stability":"stable","signature":"() => void"} */`,
    `export function ${fnName}(): void {`,
    `  ${body}`,
    '  void marker;',
    '}',
    '',
  ].join('\n');

let root: string;
let files: string[];

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'codex-shared-id-'));
  mkdirSync(path.join(root, 'packages', 'fixture', 'src'), { recursive: true });
  files = ['alpha', 'beta', 'gamma'].map(name => {
    const file = path.join(root, 'packages', 'fixture', 'src', `${name}.ts`);
    writeFileSync(file, source(name, `const marker = '${name}-original';`));
    return file;
  });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const hashOf = async (order: string[]): Promise<string> => {
  const candidates = await scan(root, order);
  const entry = candidates.find(c => c.id === ID);
  expect(entry, `no candidate for ${ID}`).toBeDefined();
  return entry!.hash as string;
};

describe("scan() given only SOME of an id's files (sync --changed-only)", () => {
  it('still aggregates every declaration, not just the changed one', async () => {
    // `sync --changed-only` passes just the files git reports as changed. For a
    // shared id that is a partial view: the fingerprint would cover only the
    // changed declarations, and `buildEntryFromScan` replaces the entry's whole
    // API list with whatever the scan produced — so editing one of
    // `pithy.doctor.rules`' 22 files would delete the other 21 files' APIs.
    const full = await scan(root, files);
    const fromOne = await scan(root, [files[0]]);

    const fullEntry = full.find(c => c.id === ID);
    const partialEntry = fromOne.find(c => c.id === ID);
    expect(partialEntry, 'no candidate from the partial scan').toBeDefined();

    // Same fingerprint: the partial scan pulled in the other declarations.
    expect(partialEntry!.hash).toBe(fullEntry!.hash);

    // And the full API list survives, rather than collapsing to one file's.
    const names = (partialEntry!.apis ?? []).map(a => a.name).sort();
    expect(names).toEqual(['alpha', 'beta', 'gamma']);
  });

  it('reflects a change made to a file that is NOT in the changed set', async () => {
    const before = await scan(root, [files[0]]);
    const beforeHash = before.find(c => c.id === ID)!.hash;

    // Edit gamma, but hand the scanner only alpha — as git would after a commit
    // touching alpha alone. The aggregate must still notice gamma.
    writeFileSync(files[2], source('gamma', `const marker = 'gamma-EDITED';`));
    try {
      const after = await scan(root, [files[0]]);
      expect(after.find(c => c.id === ID)!.hash).not.toBe(beforeHash);
    } finally {
      writeFileSync(
        files[2],
        source('gamma', `const marker = 'gamma-original';`)
      );
    }
  });
});

describe('scan() with one @codex id declared by several files', () => {
  it('produces the same fingerprint whatever order the files arrive in', async () => {
    const forward = await hashOf(files);
    const reversed = await hashOf([...files].reverse());
    const rotated = await hashOf([files[1], files[2], files[0]]);

    expect(reversed).toBe(forward);
    expect(rotated).toBe(forward);
  });

  it('changes the fingerprint when ANY declaring file changes', async () => {
    const before = await hashOf(files);

    for (const file of files) {
      const name = path.basename(file, '.ts');
      writeFileSync(file, source(name, `const marker = '${name}-EDITED';`));
      const after = await hashOf(files);
      // Restore before asserting so a failure cannot poison the next iteration.
      writeFileSync(file, source(name, `const marker = '${name}-original';`));

      expect(
        after,
        `editing ${name}.ts left the fingerprint unchanged — last-file-wins is back`
      ).not.toBe(before);
    }

    expect(await hashOf(files)).toBe(before);
  });
});
