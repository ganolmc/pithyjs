/** @codex
{
  "id": "pithy.compiler.module-compiler",
  "title": "Module Compiler",
  "category": "compiler"
}
*/

import { ParsedPithyFile } from '../parse/parsePithyFile';

/**
 * Transforms a parsed .pithy file into a .ts module string that exports a PithyJS component.
 */
/** @codexApi {"parent":"pithy.compiler.module-compiler","name":"compileToModule","stability":"stable","signature":"(parsed: ParsedPithyFile, options?: { filename?: string; scopeId?: string }) => string"} */
export function compileToModule(
  parsed: ParsedPithyFile,
  options: {
    filename?: string;
    scopeId?: string;
  } = {}
): string {
  const { template, script, style } = parsed;

  // Lowercased so the scope id matches the runtime's element tagging: parseHtml
  // applies `data-scope-<id>` as an attribute *name*, which the DOM lowercases.
  // Also sanitized to a safe charset: `scopeId` is interpolated into attribute
  // names, CSS selectors, and a querySelector string, and `options.scopeId` is
  // public API — anything outside [a-z0-9_-] could break or inject there.
  // Treat an empty/whitespace-only `options.scopeId` as "not provided" (so `??`,
  // which only catches null/undefined, doesn't let it through): an empty scope id
  // would produce `data-scope-` attributes and one shared style dedup key, colliding
  // every such component's scoped styles. Fall back to the generated id.
  const providedScopeId = options.scopeId?.trim() ? options.scopeId : undefined;
  const scopeId = (
    providedScopeId ?? generateScopeId(options.filename ?? 'component')
  )
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');

  // The template's evaluation context is built from the script's *own* top-level
  // bindings (imports + const/let/var/function/class), NOT from the identifiers the
  // template references. This is deliberate:
  //   - `@for="(item, i) of xs()"` loop vars (`item`, `i`) are supplied at runtime by
  //     the loop context — they are NOT script bindings, so listing them here would
  //     emit `const __pithy_ctx = { item }` → ReferenceError at module load.
  //   - globals (`Math`, `console`, …) resolve through the normal scope chain.
  //   - props are merged in at call time so each instance sees its own inputs.
  const bindings = script?.content ? extractScriptBindings(script.content) : [];

  // PascalCase bindings are candidate child components. The runtime only treats a
  // tag as a component when its (casing-restored) name is uppercase AND present in
  // this set (parse5ToPithyTree). We hand it to html() via the `__importedIdentifiers`
  // context key — the same channel the `.ts` build plugin uses.
  const componentIdentifiers = bindings.filter(name => /^[A-Z]/.test(name));
  const importedIdentifiersLiteral = `new Set([${componentIdentifiers
    .map(name => JSON.stringify(name))
    .join(', ')}])`;

  // Context = spread props, then the script's own top-level bindings, then the
  // component set. Built from script bindings (NOT template identifiers) so @for
  // loop vars (`item`, `i`) — supplied at runtime by the loop context — never leak
  // in and throw a ReferenceError; globals resolve through the normal scope chain.
  const contextKeys = [
    '...props',
    ...bindings,
    `__importedIdentifiers: ${importedIdentifiersLiteral}`,
  ].join(', ');
  const contextDeclaration = `const __pithy_ctx = { ${contextKeys} };`;

  // If the <script> declares a `Props` type/interface, type the factory parameter
  // with it so authors can read `props.foo` (or destructure) with no casts and full
  // typing. The default is cast (`{} as Props`) so a `Props` with required fields
  // still type-checks — the runtime may call the component with no props. Falls back
  // to an untyped parameter when no `Props` type is present.
  const declaresProps = script?.content
    ? /\b(?:interface|type)\s+Props\b/.test(
        maskStringsAndComments(script.content)
      )
    : false;
  const propsParam = declaresProps
    ? 'props: Props = {} as Props'
    : 'props = {}';

  // Derive the exported factory name from the filename, then guarantee it is a valid
  // JS identifier: strip non-identifier chars, and prefix `_` when the result is empty
  // or starts with a digit (e.g. `01-foo.pithy` → `_01foo`) so the generated
  // `export default function <name>` never becomes a syntax error.
  const rawBase = options.filename
    ? (options.filename
        .split(/[\\/]/)
        .pop()
        ?.replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_$]/g, '') ?? '')
    : '';
  const baseName = !rawBase
    ? 'PithyComponent'
    : /^[A-Za-z_$]/.test(rawBase)
      ? rawBase
      : `_${rawBase}`;

  // For scoped styles, bake the `data-scope-<id>` attribute into the template markup
  // itself (rather than relying solely on the runtime's post-compile DOM tagging).
  // This is what makes @for/@if-generated elements scoped: they are re-rendered from
  // the parsed AST per item, so the attribute must be present in the template string
  // to survive cloning.
  const scopedTemplate =
    template && style?.scoped ? injectScopeAttr(template, scopeId) : template;
  // Passed to html() inline: the build compiles that call only when its template is
  // a literal, so hoisting it into a variable ships a component that cannot render.
  const templateLiteral = JSON.stringify(scopedTemplate ?? '');

  // The script's imports must stay at module scope (ESM hoisting), but the rest of
  // the body runs INSIDE the factory so that (a) each instance gets its own state
  // (signals are created per call, not shared module singletons) and (b) the body
  // can read the `props` parameter.
  const { imports: scriptImports, body: scriptBody } = script?.content
    ? splitScriptImports(script.content)
    : { imports: '', body: '' };

  // Scoped styles are scoped here (name-based, `<sel>[data-scope-<id>]`) to match
  // parseHtml's element tagging, then injected as a plain stylesheet — the
  // selectors are already uniquely scoped. We deliberately do NOT hand the CSS to
  // compileTemplate: its scopeCss uses an incompatible value-based
  // `[data-scope="<id>"]` form that never matches the tagged elements. Injection is
  // self-contained (no core dependency) and HMR-safe: it replaces its own prior tag.
  const styleCss = style?.content
    ? style.scoped
      ? scopeCssByAttr(style.content, scopeId)
      : style.content
    : null;
  const styleInjection = styleCss
    ? `if (typeof document !== "undefined" && document.head) {
  document.head
    .querySelectorAll('style[data-pithy-scope="${scopeId}"]')
    .forEach((__pithy_s) => __pithy_s.remove());
  const __pithy_style = document.createElement("style");
  __pithy_style.setAttribute("data-pithy-scope", "${scopeId}");
  __pithy_style.textContent = ${JSON.stringify(styleCss)};
  document.head.appendChild(__pithy_style);
}`
    : '';

  return `
${scriptImports}
import { html } from "@pithyjs/core";
${styleInjection}

export default function ${baseName}(${propsParam}) {
${scriptBody}
  ${contextDeclaration}
  return html(${templateLiteral}, __pithy_ctx);
}
`.trim();
}

