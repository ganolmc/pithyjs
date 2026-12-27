/** @codex
{
  "id": "pithy.ssr.shared.head",
  "title": "Head API for SEO",
  "category": "feature"
}
*/

/**
 * @pithyjs/ssr - Head API
 *
 * Functions for managing document head (title, meta, links) during SSR and on client.
 * On server: collects head state in SSR context
 * On client: manipulates DOM directly
 */

import type {
  HeadConfig,
  HeadState,
  MetaTag,
  LinkTag,
  ScriptTag,
  BaseTag,
} from './types.js';
import { escapeHtml } from '@pithyjs/shared';

// =============================================================================
// Context Access (lazy binding for environment separation)
// =============================================================================

// The context getter is set lazily by the server module.
// This pattern keeps server code (AsyncLocalStorage) out of the client bundle.
// If head.ts directly imported from server/context.ts, bundlers would include
// Node.js-specific code in browser builds, causing runtime errors.

let _getSSRContext:
  | (() => import('./types.js').SSRContext | undefined)
  | undefined;

/**
 * Get SSR context if available.
 *
 * Returns undefined on client (no context getter set) or when called
 * outside of runWithSSRContext() on server.
 */
function getContext(): import('./types.js').SSRContext | undefined {
  if (!_getSSRContext) {
    // On client: context getter is never set, so head() updates DOM directly
    // On server: context getter is set when '@pithyjs/ssr/server' is imported
    return undefined;
  }
  return _getSSRContext();
}

/** @codexApi {"parent":"pithy.ssr.shared.head","name":"setContextGetter","stability":"stable","signature":"(getter: () => SSRContext | undefined) => void"} */
/**
 * Wire up SSR context access for the head() function.
 *
 * Called automatically when '@pithyjs/ssr/server' is imported.
 * This bridges the shared head module to the server's AsyncLocalStorage-based
 * context without creating a direct import dependency.
 *
 * @internal
 */
export function setContextGetter(
  getter: () => import('./types.js').SSRContext | undefined
): void {
  _getSSRContext = getter;
}

// =============================================================================
// Meta Tag Deduplication
// =============================================================================

/**
 * Get unique key for a meta tag (for deduplication)
 */
function getMetaKey(meta: MetaTag): string {
  if (meta.charset) return 'charset';
  if (meta.httpEquiv) return `http-equiv:${meta.httpEquiv}`;
  if (meta.property) return `property:${meta.property}`;
  if (meta.name) return `name:${meta.name}`;
  return `content:${meta.content}`;
}

const relWords = (rel: string): string[] =>
  rel.split(/[\t\n\f\r ]+/).filter(Boolean);
const isCanonicalWord = (word: string): boolean =>
  word.toLowerCase() === 'canonical';

/** `rel` without `canonical`; empty when it says nothing else. */
const otherRels = (rel: string): string =>
  relWords(rel)
    .filter(word => !isCanonicalWord(word))
    .join(' ');

/**
 * Whether a link is the canonical and nothing else.
 *
 * @internal
 */
export function isOnlyCanonical(link: LinkTag): boolean {
  return isCanonical(link) && !otherRels(link.rel);
}

/**
 * Whether a link is the page's canonical, of which it can have only one.
 */
function isCanonical(link: Pick<LinkTag, 'rel'>): boolean {
  return relWords(link.rel).some(isCanonicalWord);
}

/**
 * Get unique key for a link tag (for deduplication)
 */
function getLinkKey(link: LinkTag): string {
  return `${link.rel}:${link.href}`;
}

const isImage = (tag: MetaTag): boolean => tag.property === 'og:image';
const isImageDetail = (tag: MetaTag): boolean =>
  tag.property?.startsWith('og:image:') ?? false;

/**
 * Drop the `og:image:*` details of an image that a later one in the same list
 * replaces. Details before the first image belong to that image.
 */
function dropReplacedDetails(tags: readonly MetaTag[]): MetaTag[] {
  let image: string | undefined;
  let kept: MetaTag[] = [];
  for (const tag of tags) {
    if (isImage(tag)) {
      if (image !== undefined && image !== tag.content) {
        kept = kept.filter(other => !isImageDetail(other));
      }
      image = tag.content;
    }
    kept.push(tag);
  }
  return kept;
}

/**
 * Join meta tags, deduplicating by key (later values override). A new
 * `og:image` drops the `og:image:*` details of the one it replaces.
 *
 * @internal
 */
