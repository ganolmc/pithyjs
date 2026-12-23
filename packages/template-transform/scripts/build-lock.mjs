// A lock that builds of one package take turns on. Each holder creates the
// next `lock.<n>`, by hard-linking a file already holding its pid, so a lock
// never exists empty; it is done once `free.<n>` exists or that pid is gone.
// A build never deletes a lock another may hold: a higher number supersedes
// it, and only one contender can create each number.
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  linkSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const numbered = (dir, prefix) =>
  readdirSync(dir).flatMap(e => {
    const m = e.match(new RegExp(`^${prefix}\\.(\\d+)$`));
    return m ? [Number(m[1])] : [];
  });
const latest = dir => Math.max(0, ...numbered(dir, 'lock'));
const signals = pid => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
// null: gone. Otherwise `{ error }` when unreadable.
const stateOf = (proc, e) => {
  let stat;
  try {
    stat = readFileSync(join(proc, e, 'stat'), 'utf8');
  } catch (err) {
    return err.code === 'ENOENT' || err.code === 'ESRCH'
      ? null
      : { error: err.code };
  }
  const [state, , pgrp] = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return { running: state !== 'Z', pgrp: Number(pgrp) };
};
// The members of group `pgid` in one /proc listing, each mapped to whether it
// is still running, and the processes whose status cannot be read.
const members = (proc, pgid) => {
  const found = new Map();
  const unreadable = [];
  for (const e of readdirSync(proc)) {
    if (!/^\d+$/.test(e)) continue;
    const s = stateOf(proc, e);
    if (s?.error) unreadable.push(`${join(proc, e, 'stat')}: ${s.error}`);
    else if (s?.pgrp === pgid) found.set(e, s.running);
  }
  return { found, unreadable };
};
// Linux keeps an exited process, in state Z, until its parent reaps it, and
// a container's PID 1 may never reap. Elsewhere, or without /proc, true.
// An unreadable holder counts as running; an unreadable other process, in a
// group otherwise gone, is an error, since it may be a member.
// `between` runs between a group's two listings, for tests.
export function livesIn(pid, { group = false, proc = '/proc', between } = {}) {
  if (!existsSync(proc)) return true;
  const own = stateOf(proc, String(pid));
  if (own?.error) return true;
  if (!group) return !!own?.running;
  // A process forked while one listing is read can be missing from it: the
  // group is gone only when a second listing finds no member the first
  // did not, and none running.
  const first = members(proc, pid).found;
  if ([...first.values()].some(Boolean)) return true;
  between?.();
  const { found: second, unreadable } = members(proc, pid);
  if ([...second].some(([e, running]) => running || !first.has(e))) return true;
  if (unreadable.length)
    throw new Error(
      `cannot tell whether build ${pid}'s process group has exited: ${unreadable.join(', ')}`
    );
  return false;
}
// A build leads its own process group (build-package.mjs); its children
// keep the lock after it dies.
const alive = pid =>
  (process.platform !== 'win32' &&
    signals(-pid) &&
    livesIn(pid, { group: true })) ||
  (signals(pid) && livesIn(pid));
const sleep = ms =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// undefined: superseded while we looked; ask again.
function isDone(dir, n) {
  if (existsSync(join(dir, `free.${n}`))) return true;
  let pid;
  try {
    pid = Number.parseInt(readFileSync(join(dir, `lock.${n}`), 'utf8'), 10);
  } catch (e) {
    if (e.code === 'ENOENT') return undefined;
    throw new Error(
      `cannot read the build lock ${join(dir, `lock.${n}`)}: ${e.code}`
    );
  }
  // Not one this script wrote: nothing can be waiting on it.
  if (!Number.isInteger(pid) || pid <= 0) return true;
  return !alive(pid);
}

/** Waits for the lock in `dir`; returns its release. */
export function acquireLock(dir, { timeout = 600_000, onTimeout } = {}) {
  const deadline = Date.now() + timeout;
  const tmp = join(dir, `tmp-${randomUUID()}`);
  writeFileSync(tmp, `${process.pid}\n`);
  try {
    for (;;) {
      if (Date.now() > deadline) {
        onTimeout?.();
        throw new Error(`timed out waiting for the build lock in ${dir}`);
      }
      const n = latest(dir);
      const done = n === 0 || isDone(dir, n);
      if (done) {
        const mine = n + 1;
        try {
          linkSync(tmp, join(dir, `lock.${mine}`));
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
          continue;
        }
        // A contender that read an old number can recreate one the cleanup
        // below removed; a higher lock means it is not ours.
        if (latest(dir) === mine) {
          for (const prefix of ['lock', 'free'])
            for (const k of numbered(dir, prefix))
              if (k < n) rmSync(join(dir, `${prefix}.${k}`), { force: true });
          // Unmarked, the lock lasts as long as the holder's process group.
          return (marked = true) =>
            marked && writeFileSync(join(dir, `free.${mine}`), '');
        }
        rmSync(join(dir, `lock.${mine}`), { force: true });
        continue;
      }
      sleep(done === false ? 100 : 5);
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}