/**
 * Splits a `<script>` block into its top-level `import` statements (which must be
 * hoisted to module scope) and the remaining body (which runs inside the factory).
 * Line-based on purpose: it only treats a line *starting* with `import` as a static
 * import, so dynamic `import(...)` expressions and `.importFoo` members are left in
 * the body. Handles multi-line named imports that span until their source string.
 */
function splitScriptImports(script: string): { imports: string; body: string } {
  const imports: string[] = [];
  const body: string[] = [];
  let inMultilineImport = false;

  const origLines = script.split('\n');
  // Detect imports on a copy with string + comment CONTENTS blanked (length- and
  // line-preserving), so an `import` sitting inside a block comment, a line comment,
  // or a string is never mistaken for a live static import and hoisted. Masked lines
  // align 1:1 with the originals; the original line is what we actually keep.
  const maskedLines = maskStringsAndComments(script).split('\n');

  for (let i = 0; i < origLines.length; i++) {
    const line = origLines[i];
    const trimmed = (maskedLines[i] ?? '').trim();
    const endsImport = /['"]\s*;?\s*$/.test(trimmed);

    if (inMultilineImport) {
      imports.push(line);
      if (endsImport) inMultilineImport = false;
      continue;
    }
    // A static import is `import` followed by whitespace or a quote (`import x …`,
    // `import { … }`, `import "x"`). Require that next char so `import.meta…`
    // (member access) and dynamic `import( … )` are left in the body, not hoisted.
    if (/^import[\s"']/.test(trimmed) && !/^import\s*\(/.test(trimmed)) {
      imports.push(line);
      // Continues onto later lines unless this line already reaches its source string.
      const complete =
        /\bfrom\s+['"][^'"]*['"]\s*;?\s*$/.test(trimmed) ||
        /^import\s+['"][^'"]*['"]\s*;?\s*$/.test(trimmed);
      if (!complete) inMultilineImport = true;
      continue;
    }
    body.push(line);
  }

  return { imports: imports.join('\n'), body: body.join('\n') };
}

/**
 * Extracts the names of a `<script>` block's top-level bindings — imports and
 * depth-0 `const`/`let`/`var`/`function`/`class` declarations — so the template's
 * context can reference them. Nested declarations (inside function bodies), loop
 * variables, and `import type` specifiers are intentionally excluded: the first
 * two aren't in scope where the context is built, and type-only imports are erased
 * by the bundler (referencing them would throw at runtime).
 */
function extractScriptBindings(script: string): string[] {
  const names = new Set<string>();
  const masked = maskStringsAndComments(script);

  // --- imports (always top-level) ---
  const IMPORT_RE = /\bimport\s+([\s\S]*?)\s+from\s+['"][^'"]*['"]/g;
  let im: RegExpExecArray | null;
  while ((im = IMPORT_RE.exec(masked)) !== null) {
    let clause = im[1].trim();
    if (/^type\b/.test(clause)) continue; // `import type { … }` — erased at build
    const named = clause.match(/\{([\s\S]*?)\}/);
    if (named) {
      for (const part of named[1].split(',')) {
        const seg = part.trim();
        if (!seg || /^type\b/.test(seg)) continue; // `{ type Foo }` — erased
        const local = (seg.split(/\s+as\s+/).pop() ?? '').trim();
        if (/^[A-Za-z_$][\w$]*$/.test(local)) names.add(local);
      }
      clause = clause.replace(/\{[\s\S]*?\}/, '');
    }
    const ns = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
    if (ns) {
      names.add(ns[1]);
      clause = clause.replace(/\*\s+as\s+[A-Za-z_$][\w$]*/, '');
    }
    for (const part of clause.split(',')) {
      const seg = part.trim().replace(/,$/, '');
      if (/^[A-Za-z_$][\w$]*$/.test(seg)) names.add(seg);
    }
  }

  // --- depth map so declarations are only captured at brace/paren/bracket depth 0 ---
  const depth = new Array(masked.length + 1).fill(0);
  let d = 0;
  for (let i = 0; i < masked.length; i++) {
    depth[i] = d;
    const c = masked[i];
    if (c === '{' || c === '(' || c === '[') d++;
    else if (c === '}' || c === ')' || c === ']') d = Math.max(0, d - 1);
  }

  const DECL_RE = /\b(const|let|var|function|class)\b/g;
  let m: RegExpExecArray | null;
  while ((m = DECL_RE.exec(masked)) !== null) {
    if (depth[m.index] !== 0) continue;
    const rest = masked.slice(m.index + m[0].length);
    if (m[1] === 'function' || m[1] === 'class') {
      const nm = rest.match(/^\s*\*?\s*([A-Za-z_$][\w$]*)/);
      if (nm) names.add(nm[1]);
      continue;
    }
    // const / let / var — collect EVERY declarator's binding target (a plain
    // identifier or a destructuring pattern), walking the comma-separated list at
    // depth 0 until the statement ends: a `;`, an ASI newline, or the enclosing
    // block closing. Commas inside initializers are nested (depth > 0) and ignored,
    // so `const a = f(1, 2), b = 3;` yields both `a` and `b`.
    let j = m.index + m[0].length;
    let dd = 0;
    let segStart = j;
    let lastSig = '';
    for (; j < masked.length; j++) {
      const ch = masked[j];
      let significant = true;
      if (ch === '{' || ch === '(' || ch === '[') {
        dd++;
      } else if (ch === '}' || ch === ')' || ch === ']') {
        if (dd === 0) break;
        dd--;
      } else if (dd === 0 && ch === ';') {
        break;
      } else if (dd === 0 && ch === ',') {
        addBindingTarget(masked.slice(segStart, j), names);
        segStart = j + 1;
      } else if (dd === 0 && ch === '\n') {
        if (lastSig !== ',') break; // ASI — unless the list continues after a comma
        significant = false;
      } else if (/\s/.test(ch)) {
        significant = false;
      }
      if (significant) lastSig = ch;
    }
    addBindingTarget(masked.slice(segStart, j), names);
  }

  return [...names];
}

/**
 * Adds the binding name(s) declared by a single `const`/`let`/`var` declarator to
 * `names` — a plain identifier (`x = …`) or a one-level destructuring pattern
 * (`{ a, b: c, ...rest } = …`, `[a, b] = …`). Deeper nested patterns aren't fully
 * unpacked (rare in component scripts).
 */
function addBindingTarget(declarator: string, names: Set<string>): void {
  const s = declarator.trim();
  const plain = s.match(/^([A-Za-z_$][\w$]*)/);
  if (plain) {
    names.add(plain[1]);
    return;
  }
  const pattern = s.match(/^[{[]([\s\S]*?)[}\]]/);
  if (pattern) {
    for (const part of pattern[1].split(',')) {
      const id = (part.split(':').pop() ?? '')
        .split('=')[0]
        .trim()
        .replace(/^\.\.\./, '');
      if (/^[A-Za-z_$][\w$]*$/.test(id)) names.add(id);
    }
  }
}

// A `/` opens a regex literal (not division) when the previous significant token is
// one of these — i.e. an operator/punctuator that leaves us in expression position.
const REGEX_PRECEDING_CHARS = new Set([
  '(',
  ',',
  '=',
  ':',
  '[',
  '!',
  '&',
  '|',
  '?',
  '{',
  ';',
  '<',
  '>',
  '+',
  '-',
  '*',
  '/',
  '%',
  '^',
  '~',
  '}',
]);
// …or when the previous token is one of these keywords (also expression position).
const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'typeof',
  'instanceof',
  'in',
  'of',
  'new',
  'delete',
  'void',
  'do',
  'else',
  'yield',
  'await',
  'case',
]);