export function mergeMeta(
  existing: readonly MetaTag[],
  incoming: readonly MetaTag[]
): MetaTag[] {
  let before = dropReplacedDetails(existing);
  const after = dropReplacedDetails(incoming);
  const image = before.filter(isImage).pop();
  const next = after.filter(isImage).pop();
  if (image && next && image.content !== next.content) {
    before = before.filter(tag => !isImageDetail(tag));
  }

  const map = new Map<string, MetaTag>();
  for (const meta of [...before, ...after]) {
    map.set(getMetaKey(meta), meta);
  }

  // Open Graph reads a detail as part of the image before it.
  const merged = Array.from(map.values());
  const imageAt = merged.findIndex(isImage);
  const detailAt = merged.findIndex(isImageDetail);
  if (detailAt !== -1 && detailAt < imageAt) {
    const [tag] = merged.splice(imageAt, 1);
    merged.splice(detailAt, 0, tag);
  }
  return merged;
}

/**
 * Keep only the last canonical. An earlier link that also has another relation
 * stays for that one.
 *
 * @internal
 */
export function keepLastCanonical(links: readonly LinkTag[]): LinkTag[] {
  const last = links.map(isCanonical).lastIndexOf(true);
  return links.flatMap((link, i) => {
    if (i === last || !isCanonical(link)) return [link];
    const rel = otherRels(link.rel);
    return rel ? [{ ...link, rel }] : [];
  });
}

/**
 * Merge link tags, deduplicating by rel+href; the last canonical wins
 */
function mergeLinks(existing: LinkTag[], incoming: LinkTag[]): LinkTag[] {
  const map = new Map<string, LinkTag>();

  for (const link of keepLastCanonical([...existing, ...incoming])) {
    map.set(getLinkKey(link), link);
  }

  return Array.from(map.values());
}

/**
 * Merge script tags (no deduplication - order matters)
 */
function mergeScripts(
  existing: ScriptTag[],
  incoming: ScriptTag[]
): ScriptTag[] {
  // For scripts, we append rather than deduplicate
  // as the same script might be intentionally included multiple times
  return [...existing, ...incoming];
}

/**
 * Merge attributes (later values override)
 */
function mergeAttrs(
  existing: Record<string, string>,
  incoming: Record<string, string>
): Record<string, string> {
  return { ...existing, ...incoming };
}

// =============================================================================
// Head State Mutation
// =============================================================================

/**
 * Merge head config into head state
 */
function mergeHeadConfig(state: HeadState, config: HeadConfig): void {
  if (config.title !== undefined) {
    state.title = config.title;
  }

  if (config.meta) {
    state.meta = mergeMeta(state.meta, config.meta);
  }

  if (config.link) {
    state.link = mergeLinks(state.link, config.link);
  }

  if (config.script) {
    state.script = mergeScripts(state.script, config.script);
  }

  if (config.base) {
    state.base = config.base;
  }

  if (config.htmlAttrs) {
    state.htmlAttrs = mergeAttrs(state.htmlAttrs, config.htmlAttrs);
  }

  if (config.bodyAttrs) {
    state.bodyAttrs = mergeAttrs(state.bodyAttrs, config.bodyAttrs);
  }
}

// =============================================================================
// Client-Side DOM Manipulation
// =============================================================================

/**
 * Check if running in browser environment
 */
function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

/**
 * Update document title on client
 */
function updateClientTitle(title: string): void {
  if (isBrowser()) {
    document.title = title;
  }
}

/**
 * Add or update meta tag on client
 */
function updateClientMeta(meta: MetaTag): void {
  if (!isBrowser()) return;

  // Find existing meta tag
  let selector: string;
  if (meta.charset) {
    selector = 'meta[charset]';
  } else if (meta.httpEquiv) {
    selector = `meta[http-equiv="${escapeHtml(meta.httpEquiv)}"]`;
  } else if (meta.property) {
    selector = `meta[property="${escapeHtml(meta.property)}"]`;
  } else if (meta.name) {
    selector = `meta[name="${escapeHtml(meta.name)}"]`;
  } else {
    // Can't update without identifier
    return;
  }

  // Only the head: a meta in the body is an item's microdata.
  let element = document.head.querySelector<HTMLMetaElement>(selector);

  if (!element) {
    element = document.createElement('meta');
    document.head.appendChild(element);
  }

  // Set attributes
  if (meta.charset) {
    element.setAttribute('charset', meta.charset);
  } else {
    if (meta.httpEquiv) element.httpEquiv = meta.httpEquiv;
    if (meta.property) element.setAttribute('property', meta.property);
    if (meta.name) element.name = meta.name;
    element.content = meta.content;
  }
}

