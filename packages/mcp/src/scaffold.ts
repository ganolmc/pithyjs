/** @codex { "id": "pithy.mcp.scaffold", "title": "MCP Scaffolds", "category": "feature", "risk": "low" } */

import type { Knowledge } from './knowledge.js';

/** @codexApi {"parent":"pithy.mcp.scaffold","name":"ScaffoldFile","stability":"experimental","signature":"interface ScaffoldFile { path: string; contents: string }"} */
/** A file to create, at a path relative to the app root. */
export interface ScaffoldFile {
  path: string;
  contents: string;
}

/** @codexApi {"parent":"pithy.mcp.scaffold","name":"Scaffold","stability":"experimental","signature":"interface Scaffold { files: ScaffoldFile[] }"} */
/** Files for the caller to write; nothing is written here. */
export interface Scaffold {
  files: ScaffoldFile[];
}

/** @codexApi {"parent":"pithy.mcp.scaffold","name":"ComponentKind","stability":"experimental","signature":"type ComponentKind = 'atom' | 'molecule' | 'organism' | 'section'"} */
/** The PIDL level of a scaffolded component. */
export type ComponentKind = 'atom' | 'molecule' | 'organism' | 'section';

// What the router scanner reads: static, (group), [param] and [...rest].
const SEGMENT =
  /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|\([a-z0-9]+(?:-[a-z0-9]+)*\)|\[(?:\.\.\.)?[A-Za-z_][A-Za-z0-9_]*\])$/;

const pascal = (s: string) =>
  s
    .replace(/[[\]().]/g, ' ')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join('');

const kebab = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();

const words = (name: string) => kebab(name).replace(/-/g, ' ');

const sentence = (name: string) => {
  const w = words(name);
  return w[0].toUpperCase() + w.slice(1);
};

const RETURN_TYPE =
  '{ el: HTMLElement | DocumentFragment; destroy: () => void }';

/**
 * Files for one route under `src/routes`: `page.ts`, plus `loader.ts` and
 * `layout.ts` on request. Route files never take a `+` prefix and are never
 * `.pithy`. Pages compose `@pithyjs/ui-kit` primitives.
 *
 * @param path - The route directory, such as `/blog/[slug]` or `(mkt)/about`.
 * @param options - `loader` adds a typed loader the page reads; `layout` adds a layout with the router outlet.
 * @returns The files to create.
 * @throws When a segment is not one the router scanner reads.
 */
