/** @codex { "id": "pithy.shared.entry-segment", "title": "Export Entry Segment Escaping", "category": "runtime", "risk": "medium" } */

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
 * Only for a sink that rewrites its links to match — renaming a segment moves the
 * file without moving the href.
 *
 * The text stays raw, deliberately. A URL path is percent-decoded before it is
 * resolved, so `href="日本語/index.html"` requests a directory named `日本語` —
 * an entry named `%E6%97%A5…` is not that, and the link would 404. A raw name
 * is what the request decodes to, in the browser and on every static host.
 * Only what a filesystem or a URL parser cannot take is escaped, and a trailing
 * run of dots is escaped whole so a segment can never become `.`, `..`, or a
 * name Windows silently truncates.
 */
/** @codexApi {"parent":"pithy.shared.entry-segment","name":"escapeEntrySegment","stability":"stable","signature":"(segment: string) => string"} */
export function escapeEntrySegment(segment: string): string {
  const safe = Array.from(segment, escapeChar).join('');
  return safe.replace(/\.+$/, run => Array.from(run, hexEscape).join(''));
}