/**
 * Point the page's canonical link at `href` on client. The document may have
 * come with several; a link that has another relation too keeps that one.
 */
function updateClientCanonical(href: string): void {
  let own: Element | undefined;

  for (const link of document.head.querySelectorAll('link[rel]')) {
    const rel = link.getAttribute('rel') ?? '';
    if (!isCanonical({ rel })) continue;
    const others = otherRels(rel);
    if (others) link.setAttribute('rel', others);
    else if (own) link.remove();
    else own = link;
  }

  if (!own) {
    own = document.createElement('link');
    document.head.appendChild(own);
  }

  // It may have been adopted as ` Canonical `.
  own.setAttribute('rel', 'canonical');
  own.setAttribute('href', href);
}

/**
 * Add or update meta tags on client. The preview image and its details are one
 * group, which the document may have several of, so all of them are placed again.
 */
function updateClientMetas(tags: MetaTag[]): void {
  const image = tags.filter(tag => isImage(tag) || isImageDetail(tag));
  if (image.length > 0) {
    const current = new Map<MetaTag, HTMLMetaElement>();
    for (const element of document.head.querySelectorAll<HTMLMetaElement>(
      'meta[property="og:image"],meta[property^="og:image:"]'
    )) {
      const property = element.getAttribute('property') ?? '';
      current.set({ property, content: element.content }, element);
      element.remove();
    }
    for (const tag of mergeMeta([...current.keys()], image)) {
      const kept = current.get(tag);
      if (kept) document.head.append(kept);
      else updateClientMeta(tag);
    }
  }
  tags.filter(tag => !image.includes(tag)).forEach(updateClientMeta);
}

/**
 * Apply head config to client DOM
 */
function applyToClient(config: HeadConfig): void {
  if (!isBrowser()) return;

  if (config.title !== undefined) {
    updateClientTitle(config.title);
  }

  if (config.meta) {
    updateClientMetas(config.meta);
  }

  // Browsers' share actions read the canonical. Other links and scripts are
  // left to the bundler.
  for (const link of config.link ?? []) {
    if (isCanonical(link)) updateClientCanonical(link.href);
  }

  if (config.htmlAttrs) {
    for (const [key, value] of Object.entries(config.htmlAttrs)) {
      document.documentElement.setAttribute(key, value);
    }
  }

  if (config.bodyAttrs) {
    for (const [key, value] of Object.entries(config.bodyAttrs)) {
      document.body.setAttribute(key, value);
    }
  }
}

// =============================================================================
// Public API
// =============================================================================

/** @codexApi {"parent":"pithy.ssr.shared.head","name":"head","stability":"stable","signature":"(config: HeadConfig) => void"} */
/**
 * Declare head tags for current route/component
 *
 * Can be called multiple times - values are merged.
 * On server: collects into SSR context
 * On client: updates the title, meta tags and canonical link in the DOM;
 * other links and scripts are ignored
 *
 * @param config - Head configuration
 *
 * @example
 * ```ts
 * head({
 *   title: 'My Page',
 *   meta: [
 *     { name: 'description', content: 'Page description' },
 *     { property: 'og:title', content: 'My Page' }
 *   ]
 * });
 * ```
 */
export function head(config: HeadConfig): void {
  const ctx = getContext();

  if (ctx) {
    // Server-side: collect in context
    mergeHeadConfig(ctx.head, config);
  } else {
    // Client-side: update DOM directly
    applyToClient(config);
  }
}

// =============================================================================
// HTML Rendering
// =============================================================================

/**
 * Render a single meta tag to HTML
 */
function renderMetaTag(meta: MetaTag): string {
  const attrs: string[] = [];

  if (meta.charset) {
    attrs.push(`charset="${escapeHtml(meta.charset)}"`);
  } else {
    if (meta.httpEquiv)
      attrs.push(`http-equiv="${escapeHtml(meta.httpEquiv)}"`);
    if (meta.property) attrs.push(`property="${escapeHtml(meta.property)}"`);
    if (meta.name) attrs.push(`name="${escapeHtml(meta.name)}"`);
    attrs.push(`content="${escapeHtml(meta.content)}"`);
  }

  return `<meta ${attrs.join(' ')}>`;
}

/**
 * Render a single link tag to HTML
 */