/** @codexApi {"parent":"pithy.mcp.scaffold","name":"scaffoldRoute","stability":"experimental","signature":"(path: string, options?: { loader?: boolean; layout?: boolean }) => Scaffold"} */
export function scaffoldRoute(
  path: string,
  options: { loader?: boolean; layout?: boolean } = {}
): Scaffold {
  const trimmed = path.trim().replace(/^\/+|\/+$/g, '');
  const segments = trimmed === '' ? [] : trimmed.split('/');
  for (const s of segments) {
    if (!SEGMENT.test(s)) {
      throw new Error(
        `Route segment "${s}" is not one the router reads: use lowercase kebab-case, (group), [param] or [...rest].`
      );
    }
  }
  // The matcher stops at a catch-all, so a later segment would never be matched.
  const urlSegments = segments.filter(s => !s.startsWith('('));
  const rest = urlSegments.findIndex(s => s.startsWith('[...'));
  if (rest >= 0 && rest < urlSegments.length - 1) {
    throw new Error(
      `The catch-all "${urlSegments[rest]}" must be the last URL segment; the router matches everything after it.`
    );
  }
  const params = urlSegments
    .filter(s => s.startsWith('['))
    .map(s => s.replace(/^\[(?:\.\.\.)?|\]$/g, ''));
  const twice = params.find((p, i) => params.indexOf(p) !== i);
  if (twice) {
    throw new Error(
      `The param "${twice}" is used twice; the second would overwrite the first in params.`
    );
  }
  const dir = ['src/routes', ...segments].join('/');
  // `[_]` has no letters, so it falls back to `Param` rather than `Home`.
  const named = urlSegments
    .map(s => pascal(s) || (s.startsWith('[') ? 'Param' : ''))
    .join('');
  const title = named ? sentence(named) : 'Home';
  // An identifier cannot start with a digit: `/404` → `Route404Page`.
  const base = !named ? 'Home' : /^\d/.test(named) ? `Route${named}` : named;
  const url = `/${urlSegments.join('/')}`;
  const dataType = `${base}Data`;
  const files: ScaffoldFile[] = [];

  const page = options.loader
    ? `import { html } from '@pithyjs/core';
import { getGlobalRouter } from '@pithyjs/router';
import { Heading, Text } from '@pithyjs/ui-kit';
import type { ${dataType} } from './loader';

/** The \`${url}\` route. */
export default function ${base}Page(): ${RETURN_TYPE} {
  const state = getGlobalRouter()?.loaderData();
  const message = (): string =>
    (state?.()?.data as ${dataType} | undefined)?.message ?? '';

  return html\`
    <Heading level="1" text="'${title}'" />
    <Text text="message()" />
  \`;
}
`
    : `import { html } from '@pithyjs/core';
import { Heading, Text } from '@pithyjs/ui-kit';

/** The \`${url}\` route. */
export default function ${base}Page(): ${RETURN_TYPE} {
  return html\`
    <Heading level="1" text="'${title}'" />
    <Text text="'${title} content goes here.'" />
  \`;
}
`;
  files.push({ path: `${dir}/page.ts`, contents: page });

  if (options.loader) {
    files.push({
      path: `${dir}/loader.ts`,
      contents: `import type { LoaderFunction } from '@pithyjs/router';

export interface ${dataType} {
  message: string;
}

/**
 * Runs before \`page.ts\` mounts. Return the page's data; pass \`signal\` to
 * \`fetch\` so navigating away aborts the request.
 */
export const loader: LoaderFunction<${dataType}> = async ({ signal }) => {
  signal.throwIfAborted();
  return { message: '${title} loaded.' };
};
`,
    });
  }

  if (options.layout) {
    files.push({
      path: `${dir}/layout.ts`,
      contents: `import { html } from '@pithyjs/core';
import { PageSection } from '@pithyjs/ui-kit';

/** Wraps every route under \`${url}\`; child routes render in the outlet. */
export default function ${base}Layout(): ${RETURN_TYPE} {
  return html\`
    <PageSection as="'main'" contained="true" spacing="'md'">
      <div @routerOutlet></div>
    </PageSection>
  \`;
}
`,
    });
  }
  return { files };
}

/**
 * Names a new component must not take: every PIDL component, and every
 * PascalCase function or const `@pithyjs/ui-kit` exports (`Show`, `For`…).
 *
 * @param k - The knowledge to read.
 * @returns The names, sorted.
 */
/** @codexApi {"parent":"pithy.mcp.scaffold","name":"takenComponentNames","stability":"experimental","signature":"(k: Knowledge) => string[]"} */
export function takenComponentNames(k: Knowledge): string[] {
  const names = new Set(k.components.map(c => c.name));
  for (const a of k.entries.flatMap(e => e.apis)) {
    if (
      a.place?.pkg === '@pithyjs/ui-kit' &&
      (a.kind === 'function' || a.kind === 'const') &&
      /^[A-Z][A-Za-z0-9]*$/.test(a.name)
    )
      names.add(a.name);
  }
  return [...names].sort();
}

/**
 * A component for an app: a `.ts` module that composes `@pithyjs/ui-kit`
 * primitives and returns the `html` handle (`{ el, destroy }`; register
 * cleanup with `onDestroy` before it), a token-only SCSS file with
 * logical properties, and a co-located `.pidl.json` spec.
 *
 * @param name - PascalCase, such as `ProfileCard`.
 * @param kind - The PIDL level; a `section` gets a level-2 heading. Default `molecule`.
 * @returns The files to create, under `src/components/<name>/`.
 * @param existing - Names already taken, such as the ui-kit components.
 * @throws When `name` is not PascalCase, or is in `existing`.
 */
