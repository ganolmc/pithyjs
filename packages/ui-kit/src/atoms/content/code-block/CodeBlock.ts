/** @codex
{
  "id": "pithy.ui-kit.code-block",
  "title": "<CodeBlock> Docs Component",
  "category": "feature"
}
*/

import { isSSRMode } from '@pithyjs/core';
import { effect, signal } from '@pithyjs/signals';
import { escapeHtml } from '@pithyjs/shared';
import { Button } from '../../actions/button/Button';
import { Text } from '../text/Text';

/** Lightweight type alias — only the methods we actually call. */
type ShikiHighlighter = {
  codeToHtml(
    code: string,
    options: {
      lang: string;
      themes: { light: string; dark: string };
      defaultColor: false;
      transformers?: Array<{
        line?(node: Record<string, unknown>, lineNumber: number): void;
      }>;
    }
  ): string;
  loadLanguage(lang: string): Promise<void>;
};

let _highlighterPromise: Promise<ShikiHighlighter> | null = null;

/**
 * Return (or create) the shared Shiki highlighter instance.
 *
 * A rejection is discarded rather than memoised: caching it would let one
 * transient failure — offline, a chunk-load blip — pin every CodeBlock on the
 * page to plaintext until a full reload, with no retry once the network is
 * back. Dropping it means the next block simply tries again.
 */
function getHighlighter(): Promise<ShikiHighlighter> {
  if (!_highlighterPromise) {
    _highlighterPromise = (async (): Promise<ShikiHighlighter> => {
      const { createHighlighter } = await import('shiki');
      const highlighter = await createHighlighter({
        themes: ['github-light', 'github-dark'],
        langs: [],
      });
      return highlighter as ShikiHighlighter;
    })().catch((err: unknown) => {
      _highlighterPromise = null;
      throw err;
    });
  }
  return _highlighterPromise;
}

/** How long the "Copied!" confirmation stays up before reverting. */
const COPY_FEEDBACK_MS = 2000;

/**
 * Write `text` to the clipboard, reporting whether it actually landed.
 *
 * The Clipboard API is absent on http:// origins and older browsers. Optional
 * chaining alone would short-circuit the whole call to `undefined` and skip the
 * failure path entirely, so the UI would claim success while nothing was
 * written — hence an explicit presence check.
 */
async function writeToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return false;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parse a line-highlight spec (e.g. `"1,3-5"`) into a `Set<number>`.
 * Out-of-range line numbers are kept — Shiki's transformer simply skips them.
 */
function parseHighlightLines(spec: string | undefined): Set<number> {
  if (!spec?.trim()) return new Set();
  const result = new Set<number>();
  for (const part of spec.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.includes('-')) {
      const [rawStart, rawEnd] = trimmed.split('-');
      const start = parseInt(rawStart, 10);
      const end = parseInt(rawEnd, 10);
      if (!isNaN(start) && !isNaN(end)) {
        for (let i = start; i <= end; i++) result.add(i);
      }
    } else {
      const n = parseInt(trimmed, 10);
      if (!isNaN(n)) result.add(n);
    }
  }
  return result;
}

/** @codexApi {"parent":"pithy.ui-kit.code-block","name":"CodeBlockProps","stability":"experimental","signature":"interface CodeBlockProps"} */
export interface CodeBlockProps {
  /** Source code to display (required) */
  code: string;
  /** Language identifier for Shiki syntax highlighting (default: `"text"`) */
  lang?: string;
  /**
   * Grammar for the part of `code` BEFORE its first blank line, when that part
   * is a different language from the rest.
   *
   * A sample that opens with bare JavaScript and continues into markup has no
   * single grammar: a markup grammar leaves the JavaScript uncoloured, and a
   * JavaScript grammar tokenises the markup as invalid. Both halves are
   * highlighted separately and merged into ONE `<pre>` — one element, so one
   * scrollable region and one tab stop.
   *
   * Splits at the FIRST blank line, so a blank line inside the preamble hands
   * the remainder to `lang`. `\r\n\r\n` counts as a blank line too.
   * Ignored when `code` has no blank line — the ordinary single-grammar case.
   */
  preambleLang?: string;
  /** Filename shown in the header bar — falls back to `lang` when omitted */
  filename?: string;
  /** Line numbers to highlight, e.g. `"1,3-5"`. Parsed into a Set<number>
   *  and forwarded to Shiki's line transformer. */
  highlightLines?: string;
  /** Show the "Copy code" button (default: `true`) */
  showCopy?: boolean;
  /** Show the "Copy as AI prompt" button (default: `true`) */
  showCopyAsPrompt?: boolean;
  /** Prefix for the AI prompt copy
   *  (default: `"Explain this code:"`) */
  promptPrefix?: string;
  /** Called after the "Copy code" button has put `code` on the clipboard */
  onCopied?: () => void;
  /** Accessible label forwarded as `aria-label` on the root element */
  ariaLabel?: string;
}