function renderLinkTag(link: LinkTag): string {
  const attrs: string[] = [];

  attrs.push(`rel="${escapeHtml(link.rel)}"`);
  attrs.push(`href="${escapeHtml(link.href)}"`);

  if (link.type) attrs.push(`type="${escapeHtml(link.type)}"`);
  if (link.crossorigin)
    attrs.push(`crossorigin="${escapeHtml(link.crossorigin)}"`);
  if (link.as) attrs.push(`as="${escapeHtml(link.as)}"`);
  if (link.media) attrs.push(`media="${escapeHtml(link.media)}"`);
  if (link.sizes) attrs.push(`sizes="${escapeHtml(link.sizes)}"`);
  if (link.fetchpriority)
    attrs.push(`fetchpriority="${escapeHtml(link.fetchpriority)}"`);
  if (link.referrerpolicy)
    attrs.push(`referrerpolicy="${escapeHtml(link.referrerpolicy)}"`);

  return `<link ${attrs.join(' ')}>`;
}

/**
 * Render a single script tag to HTML
 */
function renderScriptTag(script: ScriptTag): string {
  const attrs: string[] = [];

  if (script.src) attrs.push(`src="${escapeHtml(script.src)}"`);
  if (script.type) attrs.push(`type="${escapeHtml(script.type)}"`);
  if (script.async) attrs.push('async');
  if (script.defer) attrs.push('defer');
  if (script.crossorigin)
    attrs.push(`crossorigin="${escapeHtml(script.crossorigin)}"`);
  if (script.fetchpriority)
    attrs.push(`fetchpriority="${escapeHtml(script.fetchpriority)}"`);
  if (script.referrerpolicy)
    attrs.push(`referrerpolicy="${escapeHtml(script.referrerpolicy)}"`);
  if (script.integrity)
    attrs.push(`integrity="${escapeHtml(script.integrity)}"`);
  if (script.nonce) attrs.push(`nonce="${escapeHtml(script.nonce)}"`);

  if (script.content) {
    // Inline script - content should NOT be escaped (it's JS code)
    // But we must prevent </script from appearing, as it terminates the tag.
    // HTML allows whitespace before >, so </script > would also close the tag.
    // Escaping </script to <\/script is safe: JS interprets \/ as /, but
    // HTML doesn't see it as a closing tag.
    const safeContent = script.content.replace(/<\/script/gi, '<\\/script');
    return `<script${attrs.length ? ' ' + attrs.join(' ') : ''}>${safeContent}</script>`;
  }

  return `<script ${attrs.join(' ')}></script>`;
}

/**
 * Render base tag to HTML
 */
function renderBaseTag(base: BaseTag): string {
  const attrs: string[] = [];

  if (base.href) attrs.push(`href="${escapeHtml(base.href)}"`);
  if (base.target) attrs.push(`target="${escapeHtml(base.target)}"`);

  return `<base ${attrs.join(' ')}>`;
}

/** @codexApi {"parent":"pithy.ssr.shared.head","name":"renderHead","stability":"stable","signature":"(state: HeadState) => string"} */
/**
 * Render head state to HTML string
 *
 * Generates the content for the <head> element.
 * Does not include <head> tags themselves.
 *
 * @param state - Head state to render
 * @returns HTML string for head content
 *
 * @example
 * ```ts
 * const headHtml = renderHead(context.head);
 * // <title>My Page</title>
 * // <meta name="description" content="...">
 * ```
 */
export function renderHead(state: HeadState): string {
  const parts: string[] = [];

  // Base tag first (if present)
  if (state.base) {
    parts.push(renderBaseTag(state.base));
  }

  // Title
  if (state.title) {
    parts.push(`<title>${escapeHtml(state.title)}</title>`);
  }

  // Meta tags
  for (const meta of state.meta) {
    parts.push(renderMetaTag(meta));
  }

  // Link tags
  for (const link of state.link) {
    parts.push(renderLinkTag(link));
  }

  // Script tags (in head)
  for (const script of state.script) {
    parts.push(renderScriptTag(script));
  }

  return parts.join('\n');
}

/** @codexApi {"parent":"pithy.ssr.shared.head","name":"renderHtmlAttrs","stability":"stable","signature":"(state: HeadState) => string"} */
/**
 * Render HTML element attributes from head state
 *
 * @param state - Head state
 * @returns Attribute string for <html> element
 *
 * @example
 * ```ts
 * const attrs = renderHtmlAttrs(state);
 * // 'lang="en" dir="ltr"'
 * ```
 */
export function renderHtmlAttrs(state: HeadState): string {
  return Object.entries(state.htmlAttrs)
    .map(([key, value]) => `${escapeHtml(key)}="${escapeHtml(value)}"`)
    .join(' ');
}
