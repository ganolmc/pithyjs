/** @codex
{
  "id": "pithy.ssr.build.shell-head",
  "title": "SSG App-Shell Head Bridge",
  "category": "feature",
  "risk": "medium"
}
*/

/**
 * Carry the head an app declares in its HTML shell into the SSG artifact.
 *
 * SSG builds its `<head>` from scratch rather than from `index.html`, so a
 * `<title>` or description written there reached the dev server and `vite
 * build` but never the static output — the shipping page had no title element
 * at all and an empty search snippet.
 *
 * Links are carried only for relations whose target the build actually emits.
 * Static output copies the app's `publicDir`, so a favicon resolves; the build
 * pipeline owns stylesheets and preloads, and copying the shell's versions of
 * those would point at files it never writes.
 *
 * The shell is parsed with happy-dom rather than by regex. `buildSSG()` already
 * cannot run without it (rendering needs the DOM), so this adds no requirement,
 * and it is the difference between handling entities, implicit `<head>` and
 * attribute quoting correctly and approximating all three.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'module';

import type {
  HeadState,
  MetaTag,
  LinkTag,
  CrossOrigin,
} from '../shared/types.js';
import { mergeHead } from '../shared/shell-helpers.js';

const require = createRequire(import.meta.url);

interface ShellDocument {
  title: string;
  head: {
    querySelectorAll: (selector: string) => Iterable<ShellElement>;
  };
}

interface ShellElement {
  getAttribute: (name: string) => string | null;
}

interface ShellWindow {
  document: ShellDocument;
  happyDOM?: { close: () => Promise<void> | void };
  close?: () => void;
}

/**
 * Meta names the shell must not hand over.
 *
 * `htmlShell` emits its own charset and viewport before rendering head state,
 * so carrying these would duplicate them — and a second `<meta charset>` is
 * invalid, not merely redundant.
 */
const SHELL_OWNED_META = new Set(['viewport']);

/**
 * Link relations worth carrying into a static page.
 *
 * An allowlist, because the cost of a wrong entry is a reference to a file the
 * artifact never ships. These resolve against the copied `publicDir`; anything
 * the build emits itself — stylesheets, preloads, modulepreloads — is excluded
 * because output that inlines its own CSS has no such file to point at.
 */
const CARRIED_LINK_RELS = new Set([
  'icon',
  'shortcut icon',
  'apple-touch-icon',
  'mask-icon',
  'manifest',
]);

/**
 * Named entities the DOM leaves undecoded, which would ship as visible source.
 *
 * happy-dom resolves `&amp;`, `&nbsp;` and numeric/hex references but not the
 * rest of the HTML5 table, so `&mdash;` survives parsing and is then escaped
 * again at render, putting a literal `&amp;mdash;` in the browser tab. The
 * leftovers cannot simply be decoded here: the parser has already consumed one
 * layer, so `&amp;mdash;` arrives as `&mdash;` and decoding it again would
 * corrupt text that was correct. Reported instead of guessed.
 */
function warnUndecodedEntities(where: string, value: string): void {
  const residual = value.match(/&[a-zA-Z][a-zA-Z0-9]*;/g);
  if (!residual) return;
  console.warn(
    `  Warning: the app shell's ${where} contains ${[...new Set(residual)].join(', ')}, ` +
      `which the HTML parser does not decode.\n` +
      `  If the symbol was meant, write the character itself or a numeric ` +
      `reference such as &#8212;. If the literal text was meant, it already ` +
      `renders correctly and this warning does not apply — the two are ` +
      `indistinguishable after parsing.`
  );
}

function readLink(el: ShellElement): LinkTag | undefined {
  const rel = el.getAttribute('rel');
  const href = el.getAttribute('href');
  if (rel === null || href === null) return undefined;
  if (!CARRIED_LINK_RELS.has(rel.toLowerCase())) return undefined;

  const link: LinkTag = { rel, href };
  const type = el.getAttribute('type');
  if (type !== null) link.type = type;
  const media = el.getAttribute('media');
  if (media !== null) link.media = media;
  // `sizes` picks which icon a browser uses when a shell declares several, so
  // dropping it silently changes the chosen icon rather than losing a hint.
  const sizes = el.getAttribute('sizes');
  if (sizes !== null) link.sizes = sizes;
  const crossorigin = el.getAttribute('crossorigin');
  if (crossorigin === 'anonymous' || crossorigin === 'use-credentials') {
    link.crossorigin = crossorigin satisfies CrossOrigin;
  }
  return link;
}

function readMeta(el: ShellElement): MetaTag | undefined {
  const content = el.getAttribute('content');
  if (content === null) return undefined;

  const name = el.getAttribute('name');
  if (name !== null) {
    if (SHELL_OWNED_META.has(name.toLowerCase())) return undefined;
    return { name, content };
  }

  const property = el.getAttribute('property');
  if (property !== null) return { property, content };

  return undefined;
}

/** @codexApi {"parent":"pithy.ssr.build.shell-head","name":"parseShellHead","stability":"experimental","signature":"(html: string) => Partial<HeadState>"} */
/**
 * Parse the carried head values out of an HTML shell.
 *
 * @param html - Contents of the app's shell document.
 * @returns Title, meta and link entries worth carrying, empty when there are none.
 */