/**
 * Syntax-highlighted code block for documentation pages.
 *
 * - Renders an escaped-plaintext `<pre><code>` **synchronously** — no layout
 *   shift even before Shiki has loaded.
 * - Loads Shiki lazily via a **dynamic import** (never in the static bundle)
 *   once the block is within 400px of the viewport, and swaps in the
 *   highlighted markup on resolve. A block in a `hidden` panel waits until shown.
 * - The Shiki highlighter is **memoised at module scope** — one instance
 *   shared across all CodeBlock instances.
 * - Uses Shiki's dual-theme output (`github-light` / `github-dark`) with
 *   `defaultColor: false`. Light/dark switching is handled **entirely in CSS**
 *   via `[data-theme='dark']` — no JS subscription needed.
 * - Both "Copy" and "Copy as AI prompt" buttons compose `<Button>` from
 *   ui-kit — never raw `<button>` elements.
 * - Their `copy` / `check` glyphs come from UI Kit's **built-in** icons, so the
 *   consuming app needs no sprite setup for them. An app that ships its own
 *   `copy.svg` or `check.svg` overrides them, since sprite lookup runs first.
 * - `destroy()` clears all effects, event listeners, and pending timers.
 *
 * @example
 * ```ts
 * const { el, destroy } = CodeBlock({
 *   code: 'const x = 1;',
 *   lang: 'typescript',
 *   filename: 'index.ts',
 *   highlightLines: '1',
 * });
 * document.body.appendChild(el);
 * // … later …
 * destroy();
 * ```
 */