/**
 * Blanks out string/template-literal, comment, AND regex-literal *contents*
 * (preserving length, delimiters, and newlines) so their bytes can't be mistaken for
 * braces, declaration keywords, or import statements during binding extraction.
 */
function maskStringsAndComments(src: string): string {
  let out = '';
  const n = src.length;
  let i = 0;
  let lastSig = ''; // last significant (non-whitespace) char emitted
  let curWord = ''; // identifier run ending at lastSig (for keyword lookahead)
  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];
    if (c === '/' && c2 === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue; // comments are not significant — leave lastSig/curWord unchanged
    }
    if (c === '/' && c2 === '*') {
      out += '  ';
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        // Preserve newlines so the masked copy stays line-aligned with the source
        // (splitScriptImports zips masked lines with the originals).
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      out += i < n ? '  ' : '';
      i += 2;
      continue;
    }
    if (c === '/') {
      // Regex literal vs division. A `/` opens a regex when the previous significant
      // token implies an expression position (heuristic — an exact call needs a real
      // tokenizer). Masking regex contents keeps their `{ ( [` from skewing the
      // depth map that binding extraction builds.
      const prevIsIdent = /[A-Za-z0-9_$]/.test(lastSig);
      const isRegex =
        lastSig === '' ||
        (!prevIsIdent && REGEX_PRECEDING_CHARS.has(lastSig)) ||
        (prevIsIdent && REGEX_PRECEDING_KEYWORDS.has(curWord));
      if (isRegex) {
        // Find the closing `/` on the same line, respecting `\` escapes and `[…]`
        // classes (where `/` is literal). Bail if unterminated — then it's not one.
        let k = i + 1;
        let inClass = false;
        let closed = false;
        while (k < n) {
          const rc = src[k];
          if (rc === '\\') {
            k += 2;
            continue;
          }
          if (rc === '\n') break;
          if (rc === '[') inClass = true;
          else if (rc === ']') inClass = false;
          else if (rc === '/' && !inClass) {
            closed = true;
            break;
          }
          k++;
        }
        if (closed) {
          out += '/';
          for (let p = i + 1; p < k; p++) out += ' ';
          out += '/';
          i = k + 1;
          while (i < n && /[a-z]/i.test(src[i])) {
            out += src[i]; // flags
            i++;
          }
          lastSig = ')'; // a regex is a value → a following `/` is division
          curWord = '';
          continue;
        }
      }
      out += '/';
      lastSig = '/';
      curWord = '';
      i++;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      out += c;
      i++;
      while (i < n && src[i] !== c) {
        if (src[i] === '\\') {
          // Blank the escape pair but keep a line-continuation newline aligned.
          out += ' ';
          out += src[i + 1] === '\n' ? '\n' : ' ';
          i += 2;
          continue;
        }
        // Multiline template literals: keep their newlines line-aligned.
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < n) {
        out += c;
        i++;
      }
      lastSig = c; // a string is a value → a following `/` is division
      curWord = '';
      continue;
    }
    out += c;
    if (/\S/.test(c)) {
      lastSig = c;
      if (/[A-Za-z0-9_$]/.test(c)) curWord += c;
      else curWord = '';
    }
    i++;
  }
  return out;
}

