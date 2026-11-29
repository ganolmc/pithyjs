/** @codex { "id": "pithy.ssr.entry-path", "title": "Static Export Entry Paths", "category": "runtime", "risk": "medium" } */

/**
 * Entry-name rules for static export sinks — `pithy-ssg` writing a file, the
 * studio writing a zip entry.
 *
 * {@link entryCollisionKey} applies to both. {@link escapeEntrySegment} applies
 * only to a sink that ALSO rewrites its own links: renaming a segment moves the
 * file without moving the href, and `pithy-ssg` rebases links from the raw
 * route (`makeLinksRelative`) or does not rebase at all, so escaping there would
 * emit a page whose links resolve to nothing. The studio can escape because it
 * rewrites hrefs into the same space it names entries in.
 *
 * Node-free by construction, so the `./browser` subpath can re-export it.
 */

/**
 * Punctuation a segment cannot carry verbatim when the same string is both an
 * entry name and a URL path: what a Windows path rejects, the separator, and
 * what a URL parser reads as structure rather than text (`#` opens a fragment,
 * `%` opens an escape). `~` is the escape marker itself, so it is escaped too
 * and the mapping stays one-to-one. Control characters and space are tested by
 * code point alongside these.
 */
const UNSAFE_SEGMENT_PUNCTUATION = '"#%*:<>?\\/|~';

function hexEscape(ch: string): string {
  return `~${ch.charCodeAt(0).toString(16).padStart(2, '0')}`;
}

// By code point rather than a character class: naming the control range in a
// regex needs a `no-control-regex` suppression to say the same thing.
function escapeChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code <= 0x20 || code === 0x7f) return hexEscape(ch);
  return UNSAFE_SEGMENT_PUNCTUATION.includes(ch) ? hexEscape(ch) : ch;
}

/**
 * Make one path segment usable verbatim as an entry name AND inside an href.
 *
 * Only for a sink that rewrites its links to match — see the module docblock.
 *
 * The text stays raw, deliberately. A URL path is percent-decoded before it is
 * resolved, so `href="日本語/index.html"` requests a directory named `日本語` —
 * an entry named `%E6%97%A5…` is not that, and the link would 404. A raw name
 * is what the request decodes to, in the browser and on every static host.
 * Only what a filesystem or a URL parser cannot take is escaped, and a trailing
 * run of dots is escaped whole so a segment can never become `.`, `..`, or a
 * name Windows silently truncates.
 */
/** @codexApi {"parent":"pithy.ssr.entry-path","name":"escapeEntrySegment","stability":"stable","signature":"(segment: string) => string"} */
export function escapeEntrySegment(segment: string): string {
  const safe = Array.from(segment, escapeChar).join('');
  return safe.replace(/\.+$/, run => Array.from(run, hexEscape).join(''));
}

/**
 * Key that two entry paths collide under.
 *
 * Folded and normalized because the check has to hold on the filesystem that
 * *extracts* the output, not the one that produced it: `About/` and `about/`,
 * or NFC `café/` and NFD `café/`, are two names on ext4 and one file on APFS
 * and NTFS. Comparing raw strings finds neither. Both separators, because
 * `path.resolve` on Win32 reads `foo\bar` as two components. Trailing dots and
 * spaces, because Win32 drops them from every component — so `foo./` and `foo/`
 * are one directory there, and a component left empty by that trim (`.../`)
 * drops out of the path entirely.
 *
 * Upper-then-lower rather than `toLowerCase()`: lowercasing is not case
 * folding, and leaves Greek `ς` and `σ` apart where a case-insensitive volume
 * puts them together. Normalized on both sides of the fold, since folding can
 * itself denormalize.
 *
 * This only ever reports; it never renames. A key that folds too much costs an
 * export the caller can fix by renaming a page, where one that folds too little
 * costs a page nobody notices is missing. `straße`/`strasse` is the visible
 * price: NTFS keeps those apart, this rejects them.
 */
/** @codexApi {"parent":"pithy.ssr.entry-path","name":"entryCollisionKey","stability":"stable","signature":"(entryPath: string) => string"} */
export function entryCollisionKey(entryPath: string): string {
  return entryPath
    .split(/[\\/]+/)
    .map(segment => segment.replace(/[. ]+$/, ''))
    .filter(Boolean)
    .join('/')
    .normalize('NFC')
    .toUpperCase()
    .toLowerCase()
    .normalize('NFC');
}