export function parseShellHead(html: string): Partial<HeadState> {
  let Window: new (options?: { url?: string }) => ShellWindow;
  try {
    Window = (require('happy-dom') as { Window: typeof Window }).Window;
  } catch {
    console.warn(
      `  Warning: happy-dom could not be loaded, so the app shell's head was ` +
        `not carried into the output. Pages that name themselves are ` +
        `unaffected; the rest ship untitled.`
    );
    return {};
  }

  const window = new Window();
  try {
    const doc = window.document as ShellDocument & {
      write?: (markup: string) => void;
    };
    if (typeof doc.write !== 'function') {
      console.warn(
        `  Warning: the DOM implementation exposes no document.write, so the ` +
          `app shell's head was not carried into the output.`
      );
      return {};
    }
    doc.write(html);

    const title = doc.title.replace(/\s+/g, ' ').trim();
    if (title.length > 0) warnUndecodedEntities('<title>', title);

    const meta: MetaTag[] = [];
    for (const el of doc.head.querySelectorAll('meta')) {
      const tag = readMeta(el);
      if (tag) {
        warnUndecodedEntities(
          `<meta ${tag.name ?? tag.property}> content`,
          tag.content
        );
        meta.push(tag);
      }
    }

    const link: LinkTag[] = [];
    for (const el of doc.head.querySelectorAll('link')) {
      const tag = readLink(el);
      if (tag) link.push(tag);
    }

    return {
      ...(title.length > 0 ? { title } : {}),
      ...(meta.length > 0 ? { meta } : {}),
      ...(link.length > 0 ? { link } : {}),
    };
  } finally {
    void window.happyDOM?.close();
  }
}

/** Options for {@link readShellHead}. */
/** @codexApi {"parent":"pithy.ssr.build.shell-head","name":"ReadShellHeadOptions","stability":"experimental","signature":"interface ReadShellHeadOptions"} */
export interface ReadShellHeadOptions {
  /** Shell filename relative to `root` (default: `index.html`). */
  shellFile?: string;
  /**
   * Run the shell through Vite before parsing.
   *
   * `%VITE_*%` placeholders and `transformIndexHtml` plugin hooks are what dev
   * and `vite build` render. Skipping them carries a literal `%VITE_APP_TITLE%`
   * into the artifact and diverges from every other way the app is built.
   *
   * Called once for the whole build, and `buildSSG()` passes `/` as the URL, so
   * a plugin whose `transformIndexHtml` varies by URL contributes its `/`
   * variant to every page.
   */
  transform?: (html: string) => Promise<string>;
}

/** @codexApi {"parent":"pithy.ssr.build.shell-head","name":"readShellHead","stability":"experimental","signature":"(root: string, options?: ReadShellHeadOptions) => Promise<Partial<HeadState>>"} */
/**
 * Read the head an app declares in its HTML shell.
 *
 * An app with no shell file has nothing to carry and is not an error. A shell
 * that exists but cannot be read or transformed is: `vite build` fails when a
 * `transformIndexHtml` hook throws, and continuing here would report success
 * while writing the untitled page this module exists to prevent.
 *
 * @param root - App root directory.
 * @param options - See {@link ReadShellHeadOptions}.
 * @returns Carried head values, empty when there is no shell file.
 * @throws When the shell exists but cannot be read or transformed.
 */
export async function readShellHead(
  root: string,
  options?: ReadShellHeadOptions
): Promise<Partial<HeadState>> {
  const shellPath = resolve(root, options?.shellFile ?? 'index.html');
  if (!existsSync(shellPath)) return {};

  try {
    const raw = readFileSync(shellPath, 'utf-8');
    const html = options?.transform ? await options.transform(raw) : raw;
    return parseShellHead(html);
  } catch (err) {
    throw new Error(
      `Could not read the app shell at ${shellPath}: ` +
        `${err instanceof Error ? err.message : String(err)}`
    );
  }
}

/**
 * Drop shell-file links for any relation a later layer also declares.
 *
 * Deliberately coarser than the `rel`+`href` identity `head()` merges on, and
 * for a different question: not "is this the same link" but "who owns this
 * relation". Two `<link rel="icon">` lets the browser choose by rules the page
 * cannot see, so a page declaring one must displace the shell's whole icon
 * set — including a multi-`sizes` set, which is coherent only as a set.
 * Relations no later layer claims are untouched.
 */
function withoutClaimedRels(
  shellFile: readonly LinkTag[],
  claimed: readonly LinkTag[]
): LinkTag[] {
  const rels = new Set(claimed.map(link => link.rel.toLowerCase()));
  return shellFile.filter(link => !rels.has(link.rel.toLowerCase()));
}

/** @codexApi {"parent":"pithy.ssr.build.shell-head","name":"resolvePageHead","stability":"experimental","signature":"(shellFile: Partial<HeadState>, shell: Partial<HeadState>, page: Partial<HeadState>) => HeadState"} */
/**
 * Layer a page's head over the app shell's, over the shell file's.
 *
 * Precedence for the title is page, then app shell, then shell file — so a
 * route that names itself still wins, and one that names nothing inherits
 * rather than shipping untitled. Meta follows the same precedence via
 * `mergeHead`; links the shell file carries yield per relation, since two
 * `<link rel="icon">` lets the shell's beat the page's on rules the page
 * cannot see.
 *
 * @param shellFile - Head values read from the app's HTML shell.
 * @param shell - Head state from the App shell render.
 * @param page - Head state from the page render.
 * @returns The merged head state.
 */
export function resolvePageHead(
  shellFile: Partial<HeadState>,
  shell: Partial<HeadState>,
  page: Partial<HeadState>
): HeadState {
  const claimed = [...(shell.link ?? []), ...(page.link ?? [])];
  const carried = {
    ...shellFile,
    link: withoutClaimedRels(shellFile.link ?? [], claimed),
  };
  return mergeHead(mergeHead(carried, shell), page);
}
