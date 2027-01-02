# @pithyjs/mcp

## 0.1.0-beta.28

### Patch Changes

- Updated dependencies [8e55f96]
  - @pithyjs/ui-kit@1.0.0-beta.52

## 0.1.0-beta.27

### Patch Changes

- @pithyjs/ui-kit@1.0.0-beta.51
- @pithyjs/vite-plugin@0.2.0-beta.38

## 0.1.0-beta.26

### Patch Changes

- Updated dependencies [8c17cab]
  - @pithyjs/ui-kit@1.0.0-beta.50
  - @pithyjs/vite-plugin@0.2.0-beta.37

## 0.1.0-beta.25

### Patch Changes

- Updated dependencies [0084e82]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
- Updated dependencies [07e4630]
- Updated dependencies [41889f4]
  - @pithyjs/ui-kit@1.0.0-beta.49
  - @pithyjs/vite-plugin@0.2.0-beta.36

## 0.1.0-beta.24

### Patch Changes

- Updated dependencies [ea5129e]
- Updated dependencies [ea5129e]
  - @pithyjs/ui-kit@1.0.0-beta.48

## 0.1.0-beta.23

### Patch Changes

- Updated dependencies [64d9495]
  - @pithyjs/ui-kit@1.0.0-beta.47
  - @pithyjs/vite-plugin@0.2.0-beta.35

## 0.1.0-beta.22

### Patch Changes

- Updated dependencies [b2fd249]
  - @pithyjs/ui-kit@1.0.0-beta.46

## 0.1.0-beta.21

### Patch Changes

- Updated dependencies [c7f6542]
  - @pithyjs/ui-kit@1.0.0-beta.45

## 0.1.0-beta.20

### Patch Changes

- Updated dependencies [3008a59]
- Updated dependencies [20ed55d]
  - @pithyjs/ui-kit@1.0.0-beta.44

## 0.1.0-beta.19

### Patch Changes

- Updated dependencies [9220841]
  - @pithyjs/ui-kit@1.0.0-beta.43
  - @pithyjs/vite-plugin@0.2.0-beta.34

## 0.1.0-beta.18

### Patch Changes

- 41bd8d4: `validate_template` keeps a `#` in a filename that names a `.pithy` or `.ts` file, as the Vite plugin does, so `Badge#1.pithy?v=1` is checked instead of read as `Badge`.
- Updated dependencies [20e2440]
- Updated dependencies [41bd8d4]
  - @pithyjs/ui-kit@1.0.0-beta.42
  - @pithyjs/vite-plugin@0.2.0-beta.33

## 0.1.0-beta.17

### Patch Changes

- Updated dependencies [6dd9e7c]
- Updated dependencies [fdc4b03]
  - @pithyjs/ui-kit@1.0.0-beta.41
  - @pithyjs/vite-plugin@0.2.0-beta.32

## 0.1.0-beta.16

### Patch Changes

- Updated dependencies [25779e5]
  - @pithyjs/ui-kit@1.0.0-beta.40

## 0.1.0-beta.15

### Patch Changes

- Updated dependencies [d7c10d2]
  - @pithyjs/ui-kit@1.0.0-beta.39
  - @pithyjs/vite-plugin@0.2.0-beta.31

## 0.1.0-beta.14

### Patch Changes

- @pithyjs/ui-kit@1.0.0-beta.38
- @pithyjs/vite-plugin@0.2.0-beta.30

## 0.1.0-beta.13

### Patch Changes

- Updated dependencies [d162942]
  - @pithyjs/ui-kit@1.0.0-beta.37

## 0.1.0-beta.12

### Patch Changes

- Updated dependencies [4782ec6]
  - @pithyjs/ui-kit@1.0.0-beta.36

## 0.1.0-beta.11

### Patch Changes

- Updated dependencies [df92bc2]
  - @pithyjs/ui-kit@1.0.0-beta.35

## 0.1.0-beta.10

### Patch Changes

- Updated dependencies [f52745d]
  - @pithyjs/vite-plugin@0.2.0-beta.29
  - @pithyjs/ui-kit@1.0.0-beta.34

## 0.1.0-beta.9

### Patch Changes

- Updated dependencies [e08c41f]
  - @pithyjs/vite-plugin@0.2.0-beta.28
  - @pithyjs/ui-kit@1.0.0-beta.33

## 0.1.0-beta.8

### Patch Changes

- Updated dependencies [7e060d7]
  - @pithyjs/vite-plugin@0.2.0-beta.27
  - @pithyjs/ui-kit@1.0.0-beta.32

## 0.1.0-beta.7

### Patch Changes

- Updated dependencies [6e7aed4]
  - @pithyjs/ui-kit@1.0.0-beta.32

## 0.1.0-beta.6

### Minor Changes

- 9715f60: The package now ships the PithyJS agent skills, and `pithy-mcp skills install [--dir <project>] [--force]` copies them into a project's `.claude/skills/`, refusing when the project's PithyJS packages are on another release line than the skills. On startup the server warns on stderr when the installed skills describe another release line than the project uses.

### Patch Changes

- Updated dependencies [71131e3]
  - @pithyjs/vite-plugin@0.2.0-beta.26
  - @pithyjs/ui-kit@1.0.0-beta.31

## 0.1.0-beta.5

### Patch Changes

- Updated dependencies [8ea4356]
- Updated dependencies [8ea4356]
  - @pithyjs/ui-kit@1.0.0-beta.30

## 0.1.0-beta.4

### Patch Changes

- Updated dependencies [34a116c]
- Updated dependencies [5869e86]
  - @pithyjs/codex@0.1.0-beta.4
  - @pithyjs/ui-kit@1.0.0-beta.29

## 0.1.0-beta.3

### Patch Changes

- 4752cb8: `PITHY_MCP_LOG=<file>` appends one JSON line per tool call (tool, outcome, duration, lookup text; never code or CSS), and repo mode re-reads the checkout when its knowledge is more than 5 s old, so edits reach the next call without a restart. The server's instructions now say which tool to call when.
- Updated dependencies [ca9313f]
  - @pithyjs/ui-kit@1.0.0-beta.28

## 0.1.0-beta.2

### Patch Changes

- Updated dependencies [cd56470]
- Updated dependencies [d549c90]
  - @pithyjs/ui-kit@1.0.0-beta.27

## 0.1.0-beta.1

### Minor Changes

- dfc5cfa: New package: `@pithyjs/mcp`, a stdio MCP server for coding agents. `npx @pithyjs/mcp` answers from a snapshot of the published packages bundled at build time; `pithy-mcp --source=repo` reads a PithyJS checkout live, private packages included. Ten tools: `search`, `get_api`, `get_component`, `get_tokens`, `validate_template`, `check_tokens`, `validate_pidl`, `explain_error`, `scaffold_route` and `scaffold_component`, plus `pithy://entry/{id}`, `pithy://component/{name}` and `pithy://tokens` resources. Answers cite the source file they come from, examples come only from `@codex:example` tests, and every tool call's raw arguments are rejected if they carry `__proto__`, `constructor` or `prototype` keys or exceed depth and size limits.

### Patch Changes

- Updated dependencies [4b64f44]
- Updated dependencies [dfc5cfa]
- Updated dependencies [dfc5cfa]
  - @pithyjs/vite-plugin@0.2.0-beta.25
  - @pithyjs/ui-kit@1.0.0-beta.26