/**
 * Bakes ` data-scope-<id>=""` into every *native* opening tag of the template so the
 * scope attribute is part of the parsed AST — and therefore survives the per-item
 * cloning that @for/@if-generated elements go through (the runtime's post-compile
 * DOM tagging misses those). Only lowercase-initial tags are scoped: PascalCase
 * component tags are skipped so a parent's scope is never forwarded onto a child's
 * root element. `{{ … }}` interpolations are shielded first so a `<` inside an
 * expression can't be mistaken for a tag.
 */
function injectScopeAttr(html: string, scopeId: string): string {
  const attr = ` data-scope-${scopeId}=""`;
  const holes: string[] = [];
  const shield = (m: string) => {
    holes.push(m);
    return `\uE000${holes.length - 1}\uE000`;
  };
  const shielded = html
    // interpolations first (they may themselves contain quotes)...
    .replace(/\{\{[\s\S]*?\}\}/g, shield)
    // ...then any remaining quoted spans (attribute / directive values), so a
    // `<tag`-looking substring inside them is never rewritten as a real tag.
    .replace(/"[^"]*"|'[^']*'/g, shield);
  const injected = shielded.replace(
    /<([a-z][\w-]*)(?=[\s/>])/g,
    (_m, tag) => `<${tag}${attr}`
  );
  // Restore repeatedly: a shielded quote can wrap a shielded interpolation
  // (e.g. `title="{{ x }}"`), so one pass may reveal nested sentinels.
  let result = injected;
  let prev = '';
  while (result !== prev) {
    prev = result;
    result = result.replace(/\uE000(\d+)\uE000/g, (_m, i) => holes[Number(i)]);
  }
  return result;
}

