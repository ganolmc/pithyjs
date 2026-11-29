# PithyJS for coding agents

Guidance for an agent writing code in a project that uses PithyJS. It works with any agent; the file is named for Claude Code, which reads it.

## Look it up, then check it

The `@pithyjs/mcp` server answers from the published packages' annotated source, with citations, and says `found: false` instead of guessing. Add it to the project's `.mcp.json`:

```json
{
  "mcpServers": {
    "pithyjs": {
      "command": "npx",
      "args": ["-y", "@pithyjs/mcp@beta"]
    }
  }
}
```

- Before using an API or a ui-kit component: `get_api`, `get_component`, `get_tokens`, or `search`.
- After writing an `html` template or a `.pithy` file: `validate_template`.
- After writing CSS or SCSS: `check_tokens`.
- After writing a component spec: `validate_pidl`.
- On a PithyJS error message: `explain_error`.
- For a new route or component: `scaffold_route`, `scaffold_component`. They return files; they write nothing.

The same package ships five agent skills (signals, router, directives, ui-kit, design tokens). `npx @pithyjs/mcp@beta skills install` copies them into `.claude/skills/`, where Claude Code loads them on their own.

The full tool list is in [`packages/mcp/README.md`](packages/mcp/README.md).

## Rules that are easy to get wrong

- **A component attribute is JavaScript.** On a component tag, every attribute except `class`, `slot` and `data-*` is parsed as an expression. Quote a string inside the quotes: `<Button variant="'outline'" />`. A bare `variant="outline"` reads a variable named `outline`. A multi-word value such as `aria-label="Copy command"` does not parse, and the attribute is dropped without an error. The Vite plugin warns on all of these; `validate_template` reports them.
- **Do not quote what is not a string.** `level="3"` and `disabled="true"` pass a number and a boolean. `landmark="'false'"` passes the string `'false'`, which is truthy.
- **`class` and `slot` are literals** on a component tag: `class="card"`, not `class="'card'"`; `<Text slot="fallback" />`, not `slot="'fallback'"`, which fills no slot.
- **A component returns `{ el, destroy }`.** `destroy()` stops the component's effects and removes its listeners.
- **Signals are read inside a reactive context** (`effect`, `computed`, a template binding). Wrap a deliberate one-off read in `untrack()`.
- **Styles use design tokens only:** `var(--color-primary)`, `var(--space-md)`, `var(--radius-md)`, `var(--font-size-body)`. There is no `--font-size-md`. `check_tokens` names an unknown token and suggests the closest one.
- **Logical properties only:** `margin-inline-start`, not `margin-left`; `inline-size`, not `width`.
- **Compose pages from `@pithyjs/ui-kit`:** `Button`, `Heading`, `Text`, `Badge`, `NavLink`, rather than raw `<button>`, `<h1>` or `<a>`. Raw `<ul>`, `<dl>`, `<code>` and `<section>` are fine.
- **Write component tags self-closing:** `<Button text="'Save'" />`.

## This repository

This is a read-only mirror of the published packages; see [`README.md`](README.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).