/** @codexApi {"parent":"pithy.ui-kit.code-block","name":"CodeBlock","stability":"experimental","signature":"(props: CodeBlockProps) => { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export function CodeBlock({
  // Defaulted, not assumed present: the studio renderer passes block.props
  // verbatim, so a block inserted without a code value would otherwise reach
  // escapeHtml(undefined) and throw, silently dropping the block from canvas.
  code = '',
  lang = 'text',
  preambleLang,
  filename,
  highlightLines,
  showCopy = true,
  showCopyAsPrompt = true,
  promptPrefix = 'Explain this code:',
  onCopied,
  ariaLabel,
}: CodeBlockProps): {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
} {
  const disposers: Array<() => void> = [];
  let destroyed = false;

  /** Screen-reader announcement for the copy buttons. */
  const announcement = signal('');

  const el = document.createElement('div');
  el.classList.add('ui-code-block');
  if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
  el.setAttribute('data-lang', lang);

  const header = document.createElement('div');
  header.classList.add('ui-code-block-header');

  // Language / filename label — uses Text, never a raw <span>.
  // `||` not `??`: an unfilled site-builder field arrives as '', which would
  // render a blank label instead of falling back to the language.
  const { el: langEl, destroy: destroyLang } = Text({
    text: filename || lang,
    // Size comes from the design-system prop alone. The stylesheet must not
    // also set font-size: the utility class Text applies wins over the
    // component class, so any override there is silently dead.
    size: 'xs',
    color: 'text-muted',
    as: 'span',
    class: 'ui-code-block-label',
  });
  disposers.push(destroyLang);
  header.appendChild(langEl);

  // Actions container
  const actionsEl = document.createElement('div');
  actionsEl.classList.add('ui-code-block-actions');

  /**
   * Build one copy button and append it to the actions bar.
   *
   * Both buttons differ only in their labels and payload, so they share this
   * factory — otherwise every change to the copy flow has to be made twice and
   * the two will drift.
   *
   * The confirmation reflects the actual clipboard result rather than being
   * optimistic: when the API is unavailable the button must not claim success,
   * and the live region has to say so.
   */
  const addCopyButton = (opts: {
    idleLabel: string;
    doneLabel: string;
    idleAria: string;
    doneAria: string;
    successMessage: string;
    failureMessage: string;
    getPayload: () => string;
    onCopied?: () => void;
  }): void => {
    const done = signal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;

    disposers.push(() => {
      if (timer !== undefined) clearTimeout(timer);
    });

    const button = Button({
      variant: 'ghost',
      size: 'sm',
      iconStart: () => (done() ? 'check' : 'copy'),
      text: () => (done() ? opts.doneLabel : opts.idleLabel),
      ariaLabel: () => (done() ? opts.doneAria : opts.idleAria),
      onClick: () => {
        // writeToClipboard() calls into the Clipboard API synchronously, so
        // the user-gesture context still holds despite the await.
        void writeToClipboard(opts.getPayload()).then(copied => {
          if (destroyed) return;

          done.set(copied);
          announcement.set(copied ? opts.successMessage : opts.failureMessage);

          if (timer !== undefined) clearTimeout(timer);
          timer = setTimeout(() => {
            if (destroyed) return;
            done.set(false);
            announcement.set('');
          }, COPY_FEEDBACK_MS);
          // Last, because it may destroy this block, or throw.
          if (copied) opts.onCopied?.();
        });
      },
    });

    disposers.push(button.destroy);
    actionsEl.appendChild(button.el);
  };

  if (showCopy) {
    addCopyButton({
      idleLabel: 'Copy',
      doneLabel: 'Copied!',
      idleAria: 'Copy code',
      doneAria: 'Copied to clipboard',
      successMessage: 'Copied to clipboard!',
      failureMessage: 'Copying is unavailable in this browser',
      getPayload: () => code,
      onCopied,
    });
  }

  if (showCopyAsPrompt) {
    addCopyButton({
      idleLabel: 'Copy as AI prompt',
      doneLabel: 'Copied!',
      idleAria: 'Copy as AI prompt',
      doneAria: 'Copied as AI prompt',
      successMessage: 'Copied as AI prompt!',
      failureMessage: 'Copying is unavailable in this browser',
      getPayload: () => `${promptPrefix}\n\n\`\`\`${lang}\n${code}\n\`\`\``,
    });
  }

  header.appendChild(actionsEl);
  el.appendChild(header);

  const body = document.createElement('div');
  body.classList.add('ui-code-block-body');

  // Synchronous plaintext fallback — rendered immediately; Shiki output is
  // later moved into this same element (see `adopt`).
  const pre = document.createElement('pre');
  pre.classList.add('ui-code-block-pre');
  // Focusable, because it SCROLLS: the stylesheet gives this element the same
  // `overflow-x: auto` the highlighted one gets, and a scroll container no
  // keyboard can reach puts the end of a long line out of reach without a mouse
  // (WCAG 2.1.1, axe `scrollable-region-focusable`). Shiki's own output carries
  // `tabindex="0"`, so only this fallback was missing it — which is why the gap
  // showed up only when highlighting was slow enough to still be on screen.
  pre.tabIndex = 0;
  const codeEl = document.createElement('code');
  codeEl.innerHTML = escapeHtml(code);
  pre.appendChild(codeEl);
  body.appendChild(pre);

  // aria-live region — announces "Copied" messages to screen readers
  const liveEl = document.createElement('div');
  liveEl.className = 'u-sr-only ui-code-block-live';
  liveEl.setAttribute('aria-live', 'polite');
  liveEl.setAttribute('aria-atomic', 'true');
  body.appendChild(liveEl);

  el.appendChild(body);

  const cleanupLive = effect(() => {
    liveEl.textContent = announcement();
  });
  disposers.push(cleanupLive);

  const highlightedLines = parseHighlightLines(highlightLines);

  // Moves Shiki's markup into the existing <pre> instead of replacing it: a
  // reader can reach a deferred block first, and a new node would drop their
  // focus and horizontal scroll. Same text, same width, so the scroll holds.
  const adopt = (shikiPre: HTMLElement): void => {
    for (const { name } of Array.from(pre.attributes)) {
      if (!shikiPre.hasAttribute(name)) pre.removeAttribute(name);
    }
    for (const { name, value } of Array.from(shikiPre.attributes)) {
      pre.setAttribute(name, value);
    }
    pre.replaceChildren(...Array.from(shikiPre.childNodes));
  };

  // Replacing the text would also clear a selection in it, so wait it out.
  // A press counts too: until the first drag its selection is still collapsed,
  // but its anchor is already in the text.
  let pressed = false;
  const releases = ['pointerup', 'pointercancel'] as const;
  const onRelease = (): void => {
    pressed = false;
    releases.forEach(type => document.removeEventListener(type, onRelease));
  };
  const onPointerDown = (): void => {
    pressed = true;
    releases.forEach(type => document.addEventListener(type, onRelease));
  };
  pre.addEventListener('pointerdown', onPointerDown);
  disposers.push(() => {
    pre.removeEventListener('pointerdown', onPointerDown);
    onRelease();
  });

  const selecting = (): boolean => {
    if (pressed) return true;
    const selection = document.getSelection?.();
    return (
      !!selection &&
      !selection.isCollapsed &&
      (pre.contains(selection.anchorNode) || pre.contains(selection.focusNode))
    );
  };

  const adoptWhenFree = (shikiPre: HTMLElement): void => {
    if (!selecting()) {
      adopt(shikiPre);
      return;
    }
    const events = ['selectionchange', ...releases] as const;
    const stop = (): void =>
      events.forEach(type => document.removeEventListener(type, recheck));
    const recheck = (event: Event): void => {
      if (event.type !== 'selectionchange') onRelease();
      if (selecting()) return;
      stop();
      adopt(shikiPre);
    };
    events.forEach(type => document.addEventListener(type, recheck));
    disposers.push(stop);
  };

  const highlight = async (): Promise<void> => {
    try {
      const highlighter = await getHighlighter();
      if (destroyed) return;

      // Load the requested language on demand (bundled languages only).
      // On failure fall through to the `text` grammar rather than calling
      // codeToHtml with a grammar Shiki never loaded — that throws, and the
      // outer catch would drop highlighting for the whole block instead of
      // just its syntax colours.
      const load = async (grammar: string): Promise<string> => {
        if (grammar === 'text') return grammar;
        try {
          await highlighter.loadLanguage(grammar);
          return grammar;
        } catch {
          return 'text';
        }
      };

      const resolvedLang = await load(lang);
      if (destroyed) return;

      // Split only when a preamble grammar was asked for AND there is a blank
      // line to split on; otherwise this is an ordinary single-grammar block.
      // CRLF counts: a sample pasted from a Windows editor would otherwise
      // fall back to one grammar with no signal that it did.
      const blankLine = preambleLang ? /\r?\n\r?\n/.exec(code) : null;
      const splitIndex = blankLine ? blankLine.index : -1;
      const splitLength = blankLine ? blankLine[0].length : 0;
      const resolvedPreambleLang =
        splitIndex === -1 ? resolvedLang : await load(preambleLang as string);
      if (destroyed) return;

      // `lineOffset` keeps `highlightLines` numbering continuous across a
      // split: the second half's own line 1 is not the block's line 1.
      const render = (src: string, grammar: string, lineOffset: number) =>
        highlighter.codeToHtml(src, {
          lang: grammar,
          themes: { light: 'github-light', dark: 'github-dark' },
          defaultColor: false,
          transformers:
            highlightedLines.size > 0
              ? [
                  {
                    line(node: Record<string, unknown>, lineNumber: number) {
                      if (highlightedLines.has(lineNumber + lineOffset)) {
                        const props = node['properties'] as Record<
                          string,
                          unknown
                        >;
                        if (props) props['data-highlighted'] = '';
                      }
                    },
                  },
                ]
              : undefined,
        });

      const parse = (html: string): HTMLElement | null => {
        const wrapper = document.createElement('div');
        wrapper.innerHTML = html;
        return wrapper.firstElementChild as HTMLElement | null;
      };

      let shikiPre =
        splitIndex === -1 ? parse(render(code, resolvedLang, 0)) : null;

      if (splitIndex !== -1) {
        // Merge both halves into the FIRST render's <pre>, so the result stays
        // one element: one scrollable region, one tab stop.
        const head = code.slice(0, splitIndex);
        const tail = code.slice(splitIndex + splitLength);
        const headPre = parse(render(head, resolvedPreambleLang, 0));
        const tailPre = parse(
          render(tail, resolvedLang, head.split('\n').length + 1)
        );
        const headCode = headPre?.querySelector('code');
        const tailCode = tailPre?.querySelector('code');
        if (headPre && headCode && tailCode) {
          // The blank line the split consumed, so the rendered block is
          // character-identical to `code`.
          const gap = document.createElement('span');
          gap.className = 'line';
          headCode.append('\n', gap, '\n');
          headCode.append(...Array.from(tailCode.childNodes));
          shikiPre = headPre;
        } else {
          shikiPre = parse(render(code, resolvedLang, 0));
        }
      }

      if (destroyed) return;

      if (shikiPre) adoptWhenFree(shikiPre);
    } catch {
      // Shiki unavailable or errored — keep plaintext fallback
    }
  };

  // Shiki and each grammar load only once the block nears the viewport. A
  // block in a `hidden` tab panel has no box, so it waits until its tab opens.
  // A static render (`isSSRMode()` first: SSR installs a happy-dom observer
  // that never fires) and a runtime without IntersectionObserver highlight now.
  if (isSSRMode() || typeof IntersectionObserver === 'undefined') {
    void highlight();
  } else {
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        void highlight();
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(el);
    disposers.push(() => observer.disconnect());
  }

  return {
    el,
    destroy: () => {
      destroyed = true;
      disposers.forEach(d => d());
      el.replaceChildren();
    },
  };
}
