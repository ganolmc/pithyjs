import { afterEach } from 'vitest';
import { html } from '@pithyjs/core';
import {
  __applyBindings,
  __slotDup,
} from '../../../core/src/runtime/applyBindings';
import { htmlTransformPlugin } from '../../../vitePlugins/src/htmlTransform/htmlTransform';
import { componentScopes } from '../../src/compiler';

export type Rendered = { el: Node; destroy: () => void };
export type Scope = Record<string, unknown>;
export type Form = 'tagged' | 'call';
type Scopes = typeof componentScopes;
type TransformPlugin = {
  configResolved: (config: { command: string }) => void;
  transform: (code: string, id: string) => { code: string } | undefined;
};

const SLOT_LIST =
  /if\s*\(import\.meta\.env\.DEV\)\s*f\.__pithySlots\s*=\s*\[[^\]]*\];/g;

/**
 * Renders one template through the runtime compiler (dev) and through the real
 * build transform (AOT), so a test can compare the two.
 */
export function createParity(components: Record<string, unknown>) {
  const names = Object.keys(components);

  function transform(
    template: string,
    scopeNames: string[],
    scopes: Scopes | null = componentScopes,
    form: Form = 'tagged',
    aot = true
  ): string {
    const plugin = htmlTransformPlugin({
      componentScopes: scopes ?? undefined,
      aot,
    }) as unknown as TransformPlugin;
    plugin.configResolved({ command: 'build' });
    const source = [
      `import { html } from '@pithyjs/core';`,
      `import { ${names.join(', ')} } from './components';`,
      `export default function render({ ${scopeNames.join(', ')} }) {`,
      form === 'tagged'
        ? `  return html\`${template}\`;`
        : `  return html(${JSON.stringify(template)}, { ${[...scopeNames, ...names].join(', ')}, __importedIdentifiers: new Set(${JSON.stringify(names)}) });`,
      `}`,
    ].join('\n');
    const out = plugin.transform(source, '/parity/component.ts');
    if (!out) throw new Error('template was not transformed');
    const code = out.code.replace(
      /'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g,
      literal => literal[0] + literal[0]
    );
    if (aot && /\bhtml\s*[`(]/.test(code))
      throw new Error(
        `template was left for the runtime compiler:\n${out.code}`
      );
    return out.code;
  }

  function evaluate(code: string, scope: Scope): Rendered {
    const render = loadModule<(scope: Scope) => Rendered>(code, {
      html,
      __applyBindings,
      __slotDup,
      ...components,
    });
    return render(scope);
  }

  function renderAot(
    template: string,
    scope: Scope,
    scopes: Scopes | null = componentScopes,
    form: Form = 'tagged'
  ): Rendered {
    return evaluate(
      transform(template, Object.keys(scope), scopes, form),
      scope
    );
  }

  /** A build by a plugin that predates `__pithySlots`. */
  function renderAotLegacy(template: string, scope: Scope): Rendered {
    const code = transform(template, Object.keys(scope));
    const legacy = code.replace(SLOT_LIST, '');
    if (legacy === code) throw new Error(`no slot list to strip:\n${code}`);
    return evaluate(legacy, scope);
  }

  /** The same module through the transform with `aot: false` (source maps aside): JIT. */
  function renderDev(
    template: string,
    scope: Scope,
    scopes: Scopes | null = componentScopes,
    form: Form = 'tagged'
  ): Rendered {
    return evaluate(
      transform(template, Object.keys(scope), scopes, form, false),
      scope
    );
  }

  function renderJit(template: string, scope: Scope): Rendered {
    return html(template, {
      ...scope,
      ...components,
      __importedIdentifiers: new Set(names),
    });
  }

  return { transform, renderAot, renderAotLegacy, renderDev, renderJit };
}

/**
 * Runs a transformed module's default-exported function, with its imports
 * replaced by `deps`.
 */
export function loadModule<T>(code: string, deps: Record<string, unknown>): T {
  const body = code
    .replace(/^import\b[\s\S]*?;$/gm, '')
    // A function body cannot read `import.meta`; Vite would inline it.
    .replace(/\bimport\.meta\.env\b/g, '({ DEV: true })')
    .replace(/export default function (\w+)/, 'return function $1');
  // eslint-disable-next-line no-new-func -- runs the transformed module
  return new Function(...Object.keys(deps), body)(...Object.values(deps)) as T;
}

const mounted: Rendered[] = [];

afterEach(() => {
  for (const { el, destroy } of mounted.splice(0)) {
    destroy();
    (el as Element).remove();
  }
});

/** Attaches a render to the document; `afterEach` destroys and removes it. */
export function mount(rendered: Rendered): HTMLElement {
  const host = document.createElement('div');
  host.appendChild(rendered.el);
  document.body.appendChild(host);
  mounted.push({ el: host, destroy: rendered.destroy });
  return host;
}

/** Destroys and removes a `mount()`ed render now, instead of in `afterEach`. */
export function unmount(host: HTMLElement): void {
  const index = mounted.findIndex(entry => entry.el === host);
  if (index < 0) return;
  const [{ destroy }] = mounted.splice(index, 1);
  destroy();
  host.remove();
}

export const texts = (host: Element, selector: string): string[] =>
  Array.from(host.querySelectorAll(selector)).map(node =>
    (node.textContent ?? '').trim()
  );

/**
 * The DOM a user can observe, minus what legitimately differs by path: scope
 * ids derived from different inputs, pid counters, comment anchors, and the
 * marker attributes only the runtime binder writes.
 */
export function normalize(host: Element, keepScopes?: RegExp): string {
  return host.innerHTML
    .replace(/ data-scope-([\w-]+)=""/g, (attr, id: string) =>
      keepScopes?.test(id) ? attr : ''
    )
    .replace(/ data-pid="[^"]*"/g, '')
    .replace(
      / data-(?:on-[\w.-]+|loop-generated|bind|defer|load|when)="[^"]*"/g,
      ''
    )
    .replace(/<!--[\s\S]*?-->/g, '');
}
