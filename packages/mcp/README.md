# @pithyjs/mcp

An [MCP](https://modelcontextprotocol.io) server that gives coding agents grounded knowledge of PithyJS: API and component lookup, template, token and PIDL checks, error explanations, and route and component scaffolds. It speaks stdio.

Every lookup answer carries `citations` (`{ entryId?, file, line? }`) taken from the annotated source, and a lookup that finds nothing returns `found: false` instead of a guess. Code examples come only from tests marked `// @codex:example`; none are made up.

## Installation

<!-- @codex:auto install="@pithyjs/mcp" -->
```bash
npm install @pithyjs/mcp
```

```bash
pnpm add @pithyjs/mcp
```

```bash
yarn add @pithyjs/mcp
```
<!-- @codex:end -->

You do not need to install it to use it: `npx @pithyjs/mcp` runs the server.

## Two modes

| Mode             | Command                                  | Answers from                                                         | Covers                               |
| ---------------- | ---------------------------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| Public (default) | `pithy-mcp`                              | `dist/snapshot.json`, built from the repo when this package is built | Published packages only              |
| Repo             | `pithy-mcp --source=repo [--root <dir>]` | A PithyJS checkout, re-read when more than 5 s old                   | Every package, private ones included |

Both modes build the same `Knowledge` object, and the tools only ever read that object. In repo mode `--root` defaults to the nearest directory at or above the working directory that holds `codex.index.json`. Repo mode needs `@pithyjs/codex` (an optional peer dependency), which a PithyJS checkout already has. Public mode never loads it.

### `.mcp.json`, public mode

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

### Repo mode inside the PithyJS repository

The repository's own `.mcp.json` registers the server as `pithy`. It runs `scripts/pithy-mcp.mjs` from the checkout or worktree root. That installs what the server needs when there is no install (not the apps: run `pnpm install` yourself for those), and builds when `scripts/check-dist.mjs packages/mcp --self` finds the server or a package it loads not built from its current source (content stamps, dependencies such as the compiler included); then it starts repo mode. A build that fails leaves no stamp, so the server does not start on a partly written `dist/`; the launcher says so on stderr and `/mcp` shows it failed. Nothing needs installing, building or restarting by hand:

- a cold start (install and build) took 18 to 23 s, inside Claude Code's 30 s startup limit (`MCP_TIMEOUT`);
- the server rebuilds its knowledge on a call when it is more than 5 s old (150–450 ms), so an edit to an existing API, a PIDL spec or the token names reaches the next call;
- a new `@codex`/`@codexApi` entry appears only once `codex.index.json` lists it, which CI's codex sync does after merge.

### Usage log

`PITHY_MCP_LOG=<file>` appends one JSON line per tool call: tool, outcome (`found`, `not-found`, `ok`, `issues`, `invalid`, `error`), duration, a count, and the lookup text of `search`, `get_api`, `get_component`, `get_tokens`, `explain_error` and the scaffolds. Code, CSS and specs are never logged, only their length. Nothing leaves the machine. `PITHY_MCP_LOG=off` logs nothing. The repository's launcher turns it on, writing to `~/.pithy/mcp-usage.jsonl`, unless it is set to `off`. `node scripts/mcp-usage.mjs [--since <date>] [--json]` reports from it and from Claude Code's session logs.

## Tools

| Group    | Tool                 | Input                                                                                      | Returns                                                                                                                                                                                                                                                                                                                                            |
| -------- | -------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Know     | `search`             | `query`, `limit?` (1–50, default 10)                                                       | Ranked entries, APIs and components, each with citations                                                                                                                                                                                                                                                                                           |
| Know     | `get_api`            | `query`: an entry id (`pithy.babel.validate-template`) or an API name (`validateTemplate`) | Entries with signatures, docs, `@codex:example` examples and citations                                                                                                                                                                                                                                                                             |
| Know     | `get_component`      | `name`: `Button`, `button`, `cta-section` or `ui.button`                                   | The component's PIDL spec and its file                                                                                                                                                                                                                                                                                                             |
| Know     | `get_tokens`         | `category?`: `color`, `space`, `radius`…                                                   | Token names from the design system's generated manifest                                                                                                                                                                                                                                                                                            |
| Check    | `validate_template`  | `code`, `filename?` (default `component.ts`)                                               | The Vite plugin's component-attribute findings, run with ui-kit's `componentScopes` and no `tsconfig.json` lookup; a parse error comes back as `error`, and a `.pithy` result carries a `note` on what the check cannot see there                                                                                                                  |
| Check    | `check_tokens`       | `css`                                                                                      | Unknown tokens (with a did-you-mean); raw hex, rgb(), hsl(), oklch()… colors in values, custom props, Sass variables and at-rule arguments (named colors pass); physical margin, padding, border, corner-radius, inset, width/height properties and left/right in `text-align`, `float`, `clear`. Lists the first 200 of `total`, with `truncated` |
| Check    | `validate_pidl`      | `spec`: an object or JSON text                                                             | Errors and warnings by JSON path. A spec is valid only if the registry's own `extractPublic` also accepts it                                                                                                                                                                                                                                       |
| Fix      | `explain_error`      | `message`                                                                                  | The catalog's explanation and the file that emits the message, or `found: false` with related search hits                                                                                                                                                                                                                                          |
| Scaffold | `scaffold_route`     | `path`, `options?: { loader?, layout? }`                                                   | `{ files: [{ path, contents }] }` for `src/routes/<path>/page.ts` (plus `loader.ts`, `layout.ts`). A catch-all must be the last URL segment                                                                                                                                                                                                        |
| Scaffold | `scaffold_component` | `name` (PascalCase), `kind?` (`atom`, `molecule`, `organism`, `section`)                   | `{ files }`: a `.ts` component returning the `html` handle (`{ el, destroy }`), token-only SCSS and a `.pidl.json`; refuses a name ui-kit already exports                                                                                                                                                                                          |

The scaffold tools write nothing; the agent writes the files it gets back. Their output parses as TypeScript and passes this server's own `validate_template`, `check_tokens` and `validate_pidl`. Every tool is annotated read-only.

`explain_error` gives a router error's recovery as the taxonomy recommends it (`getRecoveryStrategy()`). The router acts on only one of them itself: the outlet renders no error UI for `silent-fail`.

## Resources

| URI                        | Content                                    |
| -------------------------- | ------------------------------------------ |
| `pithy://entry/{id}`       | An entry, as `get_api` returns it          |
| `pithy://component/{name}` | A PIDL spec, as `get_component` returns it |
| `pithy://tokens`           | Every token name                           |

## Input guard

Every `tools/call` (and `resources/read`) is checked as it arrives, before any schema parses it. A request is answered with JSON-RPC error `-32602` and never reaches a tool when its arguments hold an own key `__proto__`, `constructor` or `prototype` at any depth, a symbol, a function or an object that is not plain, are nested deeper than 32, or hold more than 20,000 values or 2,000,000 characters.

## Agent skills

The package also ships the PithyJS Skills Pack: five `SKILL.md` files (`pithy-signals`, `pithy-router`, `pithy-directives`, `pithy-ui-kit`, `pithy-design-tokens`) generated from the same Codex data, plus `pithyjs-skills.json`, which names the package versions they describe. To copy them into a project's `.claude/skills/`:

```bash
npx @pithyjs/mcp@beta skills install            # into the working directory
npx @pithyjs/mcp@beta skills install --dir ../app
```

It overwrites the `pithy-*` skills and the manifest from an earlier install and leaves other skills alone. It refuses, and writes nothing, when the project has none of those packages in a `node_modules` at or above it (as Node resolves them), or has one on another release line than the skills: major.minor plus the prerelease tag, so `0.1.0-beta.23` and `0.1.0-beta.30` match, while `0.1.0` and `0.2.0-beta.1` do not. The message names the package and both versions; install the `@pithyjs/mcp` release built for that line. `--force` installs anyway.

On startup the server reads `.claude/skills/pithyjs-skills.json` in its working directory. When an installed package is on another release line than the skills, it prints one line to stderr naming it and the install command. Missing skills print nothing.

Without the package, `pnpm --filter @pithyjs/skills-pack build` in a checkout writes the same files as `dist/pithyjs-skills-<release line>.zip`, for `unzip -d .claude/skills`.

## Programmatic use

```ts
import { connectPithyServer, createPithyServer, loadSnapshot } from '@pithyjs/mcp';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

await connectPithyServer(createPithyServer(loadSnapshot()), new StdioServerTransport());
```

Importing the package starts nothing. `buildKnowledge(root, 'public' | 'all')` builds the knowledge from a checkout. `createPithyServer` also takes a function returning the current knowledge, and `{ log, mode }`, where `log` receives one usage entry per tool call. `installSkills({ projectDir, force? })` and `skillsMismatch(projectDir)` are the `skills install` command and the startup check.

## API

<!-- @codex:auto api="pithy.mcp.*" -->
| API | Component | Signature | Stability | Description |
| --- | --- | --- | --- | --- |
| GuardLimits | guard | `interface GuardLimits { maxDepth: number; maxValues: number; maxChars: number }` | experimental | The bounds {@link guardInput} enforces. |
| GuardError | guard | `class GuardError extends Error` | experimental | Thrown by {@link guardInput}; the message names the offending path. |
| guardInput | guard | `(value: unknown, limits?: GuardLimits) => void` | experimental | - |
| guardTransport | guard | `(inner: Transport) => Transport` | experimental | - |
| KnowledgeScope | knowledge | `type KnowledgeScope = 'public' | 'all'` | experimental | `public`: published packages only. `all`: every package in the checkout. |
| Citation | knowledge | `interface Citation { entryId?: string; file: string; line?: number }` | experimental | Where an answer comes from: a repo-relative file, and the line when known. |
| SourcePlace | knowledge | `interface SourcePlace { pkg: string; file: string; line: number }` | experimental | An annotation's package, repo-relative file and line. |
| KnowledgeApi | knowledge | `interface KnowledgeApi` | experimental | One `@codexApi`, joined with the declaration it annotates. |
| KnowledgeExample | knowledge | `interface KnowledgeExample { name: string; file: string; line: number; code: string }` | experimental | A test marked `// @codex:example <entry id>`. |
| KnowledgeEntry | knowledge | `interface KnowledgeEntry` | experimental | A Codex entry with its APIs, places and examples. |
| KnowledgeComponent | knowledge | `interface KnowledgeComponent { name: string; id: string; file: string; spec: Record<string, unknown> }` | experimental | A PIDL spec and the file it was read from. |
| Knowledge | knowledge | `interface Knowledge` | experimental | Everything the tools answer from. Serialised as `dist/snapshot.json`. |
| CodexDataLike | knowledge | `interface CodexDataLike` | experimental | The shape `readCodex` from `@pithyjs/codex/reader` returns. |
| assembleKnowledge | knowledge | `(codex: CodexDataLike, scope: KnowledgeScope, components: KnowledgeComponent[], tokens: Knowledge['tokens']) => Knowledge` | experimental | - |
| buildKnowledge | knowledge | `(root: string, scope: KnowledgeScope) => Promise<Knowledge>` | experimental | - |
| loadSnapshot | knowledge | `(file?: string | URL) => Knowledge` | experimental | - |
| findRepoRoot | knowledge | `(from: string) => string | null` | experimental | - |
| entryCitations | knowledge | `(entry: KnowledgeEntry) => Citation[]` | experimental | - |
| NotFound | lookup | `interface NotFound { found: false; query: string; message: string; suggestions: SearchHit[] }` | experimental | What a lookup returns instead of a guess. |
| ApiResult | lookup | `type ApiResult = { found: true; query: string; entries: KnowledgeEntry[]; citations: Citation[] } | NotFound` | experimental | The entries an id or API name resolves to, with their citations. |
| ComponentResult | lookup | `type ComponentResult = { found: true; component: KnowledgeComponent; citations: Citation[] } | NotFound` | experimental | A PIDL spec and its citation. |
| getApi | lookup | `(k: Knowledge, query: string) => ApiResult` | experimental | - |
| getComponent | lookup | `(k: Knowledge, name: string) => ComponentResult` | experimental | - |
| PidlIssue | pidl | `interface PidlIssue { path: string; message: string }` | experimental | A problem at a JSON path such as `props[2].enum`; `''` is the whole spec. |
| PidlResult | pidl | `interface PidlResult { valid: boolean; errors: PidlIssue[]; warnings: PidlIssue[]; citations: Citation[] }` | experimental | `valid` when there are no errors; warnings do not fail a spec. |
| validatePidl | pidl | `(input: unknown) => PidlResult` | experimental | - |
| refreshing | refresh | `(first: Knowledge, build: () => Promise<Knowledge>, maxAgeMs?: number, now?: () => number) => () => Promise<Knowledge>` | experimental | - |
| ScaffoldFile | scaffold | `interface ScaffoldFile { path: string; contents: string }` | experimental | A file to create, at a path relative to the app root. |
| Scaffold | scaffold | `interface Scaffold { files: ScaffoldFile[] }` | experimental | Files for the caller to write; nothing is written here. |
| ComponentKind | scaffold | `type ComponentKind = 'atom' | 'molecule' | 'organism' | 'section'` | experimental | The PIDL level of a scaffolded component. |
| scaffoldRoute | scaffold | `(path: string, options?: { loader?: boolean; layout?: boolean }) => Scaffold` | experimental | - |
| takenComponentNames | scaffold | `(k: Knowledge) => string[]` | experimental | - |
| scaffoldComponent | scaffold | `(name: string, kind?: ComponentKind, existing?: readonly string[]) => Scaffold` | experimental | - |
| SearchHit | search | `interface SearchHit` | experimental | One ranked result. `id` is an entry id, `"<entry id> <api>"`, or a component name. |
| MAX_SEARCH_LIMIT | search | `50` | experimental | The most hits one search returns. |
| tokenize | search | `(text: string) => string[]` | experimental | - |
| search | search | `(k: Knowledge, query: string, limit?: number) => SearchHit[]` | experimental | - |
| TOOL_NAMES | server | `readonly string[]` | experimental | Every tool the server registers. |
| PithyServerOptions | server | `interface PithyServerOptions { log?: (entry: UsageEntry) => void; mode?: 'repo' | 'snapshot' }` | experimental | `log` receives one entry per tool call; `mode` is recorded in it. |
| createPithyServer | server | `(knowledge: Knowledge | (() => Promise<Knowledge>), options?: PithyServerOptions) => McpServer` | experimental | - |
| connectPithyServer | server | `(server: McpServer, transport: Transport) => Promise<void>` | experimental | - |
| InstallResult | skills | `interface InstallResult { ok: boolean; written: string[]; message: string }` | experimental | What {@link installSkills} did: `written` is relative to `.claude/skills`. |
| InstallOptions | skills | `interface InstallOptions { projectDir: string; force?: boolean; bundleDir?: string }` | experimental | Where to install, and whether to skip the version checks. |
| bundledSkillsDir | skills | `() => string` | experimental | - |
| readProjectVersions | skills | `(projectDir: string, names: string[]) => Record<string, string>` | experimental | - |
| installSkills | skills | `(options: InstallOptions) => InstallResult` | experimental | - |
| skillsMismatch | skills | `(projectDir: string) => string | null` | experimental | - |
| TemplateCheck | template | `interface TemplateCheck { filename: string; checked: boolean; ok: boolean; findings: TemplateFinding[]; error?: string; note?: string }` | experimental | `checked` is false when the file type is one the plugin never reads. `ok` is true only for a checked module with no findings and no error. |
| checkTemplate | template | `(code: string, filename?: string) => Promise<TemplateCheck>` | experimental | - |
| suggestToken | tokens | `(token: string, known: ReadonlySet<string>) => string | null` | experimental | - |
| TokenIssue | tokens | `interface TokenIssue` | experimental | One problem `check_tokens` found. |
| TokenCheck | tokens | `interface TokenCheck { ok: boolean; issues: TokenIssue[]; total: number; truncated: boolean }` | experimental | `ok` when there are no issues; `issues` lists the first 200 of `total`. |
| checkTokens | tokens | `(css: string, names: readonly string[]) => TokenCheck` | experimental | - |
| TokensResult | tokens | `type TokensResult` | experimental | Token names with their citation, or the families when `category` is unknown. |
| getTokens | tokens | `(k: Knowledge, category?: string) => TokensResult` | experimental | - |
| UsageEntry | usage | `interface UsageEntry` | experimental | One tool call. Lookup text (`q`) is kept so misses can be studied; code, CSS and specs are not, only their `size`. |
| describeCall | usage | `(tool: string, args: Record<string, unknown>, body: unknown) => Pick<UsageEntry, 'tool' | 'outcome' | 'n' | 'q' | 'size'>` | experimental | - |
| jsonlLogger | usage | `(file: string) => (entry: UsageEntry) => void` | experimental | - |
| CatalogEntry | errors | `interface CatalogEntry` | experimental | A framework message, where it is emitted, and what it means. |
| ERROR_CATALOG | errors | `readonly CatalogEntry[]` | experimental | Framework messages `explain_error` knows, each citing the file that emits it. |
| ExplainResult | errors | `type ExplainResult` | experimental | A catalog explanation with its citation, or a plain "not known". |
| explainError | errors | `(k: Knowledge, message: string) => ExplainResult` | experimental | - |
<!-- @codex:end -->

## Examples

<!-- @codex:auto examples="pithy.mcp.*" limit="3" -->
**initializes over stdio and lists tools from the bundled snapshot**

```typescript
const [tools, privateEntry] = await withClient(
  [],
  async c =>
    [
      (await c.listTools()).tools,
      JSON.parse(
        (
          (await c.callTool({
            name: 'get_api',
            arguments: { query: 'pithy.server.middleware' },
          })) as {
            content: Array<{ text: string }>;
          }
        ).content[0].text
      ),
    ] as const
);
tools.map(t => t.name); // contains 'get_api'
tools; // has length 10
privateEntry.found; // → false
```

**rejects an own \_\_proto\_\_ key, as JSON.parse creates one**

```typescript
const value = JSON.parse('{"__proto__":{"x":1}}');
Object.getOwnPropertyNames(value); // → ['__proto__']
rejects(value, /__proto__/);
expect(() => guardInput(value)).toThrow(GuardError);
```

**builds public knowledge from published packages only**

```typescript
const k = await repoKnowledge('public');
k.format; // → 1
k.scope; // → 'public'
const places = placesOf(k);
expect(places.length).toBeGreaterThan(100);
places.filter(p => isPrivate(p.file)); // → []
```
<!-- @codex:end -->

## Testing

<!-- @codex:auto testing="pithy.mcp.server" -->
| Feature | Unit | Integration | E2E | Status |
| --- | --- | --- | --- | --- |
| TOOL_NAMES | ✓ | - | - | Missing integration |
| PithyServerOptions | - | - | - | Missing unit, integration |
| createPithyServer | ✓ | - | - | Missing integration |
| connectPithyServer | ✓ | - | - | Missing integration |
<!-- @codex:end -->

```bash
pnpm --filter @pithyjs/mcp build   # the bin test spawns dist/cli.js
cd packages/mcp && pnpm vitest run
```
