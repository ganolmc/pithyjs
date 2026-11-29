/** @codex { "id": "pithy.ui-kit.registry", "title": "Component Registry", "category": "feature" } */

/**
 * Component registry for the site builder.
 * Provides lookup by id, level, and domain for all registered UI Kit components.
 *
 * Metadata (PIDL) is loaded eagerly — component code is lazy-loaded on demand
 * via dynamic import so browsing/filtering never pulls in component bundles.
 */

import { type ComponentLevel, COMPONENT_LEVELS } from './levels';
import { type ComponentDomain, COMPONENT_DOMAINS } from './categories';
import type { PublicPidlMeta } from './registry-meta';

export { COMPONENT_LEVELS, type ComponentLevel } from './levels';
export { COMPONENT_DOMAINS, type ComponentDomain } from './categories';
export type {
  PublicPidlMeta,
  PublicPidlProp,
  PublicPidlPropType,
  PublicPidlPropKind,
  PublicValueKind,
  PublicPidlItemField,
  PublicPidlSlot,
  PublicVisibleWhen,
  PropTab,
} from './registry-meta';
export { REGISTRY_META, PROP_TABS } from './registry-meta';
// The docs projection itself lives behind `@pithyjs/ui-kit/registry/docs` so a
// consumer that only lists components never bundles 165 kB of prose. Its types
// are free, and a caller needs them to annotate what it lazily imports.
export type { PublicPidlDocs, PublicPidlExample } from './registry-meta-types';
export { clonePlaceholder } from './placeholder';

/** Valid level values as a Set for O(1) validation. */
export const VALID_LEVELS: ReadonlySet<string> = new Set(COMPONENT_LEVELS);
/** Valid domain values as a Set for O(1) validation. */
export const VALID_DOMAINS: ReadonlySet<string> = new Set(COMPONENT_DOMAINS);

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"ComponentHandle","stability":"stable","signature":"interface ComponentHandle { el: HTMLElement | DocumentFragment; destroy: () => void }"} */
export interface ComponentHandle {
  el: HTMLElement | DocumentFragment;
  destroy: () => void;
}

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"ComponentFactory","stability":"stable","signature":"type ComponentFactory = (props?: Record<string, unknown>) => ComponentHandle"} */
export type ComponentFactory = (
  props?: Record<string, unknown>
) => ComponentHandle;

/** Metadata entry for a registered component. */
/** @codexApi {"parent":"pithy.ui-kit.registry","name":"ComponentMeta","stability":"stable","signature":"interface ComponentMeta"} */
export interface ComponentMeta {
  /** Canonical PIDL id (e.g. "ui.button"). */
  id: string;
  /** Export / display name (e.g. "Button"). */
  name: string;
  /** Atomic design level. */
  level: ComponentLevel;
  /** Functional domain category. */
  domain: ComponentDomain;
  /** Public PIDL metadata (id, name, level, domain, props). */
  pidl: PublicPidlMeta;
  /** Lazy loader — returns the module containing the component factory. */
  load: () => Promise<Record<string, unknown>>;
}

// ---------------------------------------------------------------------------
// Registry store
// ---------------------------------------------------------------------------

/**
 * Module-level singleton — safe for browser but shared across SSR requests
 * in Node.js. Call `clearRegistry()` between SSR requests if isolation is
 * required.
 */
const registry = new Map<string, ComponentMeta>();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"registerComponent","stability":"stable","signature":"(meta: ComponentMeta) => void"} */
export function registerComponent(meta: ComponentMeta): void {
  if (import.meta.env?.DEV) {
    if (!VALID_LEVELS.has(meta.level)) {
      console.warn(
        `[ui-kit/registry] Component "${meta.id}" has invalid level "${meta.level}".`
      );
    }
    if (!VALID_DOMAINS.has(meta.domain)) {
      console.warn(
        `[ui-kit/registry] Component "${meta.id}" has invalid domain "${meta.domain}".`
      );
    }
    if (registry.has(meta.id)) {
      console.warn(
        `[ui-kit/registry] Component "${meta.id}" is already registered — overwriting.`
      );
    }
  }
  registry.set(meta.id, meta);
}

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"getComponent","stability":"stable","signature":"(id: string) => ComponentMeta | undefined"} */
export function getComponent(id: string): ComponentMeta | undefined {
  return registry.get(id);
}

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"getComponentsByLevel","stability":"stable","signature":"(level: ComponentLevel) => ComponentMeta[]"} */
export function getComponentsByLevel(level: ComponentLevel): ComponentMeta[] {
  const results: ComponentMeta[] = [];
  for (const meta of registry.values()) {
    if (meta.level === level) results.push(meta);
  }
  return results;
}

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"getComponentsByDomain","stability":"stable","signature":"(domain: ComponentDomain) => ComponentMeta[]"} */
export function getComponentsByDomain(
  domain: ComponentDomain
): ComponentMeta[] {
  const results: ComponentMeta[] = [];
  for (const meta of registry.values()) {
    if (meta.domain === domain) results.push(meta);
  }
  return results;
}

/** @codexApi {"parent":"pithy.ui-kit.registry","name":"getAllComponents","stability":"stable","signature":"() => ComponentMeta[]"} */
export function getAllComponents(): ComponentMeta[] {
  return [...registry.values()];
}

/**
 * Clear the registry. Useful for testing and SSR isolation between requests.
 *
 * @codexApi {"parent":"pithy.ui-kit.registry","name":"clearRegistry","stability":"stable","signature":"() => void"}
 */
export function clearRegistry(): void {
  registry.clear();
}