/**
 * Scopes CSS selectors name-based as `<selector>[data-scope-<id>]`, matching the
 * `data-scope-<id>` attribute the runtime's parseHtml applies to every element.
 * Intentionally distinct from core's `scopeCss`, whose value-based
 * `[data-scope="<id>"]` selectors do not match those tagged elements.
 */
function scopeCssByAttr(css: string, scopeId: string): string {
  // Match every `<selector> {` prelude — any run of non-brace chars immediately
  // before an opening brace. Declaration bodies sit before `}` (not `{`), so they
  // are never matched. Matching by "before `{`" (rather than anchoring on `}`/start)
  // means selectors *inside* an at-rule block (e.g. the first rule after `@media …{`)
  // are scoped too. Full nested-scope correctness would need a real CSS parser.
  return css.replace(/([^{}]+)\{/g, (_match, selectorGroup) => {
    // An at-rule prelude (@media/@supports/@keyframes/…) is handled as a WHOLE — it is
    // never split on commas or scoped, so comma-separated preludes like
    // `@media screen, print` stay intact. Rules INSIDE the block get scoped by their
    // own later matches.
    if (selectorGroup.trim().startsWith('@')) {
      return `${selectorGroup}{`;
    }
    const scoped = selectorGroup
      .split(',')
      .map((s: string) => {
        const sel = s.trim();
        // Keyframe step selectors (from/to/<percent>) can't take an attribute
        // selector either — appending one produces invalid CSS.
        if (!sel || /^(from|to|-?\d+(?:\.\d+)?%)$/.test(sel)) {
          return s;
        }
        return `${sel}[data-scope-${scopeId}]`;
      })
      .join(',');
    return `${scoped}{`;
  });
}

function generateScopeId(input: string): string {
  const hash = Array.from(input)
    .reduce((acc, char) => acc + char.charCodeAt(0), 0)
    .toString(36)
    .slice(0, 6);

  return `pithy-${hash}`;
}
