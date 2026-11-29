import { describe, it, expect } from 'vitest';
// Import from the package index to assert both are part of the public API surface.
// (In dev, `pithyPlugin` currently imports these from the compiler *source* via a
// relative path — see the NOTE in packages/vitePlugins/src/pithyPlugin/plugin.ts —
// because Vite's config loader can't resolve the compiler's dist. The published
// plugin resolving `@pithyjs/compiler` is a tracked build-tooling follow-up.)
import { parsePithyFile, compileToModule } from '../src';

const SFC = `<template>
  <button @click="increment" class="btn" [class.active]="count() > 0">+</button>
  <p>count: {{ count() }}</p>
</template>

<script lang="ts">
  import { signal } from "@pithyjs/signals";
  const count = signal(0);
  const increment = () => count.set(count() + 1);
</script>

<style>
  .btn { color: red; }
</style>`;

describe('.pithy compile pipeline (parsePithyFile + compileToModule)', () => {
  it('parsePithyFile splits template / script / style', () => {
    const parsed = parsePithyFile(SFC);
    expect(parsed.template).toContain('<button');
    expect(parsed.script?.content).toContain('signal(0)');
    expect(parsed.script?.lang).toBe('ts');
    expect(parsed.style?.content).toContain('.btn');
  });

  const out = compileToModule(parsePithyFile(SFC), {
    filename: 'Counter.pithy',
    scopeId: 'pithy-test',
  });

  it('emits a default-exported component factory named from the filename', () => {
    expect(out).toMatch(/export default function Counter\b/);
  });

  it('preserves the <script> body and its imports', () => {
    expect(out).toContain('import { signal } from "@pithyjs/signals"');
    expect(out).toContain('const count = signal(0)');
    expect(out).toContain('increment');
  });

  it('binds the template against a context of the script identifiers', () => {
    // Rendered through the public html() API (same path .ts components use), which
    // drains onDestroy, merges the slot context, and reads __importedIdentifiers.
    expect(out).toMatch(/return html\("<button[^\n]*", __pithy_ctx\);/);
    expect(out).not.toContain('__pithy_template');
    expect(out).toMatch(/__pithy_ctx\s*=\s*{[^}]*}/);
    // both the interpolated read and the event handler are in scope
    const ctx = out.match(/__pithy_ctx\s*=\s*{([^}]*)}/)?.[1] ?? '';
    expect(ctx).toContain('count');
    expect(ctx).toContain('increment');
  });

  it('injects the <style> scoped name-based to match parseHtml element tagging', () => {
    // Self-contained injection — no reliance on a core style-injector export.
    expect(out).toContain('document.createElement("style")');
    // Selector is scoped as `<sel>[data-scope-<id>]` — the same attribute
    // parseHtml applies to each element — NOT the value-based `[data-scope="..."]`.
    expect(out).toContain('.btn[data-scope-pithy-test]');
    expect(out).not.toContain('[data-scope="');
    expect(out).toContain('color: red');
    // The same scope id is baked into the template markup (so @for/@if clones stay
    // scoped) and used as the <style> dedup key...
    expect(out).toContain('data-scope-pithy-test');
    // ...but the raw CSS is never handed to a core injector (avoids scopeCss).
    expect(out).not.toContain('injectScopedStyle(');
    expect(out).not.toContain('injectGlobalStyle(');
  });

  it('defaults the scope id when none is given (no crash)', () => {
    const auto = compileToModule(parsePithyFile(SFC), { filename: 'X.pithy' });
    expect(auto).toContain('document.createElement("style")');
    expect(auto).toMatch(/\[data-scope-pithy-[a-z0-9]+\]/);
    expect(auto).toMatch(/export default function X\b/);
  });

  it('bakes the scope attribute into template tags so @for/@if clones stay scoped', () => {
    const sfc = `<template>
      <ul><li @for="(item, i) of xs()" track="item.id">{{ item().n }}</li></ul>
    </template>
    <script lang="ts">
      import { signal } from "@pithyjs/signals";
      const xs = signal([]);
    </script>
    <style>.li { color: red; }</style>`;
    const compiled = compileToModule(parsePithyFile(sfc), {
      filename: 'L.pithy',
      scopeId: 'pithy-z',
    });
    const tmpl =
      compiled.match(/return html\((".*?"), __pithy_ctx\);/s)?.[1] ?? '';
    // Both the static <ul> and the looped <li> carry the scope attribute in the
    // template string, so the runtime clone of each item is scoped too.
    expect(tmpl).toContain('<ul data-scope-pithy-z=');
    expect(tmpl).toContain('<li data-scope-pithy-z=');
    // Interpolations are preserved intact (their `<`/`>` never mistaken for tags).
    expect(tmpl).toContain('{{ item().n }}');
  });

  it('does not bake scope attributes into <tag>-like substrings inside quoted values', () => {
    const sfc = `<template><div title="<b>hi</b>" class="box"></div></template>
    <style>.box { color: red; }</style>`;
    const out = compileToModule(parsePithyFile(sfc), {
      filename: 'Q.pithy',
      scopeId: 'pithy-q',
    });
    expect(out).toContain('<div data-scope-pithy-q='); // the real <div> is scoped...
    expect(out).not.toContain('<b data-scope'); // ...but <b> inside the value is not
    expect(out).toContain('<b>hi</b>'); // attribute value preserved intact
  });

  it('does not bake the scope attribute onto PascalCase component tags', () => {
    const sfc = `<template><Child></Child></template>
    <script lang="ts">
      import Child from "./child.pithy";
    </script>
    <style>div { color: red; }</style>`;
    const compiled = compileToModule(parsePithyFile(sfc), {
      filename: 'P.pithy',
      scopeId: 'pithy-q',
    });
    // Component tag stays untagged — a parent's scope must not forward onto a child root.
    expect(compiled).not.toContain('<Child data-scope-');
  });

  it('accepts a props argument and merges it into the context', () => {
    // Factory takes props; context spreads them so the template can read prop names.
    expect(out).toMatch(/export default function Counter\(props = \{\}\)/);
    expect(out).toContain('const __pithy_ctx = { ...props');
  });

  it('builds the context from script bindings, not template identifiers', () => {
    const ctx = out.match(/__pithy_ctx = \{([^}]*)\}/)?.[1] ?? '';
    // Script-declared consts + the value import are present...
    expect(ctx).toContain('count');
    expect(ctx).toContain('increment');
    expect(ctx).toContain('signal');
  });

  it('excludes @for loop variables from the context (no ReferenceError at load)', () => {
    const loopSfc = `<template>
      <li @for="(item, i) of rows()" track="item.id">{{ i() }}: {{ item().name }}</li>
    </template>
    <script lang="ts">
      import { signal } from "@pithyjs/signals";
      const rows = signal([]);
    </script>`;
    const loopOut = compileToModule(parsePithyFile(loopSfc), {
      filename: 'L.pithy',
    });
    const ctx = loopOut.match(/__pithy_ctx = \{([^}]*)\}/)?.[1] ?? '';
    expect(ctx).toContain('rows'); // the collection signal is a real binding
    expect(ctx).not.toMatch(/\bitem\b/); // loop item is runtime-supplied, not a binding
    expect(ctx).not.toMatch(/\bi\b/);
  });

  it('hoists imports to module scope and runs the script body inside the factory', () => {
    // Import is at module scope (before the factory)...
    expect(out).toMatch(
      /import \{ signal \} from "@pithyjs\/signals"[\s\S]*export default function Counter/
    );
    // ...while the per-instance declarations live inside the factory body, so each
    // instance builds its own signals rather than sharing a module singleton.
    const bodyStart = out.indexOf('export default function Counter');
    const factoryBody = out.slice(bodyStart);
    expect(factoryBody).toContain('const count = signal(0)');
    expect(factoryBody).not.toContain('import {'); // no imports moved inside
  });

  it('passes imported PascalCase components as __importedIdentifiers in the context', () => {
    const sfc = `<template><Child></Child><p>{{ x() }}</p></template>
    <script lang="ts">
      import { signal } from "@pithyjs/signals";
      import Child from "./child.pithy";
      const x = signal(0);
    </script>`;
    const compiled = compileToModule(parsePithyFile(sfc), {
      filename: 'Parent.pithy',
    });
    // 5th arg is a Set naming the child component (uppercase binding)...
    expect(compiled).toContain('new Set(["Child"])');
    // ...and lowercase bindings (signal, x) are NOT treated as components.
    expect(compiled).not.toContain('"signal"])');
    expect(compiled).not.toMatch(/new Set\(\[[^\]]*"x"/);
  });

  it('types the factory parameter when the script declares a Props type', () => {
    const typed = `<template><p>{{ label }}</p></template>
    <script lang="ts">
      type Props = { label: string };
      const { label = "?" } = props;
    </script>`;
    // Default is cast so a Props with REQUIRED fields still type-checks
    // (`{}` alone would not be assignable to `{ label: string }`).
    expect(
      compileToModule(parsePithyFile(typed), { filename: 'T.pithy' })
    ).toContain('function T(props: Props = {} as Props)');
    // Without a Props type the parameter stays untyped.
    const untyped = `<template><p>hi</p></template>
    <script lang="ts">const x = 1;</script>`;
    expect(
      compileToModule(parsePithyFile(untyped), { filename: 'U.pithy' })
    ).toContain('function U(props = {})');
  });

  it('does not hoist import.meta member access as a static import', () => {
    const sfc = `<template><p>{{ dev() }}</p></template>
    <script lang="ts">
      import { signal } from "@pithyjs/signals";
      const dev = () => import.meta.env?.DEV ?? false;
    </script>`;
    const out = compileToModule(parsePithyFile(sfc), { filename: 'IM.pithy' });
    const head = out.slice(0, out.indexOf('export default function IM'));
    const body = out.slice(out.indexOf('export default function IM'));
    // The real import is hoisted...
    expect(head).toContain('import { signal } from "@pithyjs/signals"');
    // ...but import.meta stays in the factory body (not hoisted to module scope).
    expect(head).not.toContain('import.meta');
    expect(body).toContain('import.meta.env');
  });

  it('falls back to a generated scope id when scopeId is empty/whitespace', () => {
    const sfc = `<template><p>hi</p></template><style>p { color: red; }</style>`;
    for (const scopeId of ['', '   ']) {
      const out = compileToModule(parsePithyFile(sfc), {
        filename: 'W.pithy',
        scopeId,
      });
      // No empty scope id leaking into attribute names or the dedup key...
      expect(out).not.toContain('data-scope-=');
      expect(out).not.toContain('data-pithy-scope=""');
      // ...a real generated `pithy-<hash>` id is used instead.
      expect(out).toMatch(/data-scope-pithy-[a-z0-9]+/);
    }
  });

  it('sanitizes a user-supplied scopeId so it cannot break/inject the selector', () => {
    const out = compileToModule(
      parsePithyFile(
        `<template><p>hi</p></template><style>p { color: red; }</style>`
      ),
      { filename: 'S.pithy', scopeId: 'evil"] { } bad' }
    );
    // No raw quote/bracket from the scopeId leaks into the generated querySelector,
    // attribute name, or CSS selector.
    expect(out).not.toContain('evil"]');
    expect(out).toMatch(/data-pithy-scope="[a-z0-9_-]+"/);
    expect(out).toMatch(/\[data-scope-[a-z0-9_-]+\]/);
  });

  it('lets the script body read the props parameter', () => {
    const sfc = `<template><p>{{ label }}</p></template>
    <script lang="ts">
      const label = props.label ?? "default";
    </script>`;
    const propOut = compileToModule(parsePithyFile(sfc), {
      filename: 'P.pithy',
    });
    const factory = propOut.slice(propOut.indexOf('export default function P'));
    // The body references props BEFORE the ctx is assembled — only possible because
    // the body runs inside the factory where `props` is in scope.
    expect(factory).toContain('const label = props.label');
  });

  it('derives a valid JS identifier for the factory name from any filename', () => {
    // Leading digit / punctuation would make `export default function <name>` a
    // syntax error — the name is sanitized and prefixed with `_` when needed.
    const p = parsePithyFile(`<template><p>hi</p></template>`);
    expect(compileToModule(p, { filename: '01-foo.pithy' })).toContain(
      'export default function _01foo('
    );
    expect(compileToModule(p, { filename: '123.pithy' })).toContain(
      'export default function _123('
    );
    // A filename that sanitizes to nothing falls back to a safe default.
    expect(compileToModule(p, { filename: '.pithy' })).toContain(
      'export default function PithyComponent('
    );
  });

  it('masks regex literals so their braces/parens do not skew binding extraction', () => {
    const sfc = `<template><p>{{ a() }}{{ b() }}</p></template>
    <script lang="ts">
      import { signal } from "@pithyjs/signals";
      const a = signal(0);
      const re = /[{(]/g;
      const b = signal(1);
    </script>`;
    const ctx =
      compileToModule(parsePithyFile(sfc), { filename: 'R.pithy' }).match(
        /__pithy_ctx = \{([^}]*)\}/
      )?.[1] ?? '';
    // `b`, declared AFTER a regex with unbalanced `{`/`(`, is still found — the regex
    // contents were masked, so they never bumped the depth counter.
    expect(ctx).toContain('a');
    expect(ctx).toContain('re');
    expect(ctx).toContain('b');
  });

  it('captures every declarator in a multi-declarator const/let/var statement', () => {
    const sfc = `<template><p>{{ a() }}{{ b }}{{ d }}</p></template>
    <script lang="ts">
      const a = signal(0), b = 2;
      let c = fn(1, 2),
        d = 3;
    </script>`;
    const ctx =
      compileToModule(parsePithyFile(sfc), { filename: 'D.pithy' }).match(
        /__pithy_ctx = \{([^}]*)\}/
      )?.[1] ?? '';
    // Both declarators on each statement are in scope (commas inside `fn(1, 2)` are
    // nested and don't split the declarator list).
    expect(ctx).toContain('a');
    expect(ctx).toContain('b');
    expect(ctx).toContain('c');
    expect(ctx).toContain('d');
  });

  it('excludes nested (non-top-level) declarations and type-only imports', () => {
    const sfc = `<template><p>{{ top() }}</p></template>
    <script lang="ts">
      import type { Thing } from "./types";
      import { signal } from "@pithyjs/signals";
      const top = signal(0);
      const handler = () => { const innerLocal = 1; return innerLocal; };
    </script>`;
    const ctx =
      compileToModule(parsePithyFile(sfc), { filename: 'N.pithy' }).match(
        /__pithy_ctx = \{([^}]*)\}/
      )?.[1] ?? '';
    expect(ctx).toContain('top');
    expect(ctx).toContain('handler');
    expect(ctx).not.toContain('innerLocal'); // declared inside a function body
    expect(ctx).not.toContain('Thing'); // type-only import (erased at build)
  });

  it('renders an empty template when there is no <template> block', () => {
    const out = compileToModule(
      parsePithyFile(`<script lang="ts">const x = 1;</script>`),
      { filename: 'E.pithy' }
    );
    expect(out).toContain('return html("", __pithy_ctx);');
  });

  it('scopes normal rules but does not corrupt @media / @keyframes', () => {
    const sfc = `<template><div class="box"></div></template>
    <style>
      .box { color: red; }
      @media (min-width: 600px) { .inner { color: blue; } }
      @media screen, print { .p { color: green; } }
      @keyframes spin { from { opacity: 0; } to { opacity: 1; } }
    </style>`;
    const out = compileToModule(parsePithyFile(sfc), {
      filename: 'M.pithy',
      scopeId: 'pithy-m',
    });
    expect(out).toContain('.box[data-scope-pithy-m]'); // top-level rule scoped
    // rules INSIDE an at-rule block are scoped too (no global leakage under @media)
    expect(out).toContain('.inner[data-scope-pithy-m]');
    expect(out).toContain('.p[data-scope-pithy-m]');
    // at-rule preludes + keyframe steps left intact (no attribute appended)
    expect(out).not.toMatch(/@media[^{]*\[data-scope/);
    expect(out).not.toMatch(/@keyframes[^{]*\[data-scope/);
    // comma-separated at-rule prelude is NOT split/scoped (e.g. `screen, print`)
    expect(out).toContain('@media screen, print');
    expect(out).not.toContain('print[data-scope');
    expect(out).not.toContain('from[data-scope');
    expect(out).not.toContain('to[data-scope');
  });

  it('keeps line alignment through multi-line comments/templates when hoisting imports', () => {
    const sfc = `<template><p>{{ x() }}</p></template>
    <script lang="ts">
      /*
       * Multi-line block comment.
       * import Fake from "./fake";
       */
      const banner = \`multi
      line
      template\`;
      import { signal } from "@pithyjs/signals";
      const x = signal(0);
    </script>`;
    const out = compileToModule(parsePithyFile(sfc), { filename: 'B.pithy' });
    const head = out.slice(0, out.indexOf('export default function B'));
    const body = out.slice(out.indexOf('export default function B'));
    // The real import survives the multi-line comment + template above it and is
    // hoisted (masking preserves newlines, so masked lines stay aligned)...
    expect(head).toContain('import { signal } from "@pithyjs/signals"');
    // ...the commented-out import is NOT hoisted, and the multi-line template
    // literal is preserved intact in the factory body.
    expect(head).not.toContain('Fake');
    expect(body).toContain('multi');
  });

  it('does not hoist import statements that live inside comments', () => {
    const sfc = `<template><p>hi</p></template>
    <script lang="ts">
      // import Commented from "./nope";
      /* import Blocked from "./also-nope"; */
      import { signal } from "@pithyjs/signals";
      const x = signal(0);
    </script>`;
    const out = compileToModule(parsePithyFile(sfc), { filename: 'C.pithy' });
    // Only the real import is hoisted to module scope (before the factory)...
    const head = out.slice(0, out.indexOf('export default function C'));
    expect(head).toContain('import { signal } from "@pithyjs/signals"');
    // ...the commented-out ones are NOT turned into live module-scope imports.
    expect(head).not.toContain('Commented');
    expect(head).not.toContain('Blocked');
  });
});
