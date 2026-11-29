/**
 * @codex { "id": "pithy.ssr.build.not-found", "title": "Not-Found Document Identity", "category": "runtime", "risk": "medium" }
 *
 * The identity of the site-wide not-found document, in one place.
 *
 * Two independent SSG entry points emit a 404 — `generateStaticSite()` in
 * `./ssg.ts` and `buildSSG()` in `./vite-ssg.ts` — and they agreed only by
 * having the same literals typed into both. A disagreement would not fail any
 * test: each side would emit a self-consistent 404 at a different filename, and
 * the host would serve whichever one it looked for.
 *
 * Two constraints put this file HERE rather than under `shared/`:
 *
 * - It must have NO imports. `vite-ssg.ts` deliberately reaches the server
 *   modules through `vite.ssrLoadModule()` rather than statically, to avoid tsx
 *   resolution issues, so it cannot pick this up from `ssg.ts` without dragging
 *   that graph back in statically.
 * - knip does not count a use made from `src/build/**`, so a `shared/` module
 *   consumed only by the pipeline is reported as an unused export and fails the
 *   quality gate while being in active use.
 */

/** @codexApi {"parent":"pithy.ssr.build.not-found","name":"NOT_FOUND_OUTPUT","stability":"experimental","signature":"{ entry: '404.html'; renderPath: '/404'; linkBase: null }"} */
/**
 * How the site-wide not-found document is rendered and written.
 *
 * Netlify, Vercel, GitHub Pages and Cloudflare Pages serve a root `404.html`
 * for an unmatched URL with no per-host configuration. S3 serves it too, but
 * only once the bucket's static-website endpoint sets `ErrorDocument: 404.html`
 * — the file is the prerequisite either way, which is why the app's top-level
 * catch-all route is rendered into exactly that file.
 *
 * The three values are deliberately different from one another:
 *
 * - `entry` is a ROOT-level filename, not `pathToFilePath('/404')`. Nesting it
 *   as `404/index.html` would hide it from every host convention above.
 * - `renderPath` needs at least one path segment, because the router matcher
 *   requires a catch-all to consume one or more segments (PR #166) — `/` would
 *   not resolve to the catch-all at all.
 * - `linkBase` is `null`, which means "this document has NO fixed depth", and
 *   is not the same as `'/'`. Every other page is served at one known URL, so
 *   its `../` count is computable; the 404 is served at whatever URL the
 *   visitor mistyped, and a browser resolves relative URLs against the REQUEST
 *   rather than against the file's location on disk. Depth 0 is correct only
 *   for a request to `/nope` — `/nope/`, `/docs/whatever` and
 *   `/blog/2024/old-post` each need a different number of `../`, so no fixed
 *   value works and relativisation is disabled entirely (BUG-015).
 *
 * Two more things worth knowing about `renderPath`: when an app has BOTH a
 * real static `/404` route and a top-level catch-all, the App **shell** is
 * still rendered at `url: '/404'`, so the router matches the static route —
 * its layout chrome and `shellResult.head` merge into a document whose body
 * came from the catch-all. Separately, most static hosts resolve a request
 * for `/404` to `404.html` before `404/index.html`, so the app's own `/404`
 * page is shadowed by this generated file. No collision is reported because
 * the two entry keys (`404.html` vs `404/index.html`) differ.
 */
export const NOT_FOUND_OUTPUT = {
  entry: '404.html',
  renderPath: '/404',
  linkBase: null,
} as const;

/**
 * Does rendered page HTML carry any text a reader would see?
 *
 * Used to tell a real prerendered 404 from a shell-only one. A page that
 * portals its UI to `document.body` returns an inert placeholder, so the
 * injected markup is something like `<div></div>` — non-empty as a string,
 * empty as a page.
 *
 * `<script>` and `<style>` bodies are removed with their tags, not just their
 * angle brackets. Stripping tags alone left the CSS and JS BETWEEN them behind
 * and counted it as text, so a portal-style catch-all that also emitted scoped
 * styles into the outlet passed the guard and shipped the shell-only 404 anyway.
 *
 * Used by `buildSSG()` alone. Studio's exporter had a copy of this and no
 * longer does — it reads `textContent` from the band's DOM instead, because a
 * tag-strip regex stops at the first `>`, including one inside an attribute
 * value, and author content carries those far more often than the framework's
 * outlet HTML does. The earlier note here about "both exporters" and a
 * "byte-for-byte copy" outlived that change and sent readers looking for a
 * duplicate that no longer exists.
 *
 * WHAT YOU PASS MATTERS. The framework passes outlet content, shell excluded. A
 * caller that passes a whole page — navbar and footer included — is asking a
 * different question, and gets `true` for a body whose only words are its nav
 * labels.
 *
 * Text specifically, because every not-found page has words in it. An
 * image-only page would be reported as empty and skipped, which errs toward
 * leaving the host's 404 in place — the safe direction, and warned about.
 */
/** @codexApi {"parent":"pithy.ssr.build.not-found","name":"hasRenderedText","stability":"internal","signature":"(html: string) => boolean"} */
export function hasRenderedText(html: string): boolean {
  return (
    html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<[^>]*>/g, '')
      .trim() !== ''
  );
}
