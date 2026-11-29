# @pithyjs/skills-pack

Five agent skills for people building apps with PithyJS, generated from the source, never written by hand:

| Skill                 | Covers                                                                 |
| --------------------- | ---------------------------------------------------------------------- |
| `pithy-signals`       | `signal`, `computed`, `effect`, `batch`, `untrack`: what tracks and what does not notify |
| `pithy-router`        | Route file names, guards, loaders, layouts, `createRouter`, `bootstrap` |
| `pithy-directives`    | `{{ }}`, `[attr]`, `@event`, `@if`, `@for`, `@switch`, `@bind`, `@defer` |
| `pithy-ui-kit`        | Composing `@pithyjs/ui-kit` components and passing their props          |
| `pithy-design-tokens` | Which `--*` tokens exist, logical CSS, the a11y SCSS mixins, theming    |

This package is private. What ships is the zip.

## Install the skills

`npx @pithyjs/mcp@beta skills install` writes them into a project (see [`@pithyjs/mcp`](../mcp/README.md)). The zip is the same files: the playground serves it at `/downloads/pithyjs-skills-<release line>.zip` and links it from `/ai`, built from the same commit as that page. To build it here, run `pnpm --filter @pithyjs/skills-pack build` and take `dist/pithyjs-skills-<release line>.zip` (for example `pithyjs-skills-0.1-beta.zip`). Its `pithyjs-skills.json` names the version of each package the skills describe.

```bash
unzip pithyjs-skills-0.1-beta.zip -d .claude/skills
```

That gives `.claude/skills/pithy-<name>/SKILL.md`. The skills load on their own when a task matches their description (`user-invocable: false`). Their names start with `pithy-`, so they do not clash with this repository's internal skills.

## Regenerate

```bash
pnpm --filter @pithyjs/skills-pack generate   # rewrite skills/
pnpm --filter @pithyjs/skills-pack check      # exit 1 if skills/ is out of date
pnpm --filter @pithyjs/skills-pack build      # write dist/pithyjs-skills-<release line>.zip
```

Generation reads, with no network and no LLM:

- **Codex, public scope**, through `@pithyjs/codex/reader`: every signature, summary and stability, and the examples, from `@codexApi` and `// @codex:example` in the source. `codex.index.json`, which CI re-syncs after merge, only decides which entries are public; the text comes from the annotations, so that sync does not change a listed API's line. CI runs `pnpm check:skills` on every PR, which runs `check` and this package's tests, since `vitest --changed` cannot see the files they read.
- **`knowledge/<skill>.json`**: the curated gotchas, decisions and invariants.
- **`src/clusters.ts`**: which APIs each skill lists, in what order, and which token families.
- **PIDL specs** (component props) and **`token-names.json`** (design tokens).

Each SKILL.md has a 300-line budget, frontmatter included. Over it, examples go first, then APIs from the end; curated items are never cut, and generation fails if they alone do not fit. The output has no dates, LF endings and sorted inputs, and the zip stores sorted entries with a fixed 1980-01-01 timestamp, so two builds are byte-identical.

## Curating knowledge

An item is `{ kind, rule, why?, fix?, example?, lang?, source: { file, anchor }, atom? }`, with `kind` one of `gotcha`, `decision` or `invariant`. Items render in file order within their kind.

- `source.file` is the repo file that implements or enforces the rule, and `anchor` a literal string in it. A test fails when the anchor disappears, so an item cannot outlive the code it describes. The path is never printed.
- `atom` is the knowledge-base alias the item came from, when there is one. Do not invent one.
- Write for app authors: no bug ids, PR numbers, repo paths or engine internals. A test rejects them.
- Every fenced block must be correct code. `ts` blocks with an `html` template must be complete modules: the Vite plugin's template check runs on each.

## Tests

`pnpm --filter @pithyjs/skills-pack test` checks:

- **Determinism**: committed files equal a fresh generation, also with every input shuffled.
- **Budget and frontmatter**: line count, `name`, `description` length, third person, a "Do NOT use for" clause.
- **Accuracy**, against oracles independent of the generator: each API is an export of the entry an app imports, resolved by the TypeScript checker; each signature equals its `@codexApi`, parsed from the source file (a staleness check, since the generator reads the same annotation); each signature's parameter names and count match the declaration the TypeScript checker sees; each listed prop is a property of the component's props type; each `--token` exists; each import in a code block names a real export; code blocks pass the Vite plugin's template check.
- **Usefulness**: `eval/questions.json` holds author questions, at least five per skill, and the fact each skill must state to answer them.
- **Zip**: byte-stable output that passes `unzip -t`.

## Live eval

`node eval/run-eval.mjs [model]` runs `claude -p` on six coding tasks, once in an empty project and once with the pack in `.claude/skills/`, at most 12 invocations, and scores each answer for unknown tokens, bare-word string props, quoted numbers, `+page.ts` names, `$index`, non-self-closing tags, foreign APIs, in-place mutation and physical CSS. A pair with a failed or empty call is listed under `invalid`, left out of the totals, and makes the run exit 1. It is not part of CI. `eval/results.json` holds the last run's scores and short excerpts.

Last run, `haiku`, 12 invocations: **11 violations without the pack, 0 with it**. The `tokens-card` task produced five invented `--pithy-*` tokens and a `border-left` without it; `directives-list` used `$index`. The checks do not see everything the excerpts show. Without the pack the guard task invented a `_middleware.ts` route file, and the ui-kit task imported `html` and `signal` from `@pithyjs/ui-kit`. With it, every import named the right package, but the guard answer is not a full success despite its 0: it put the guard in `src/routes/admin/config.ts`, which covers `/admin` only, never `/admin/users`. That run predates the router gotcha now covering this case, and has not been repeated.
