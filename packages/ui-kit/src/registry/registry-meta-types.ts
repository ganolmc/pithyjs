/** @codex { "id": "pithy.ui-kit.registry-meta-types", "title": "Public PIDL Metadata Types", "category": "types" } */

// Public PIDL metadata shape: shared by scripts/sync-registry.ts and the generated registry-meta.ts.

import type { ComponentLevel } from './levels';
import type { ComponentDomain } from './categories';

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PROP_TABS","stability":"stable","signature":"readonly PropTab[]"} */
export const PROP_TABS = ['content', 'layout', 'effects', 'settings'] as const;

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PropTab","stability":"stable","signature":"type PropTab = (typeof PROP_TABS)[number]"} */
export type PropTab = (typeof PROP_TABS)[number];

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlPropType","stability":"stable","signature":"type PublicPidlPropType = \"string\" | \"enum\" | \"number\" | \"boolean\" | \"array\" | \"object\" | \"icon\" | \"image\" | \"token-color\" | \"token-space\" | \"token-font\""} */
export type PublicPidlPropType =
  | 'string'
  | 'enum'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'icon'
  | 'image'
  | 'token-color'
  | 'token-space'
  | 'token-font';

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicValueKind","stability":"stable","signature":"type PublicValueKind = \"string\" | \"number\" | \"boolean\" | \"array\" | \"object\""} */
export type PublicValueKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object';

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlItemField","stability":"stable","signature":"interface PublicPidlItemField { type: PublicPidlPropType; required?: boolean; enum?: readonly (string | number)[]; itemSchema?: Record<string, PublicPidlItemField> }"} */
export interface PublicPidlItemField {
  type: PublicPidlPropType;
  required?: boolean;
  enum?: readonly (string | number)[];
  itemSchema?: Record<string, PublicPidlItemField>;
}

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlPropKind","stability":"stable","signature":"type PublicPidlPropKind = \"alt-text\""} */
export type PublicPidlPropKind = 'alt-text';

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicVisibleWhen","stability":"stable","signature":"type PublicVisibleWhen = { prop: string; equals: string | number | boolean } | { prop: string; in: readonly (string | number | boolean)[] }"} */
export type PublicVisibleWhen =
  | { prop: string; equals: string | number | boolean }
  | { prop: string; in: readonly (string | number | boolean)[] };

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlProp","stability":"stable","signature":"interface PublicPidlProp { name: string; label?: string; tab: PropTab; required?: boolean; type?: PublicPidlPropType; enum?: readonly (string | number)[]; default?: string | number | boolean | readonly unknown[] | Record<string, unknown>; placeholder?: string | number | readonly unknown[] | Record<string, unknown>; multiline?: boolean; reactive?: boolean; kind?: PublicPidlPropKind; itemSchema?: Record<string, PublicPidlItemField>; visibleWhen?: PublicVisibleWhen; valueKinds?: readonly PublicValueKind[] }"} */
export interface PublicPidlProp {
  name: string;
  label?: string;
  tab: PropTab;
  required?: boolean;
  type?: PublicPidlPropType;
  enum?: readonly (string | number)[];
  /**
   * The prop's documented default, from the PIDL spec.
   * Unlike `placeholder`, a falsy default is meaningful: `false` and `""` are
   * kept; only `undefined`, `null` and non-finite numbers are dropped.
   */
  default?:
    | string
    | number
    | boolean
    | readonly unknown[]
    | Record<string, unknown>;
  placeholder?: string | number | readonly unknown[] | Record<string, unknown>;
  multiline?: boolean;
  /** Editor binds this prop as an accessor (live-patch on edit) — only set when the component accepts `() => value`. */
  reactive?: boolean;
  /** Semantic role tag — e.g. "alt-text" lets the mutation executor route content.setImage's alt to the right prop. */
  kind?: PublicPidlPropKind;
  itemSchema?: Record<string, PublicPidlItemField>;
  visibleWhen?: PublicVisibleWhen;
  /** Value kinds the component accepts, when wider than `type` (which only picks the editor widget). Validators check these instead of `type`. */
  valueKinds?: readonly PublicValueKind[];
}

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"MEDIA_FITS","stability":"stable","signature":"readonly MediaFit[]"} */
export const MEDIA_FITS = ['fill', 'fit', 'logo', 'avatar'] as const;

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"MediaFit","stability":"stable","signature":"type MediaFit = (typeof MEDIA_FITS)[number]"} */
export type MediaFit = (typeof MEDIA_FITS)[number];

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlSlot","stability":"stable","signature":"interface PublicPidlSlot { name: string; displayName?: string; accepts?: readonly string[]; required?: boolean; max?: number; media?: MediaFit }"} */
export interface PublicPidlSlot {
  name: string;
  displayName?: string;
  accepts?: readonly string[];
  required?: boolean;
  max?: number;
  media?: MediaFit;
}

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlMeta","stability":"stable","signature":"interface PublicPidlMeta { id: string; name: string; displayName?: string; level: ComponentLevel; domain: ComponentDomain; icon?: string; props: readonly PublicPidlProp[]; slots: readonly PublicPidlSlot[]; studioReady?: boolean }"} */
export interface PublicPidlMeta {
  id: string;
  name: string;
  displayName?: string;
  level: ComponentLevel;
  domain: ComponentDomain;
  /**
   * Glyph standing for this component in a catalog, palette or picker.
   *
   * Resolves once the catalog is registered in the current realm — either
   * `import '@pithyjs/ui-kit/icons/catalog'` for the side effect, or a call to
   * `registerCatalogIcons()`. A NAMED import left unused is elided and the
   * glyph falls back to a placeholder. The same applies to the icon names
   * inside `REGISTRY_DOCS` examples (`ui.tile`, `ui.action-tile`). Optional,
   * so a consumer still needs a fallback.
   */
  icon?: string;
  props: readonly PublicPidlProp[];
  slots: readonly PublicPidlSlot[];
  /** Absent or `true` means the component renders usable content on a bare studio drop. `false` hides it from the palette's "Essentials" tab (still reachable under "All"). */
  studioReady?: boolean;
}

// Docs projection: a separate module (`@pithyjs/ui-kit/registry/docs`); see sync-registry.ts.

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlExample","stability":"experimental","signature":"type PublicPidlExample = { id: string; title: string; assertions?: readonly string[] } & ({ pithy: string; code?: never } | { code: string; pithy?: never })"} */
export type PublicPidlExample = {
  id: string;
  title: string;
  /** Prose, and NOT executed by any gate — documentation, not a passing assertion. */
  assertions?: readonly string[];
} & ({ pithy: string; code?: never } | { code: string; pithy?: never });

/** @codexApi {"parent":"pithy.ui-kit.registry-meta-types","name":"PublicPidlDocs","stability":"experimental","signature":"interface PublicPidlDocs { id: string; description: string; a11y: readonly string[]; examples: readonly PublicPidlExample[] }"} */
export interface PublicPidlDocs {
  id: string;
  description: string;
  /**
   * Accessibility notes. Specs author a flat array or a nested object; the
   * generator flattens the latter with dotted key prefixes.
   */
  a11y: readonly string[];
  examples: readonly PublicPidlExample[];
}