/** @codexApi {"parent":"pithy.mcp.scaffold","name":"scaffoldComponent","stability":"experimental","signature":"(name: string, kind?: ComponentKind, existing?: readonly string[]) => Scaffold"} */
export function scaffoldComponent(
  name: string,
  kind: ComponentKind = 'molecule',
  existing: readonly string[] = []
): Scaffold {
  if (!/^[A-Z][a-z0-9]*(?:[A-Z][a-z0-9]*)*$/.test(name) || name.length > 64) {
    throw new Error(
      `Component name "${name}" must be PascalCase, such as ProfileCard.`
    );
  }
  if (existing.some(e => e.toLowerCase() === name.toLowerCase())) {
    throw new Error(
      `"${name}" is already a @pithyjs/ui-kit export; import it, or pick another name.`
    );
  }
  const cls = kebab(name);
  const label = sentence(name);
  const dir = `src/components/${name}`;
  const isSection = kind === 'section';
  const root = isSection ? 'section' : 'div';
  const title = isSection
    ? '<Heading level="2" text="title" />'
    : `<Text as="'strong'" weight="'semibold'" text="title" />`;

  const ts = `import { html } from '@pithyjs/core';
import { ${isSection ? 'Heading, ' : ''}Text } from '@pithyjs/ui-kit';
import './${cls}.scss';

export interface ${name}Props {
  /** Shown as the ${isSection ? 'section heading' : 'title'}. */
  title?: string;
}

/** ${label}. */
export default function ${name}(props: ${name}Props = {}): ${RETURN_TYPE} {
  const title = props.title ?? '${label}';
  return html\`
    <${root} class="${cls}">
      ${title}
      <Text text="'${label} content goes here.'" />
    </${root}>
  \`;
}
`;

  const scss = `@use "@pithyjs/design-system/a11y/styles/mixins" as a11y;

.${cls} {
  --_${cls}-bg: var(--color-surface);
  --_${cls}-color: var(--color-on-surface);

  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
  padding-block: var(--space-md);
  padding-inline: var(--space-md);
  border: var(--border-width-thin) var(--border-style-solid) var(--color-border);
  border-radius: var(--radius-md);
  background: var(--_${cls}-bg);
  color: var(--_${cls}-color);

  @include a11y.forced-colors {
    border-color: CanvasText;
  }
}
`;

  const pidl = {
    kind: 'component',
    id: `ui.${cls}`,
    name,
    displayName: label,
    version: '0.1.0',
    level: kind,
    domain: isSection ? 'sections' : 'content',
    icon: 'square',
    bidi: true,
    description: `${label}.`,
    props: [
      {
        name: 'title',
        label: 'Title',
        type: 'string',
        default: label,
        description: `Shown as the ${isSection ? 'section heading' : 'title'}.`,
      },
    ],
    tokens: {
      bg: '--color-surface',
      text: '--color-on-surface',
      border: '--color-border',
      radius: '--radius-md',
    },
    spacing: {
      internal: '--space-md',
      'title-to-content': '--space-sm (close friends)',
    },
    constraints: [
      'Design tokens only; no raw colors or sizes.',
      'Logical properties only.',
    ],
    a11y: isSection
      ? ['Renders a <section> whose heading is a level-2 Heading.']
      : ['The title is text, not a heading, so the page outline is unchanged.'],
    ai: {
      synonyms: [words(name)],
      avoid: [],
      patterns: [`<${name} title="'${label}'" />`],
    },
    examples: [
      {
        id: 'basic',
        title: `Basic ${words(name)}`,
        pithy: `<${name} title="'${label}'" />`,
        assertions: [`shows "${label}"`, 'no violations in axe-core'],
      },
    ],
  };

  return {
    files: [
      { path: `${dir}/${name}.ts`, contents: ts },
      { path: `${dir}/${cls}.scss`, contents: scss },
      {
        path: `${dir}/${cls}.pidl.json`,
        contents: `${JSON.stringify(pidl, null, 2)}\n`,
      },
    ],
  };
}
