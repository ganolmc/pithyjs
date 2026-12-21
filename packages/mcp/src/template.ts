/** @codex { "id": "pithy.mcp.template", "title": "MCP Template Check", "category": "feature", "risk": "medium" } */

import type { TemplateFinding } from '@pithyjs/vite-plugin';

/** @codexApi {"parent":"pithy.mcp.template","name":"TemplateCheck","stability":"experimental","signature":"interface TemplateCheck { filename: string; checked: boolean; ok: boolean; findings: TemplateFinding[]; error?: string; note?: string }"} */
/**
 * `checked` is false when the file type is one the plugin never reads.
 * `ok` is true only for a checked module with no findings and no error.
 */
export interface TemplateCheck {
  filename: string;
  checked: boolean;
  ok: boolean;
  findings: TemplateFinding[];
  error?: string;
  /** For a `.pithy` file: what the check cannot see there. */
  note?: string;
}

const PITHY_NOTE =
  'In a .pithy file the plugin cannot see which names the template binds (...props), so it flags only an attribute value that does not parse; a bare word such as as="strong" passes here but is still read as JavaScript, not a string.';

type Validate = (
  code: string,
  options: {
    filename?: string;
    componentScopes?: unknown;
    tsconfigRaw?: string;
  }
) => Promise<TemplateFinding[]>;

let loaded: Promise<{ validate: Validate; scopes: unknown }> | undefined;

// Both load vite and Babel, so only on the first check, never at startup.
const load = () =>
  (loaded ??= Promise.all([
    import('@pithyjs/vite-plugin'),
    import('@pithyjs/ui-kit/compiler'),
  ]).then(([plugin, kit]) => ({
    validate: plugin.validateTemplate as Validate,
    scopes: kit.componentScopes,
  })));

/**
 * Runs the Vite plugin's component-attribute check on one module, with
 * ui-kit's `componentScopes`, as the dev server and build would.
 *
 * @param code - A `.ts` module with `html` templates, or a `.pithy` file.
 * @param filename - The module's path; a `?query` is dropped. Default `component.ts`.
 * @returns The findings, or the parse error the build would raise.
 */
/** @codexApi {"parent":"pithy.mcp.template","name":"checkTemplate","stability":"experimental","signature":"(code: string, filename?: string) => Promise<TemplateCheck>"} */
export async function checkTemplate(
  code: string,
  filename = 'component.ts'
): Promise<TemplateCheck> {
  // The Vite plugin's rule: a `#` stays in a path that already names the file.
  const path = filename.split('?', 1)[0];
  const file =
    (/\.(?:pithy|ts)$/.test(path) ? path : path.split('#', 1)[0]) ||
    'component.ts';
  if (!file.endsWith('.ts') && !file.endsWith('.pithy')) {
    return {
      filename: file,
      checked: false,
      ok: false,
      findings: [],
      error:
        'Only .ts and .pithy modules are checked; the Vite plugin reads no others.',
    };
  }
  let checker: Awaited<ReturnType<typeof load>>;
  try {
    checker = await load();
  } catch (e) {
    loaded = undefined;
    const error = `Could not load @pithyjs/vite-plugin: ${(e as Error).message}`;
    return { filename: file, checked: false, ok: false, findings: [], error };
  }
  const { validate, scopes } = checker;
  try {
    const findings = await validate(code, {
      filename: file,
      componentScopes: scopes,
      // The caller's path must not pick which tsconfig.json is read.
      tsconfigRaw: '{}',
    });
    return {
      filename: file,
      checked: true,
      ok: findings.length === 0,
      findings,
      ...(file.endsWith('.pithy') ? { note: PITHY_NOTE } : {}),
    };
  } catch (e) {
    return {
      filename: file,
      checked: true,
      ok: false,
      findings: [],
      error: (e as Error).message,
    };
  }
}
