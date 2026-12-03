/** @codex { "id": "pithy.ui-kit.pidl-extract", "title": "PIDL Public Extraction", "category": "feature", "risk": "high" } */

// The checks the registry applies to a PIDL spec. sync-registry and the MCP
// server's validate_pidl both run these, so they cannot disagree.

import { clonePlaceholder } from './placeholder';
import { COMPONENT_LEVELS, type ComponentLevel } from './levels';
import { COMPONENT_DOMAINS, type ComponentDomain } from './categories';
import {
  PROP_TABS,
  MEDIA_FITS,
  type PropTab,
  type PublicPidlPropType,
  type PublicPidlPropKind,
  type PublicValueKind,
  type PublicVisibleWhen,
  type PublicPidlItemField,
  type PublicPidlProp,
  type PublicPidlSlot,
  type PublicPidlMeta,
  type PublicPidlDocs,
  type PublicPidlExample,
} from './registry-meta-types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

const PROP_TYPES = new Set<PublicPidlPropType>([
  'string',
  'enum',
  'number',
  'boolean',
  'array',
  'object',
  'icon',
  'image',
  'token-color',
  'token-space',
  'token-font',
]);
const TABS = new Set<PropTab>(PROP_TABS);
const LEVELS = new Set<ComponentLevel>(COMPONENT_LEVELS);
const DOMAINS = new Set<ComponentDomain>(COMPONENT_DOMAINS);

// Semantic prop tags surfaced into the public registry. Used by the
// mutation executor and other consumers to locate props by role rather
// than by hardcoded name. Keep this list narrow — every entry is a public
// API the executor depends on.
const PROP_KINDS = new Set<PublicPidlPropKind>(['alt-text']);

const VALUE_KINDS = new Set<PublicValueKind>([
  'string',
  'number',
  'boolean',
  'array',
  'object',
]);

// The kinds the editor widget for each type writes. A `valueKinds` list must
// contain them, or a value saved from the properties panel would fail the
// validator that reads `valueKinds`.
const EDITOR_WRITES: Record<PublicPidlPropType, readonly PublicValueKind[]> = {
  string: ['string'],
  enum: [],
  number: ['number'],
  boolean: ['boolean'],
  array: ['array'],
  object: ['object'],
  icon: ['string'],
  image: ['string'],
  'token-color': ['string'],
  'token-space': ['string'],
  'token-font': ['string'],
};

function extractValueKinds(
  raw: unknown,
  type: PublicPidlPropType | undefined,
  file: string,
  propName: string
): PublicValueKind[] | undefined {
  if (raw === undefined) return undefined;
  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    !raw.every(k => typeof k === 'string' && isMember(VALUE_KINDS, k))
  ) {
    throw new Error(
      `PIDL ${file}: prop "${propName}" valueKinds must be a non-empty array of ${[...VALUE_KINDS].join(', ')}`
    );
  }
  const kinds = [...new Set(raw as PublicValueKind[])];
  const missing = type
    ? EDITOR_WRITES[type].filter(k => !kinds.includes(k))
    : [];
  if (missing.length > 0) {
    throw new Error(
      `PIDL ${file}: prop "${propName}" valueKinds omits "${missing.join('", "')}", which its "${type}" editor writes`
    );
  }
  return kinds;
}

// Catalog glyph names. Matched here rather than against the built-in registry:
// this script must not import runtime icon state, and an app may legitimately
// supply the glyph from its own sprite. That the name RESOLVES is asserted in
// tests/pidl-icons.test.ts; this only rejects a malformed one.
const ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isMember = <T extends string>(
  allowed: ReadonlySet<T>,
  value: string
): value is T => (allowed as ReadonlySet<string>).has(value);

/**
 * Normalize PIDL's freeform type field (which can be a TS expression like
 * "boolean | Signal<boolean>" or "FeatureItem[]") into the public type enum.
 * Returns undefined for function types — those are filtered out by the
 * Properties Panel anyway.
 */
function normalizeType(raw: string): PublicPidlPropType | undefined {
  // Already normalized
  if (isMember(PROP_TYPES, raw)) return raw;
  // Peel a Signal<…> that wraps a whole member: "Foo[] | Signal<Foo[]>" → "Foo[]"
  const members = unionMembers(raw);
  if (members.length === 1 && members[0] !== raw)
    return normalizeType(members[0]);
  // Function types — drop
  if (raw === 'function') return undefined;
  // "() => Foo" or "(x) => y" — function, drop
  if (/^\s*\(/.test(raw) && raw.includes('=>')) return undefined;
  // Union types — pick the most-specific editor (boolean > number > string),
  // not source order, so PIDL author intent is unambiguous. Split before the
  // "Foo[]" test: "number | number[]" ends in "[]" but is not an array type.
  if (members.length > 1) {
    const parts = new Set(members);
    if ([...parts].every(isArrayMember)) return 'array';
    const hasBareString = parts.has('string');
    const hasStringLiteral = [...parts].some(p => /^['"]/.test(p));
    const hasNumber = parts.has('number');
    const hasBoolean = parts.has('boolean');
    // Only a number edits as union text; any other array union keeps the
    // row editor, as does a mix no one scalar editor writes.
    const hasArray = [...parts].some(isArrayMember);
    if (hasArray && !hasNumber) return 'array';
    if ((hasBareString || hasStringLiteral) && (hasNumber || hasBoolean))
      return hasArray ? 'array' : undefined;
    // `number | boolean | number[]`: union text round-trips all three, but
    // only numeric lists; `number | string[]` keeps the row editor.
    if (hasArray)
      return [...parts].filter(isArrayMember).every(a => a === 'number[]')
        ? 'number'
        : 'array';
    if (hasBoolean) return 'boolean';
    if (hasNumber) return 'number';
    if (hasBareString) return 'string';
    return 'object';
  }
  // "Foo[]" — array
  if (/\[\]\s*$/.test(raw)) return 'array';
  // "Record<...>" — object
  if (/^Record</.test(raw)) return 'object';
  // Single non-primitive type reference (e.g. "ComponentHandle") — treat as object
  return 'object';
}

/**
 * The JSON kinds a union type's members spell, when there are two or more.
 * `type` names one editor widget, so without these the validator rejects every
 * other member (BUG-212: `number | number[]`). Undefined when a member is a
 * named type (`RadiusLevel`), whose kind only an explicit `valueKinds` can say.
 */
function unionValueKinds(raw: string): PublicValueKind[] | undefined {
  const parts = unionMembers(raw);
  if (parts.length < 2) return undefined;
  const kinds = new Set<PublicValueKind>();
  for (const part of parts) {
    // An accessor member, or null/undefined (the validator reads as unset).
    if (isAccessor(part) || part === 'null' || part === 'undefined') continue;
    if (isArrayMember(part)) kinds.add('array');
    else if (part === 'number') kinds.add('number');
    // A lone `true`/`false` falls through to undefined: the boolean kind
    // would let `string | false` accept `true`.
    else if (part === 'boolean') kinds.add('boolean');
    else if (part === 'string' || /^['"]/.test(part)) kinds.add('string');
    else if (/^Record</.test(part)) kinds.add('object');
    else return undefined;
  }
  return kinds.size > 1 ? [...kinds] : undefined;
}

/**
 * A callable: a top-level `=>`, inside any parentheses that wrap the whole
 * member. `<T>() => X` is one; `({ onClick?: () => void })[]` is a row array.
 */
function isAccessor(m: string): boolean {
  const inner = /^\(([\s\S]*)\)$/.exec(m)?.[1];
  if (inner !== undefined && scanType(inner)) return isAccessor(inner.trim());
  return scanType(m)?.arrow === true;
}

// An accessor returning a list (`() => string[]`) is not an array member.
const isArrayMember = (m: string) => /\[\]$/.test(m) && !isAccessor(m);

/**
 * Scan a type at bracket depth 0, skipping quoted text (with `${…}` inside
 * template literals) and the `>` of `=>`. Returns the top-level `|` offsets
 * and whether a top-level `=>` occurs, or undefined if brackets or quotes are
 * unbalanced. That `=>` ends the union: `() => number | string[]` is one
 * callable.
 */
function scanType(
  raw: string
): { pipes: number[]; arrow: boolean } | undefined {
  const pipes: number[] = [];
  let depth = 0;
  let arrow = false;
  // Open quotes, and for each `${` the depth it opened at.
  const stack: (string | number)[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    const top = stack[stack.length - 1];
    if (typeof top === 'string') {
      if (c === '\\') i++;
      else if (c === top) stack.pop();
      else if (top === '`' && c === '$' && raw[i + 1] === '{') {
        stack.push(depth);
        i++;
      }
    } else if (c === '}' && top === depth) stack.pop();
    else if (c === '"' || c === "'" || c === '`') stack.push(c);
    else if ('<([{'.includes(c)) depth++;
    else if (c === '>' && raw[i - 1] === '=') {
      if (depth === 0 && stack.length === 0) arrow = true;
    } else if ('>)]}'.includes(c)) {
      if (--depth < 0) return undefined;
    } else if (c === '|' && depth === 0 && stack.length === 0 && !arrow)
      pipes.push(i);
  }
  return depth === 0 && stack.length === 0 ? { pipes, arrow } : undefined;
}

const topLevelPipes = (raw: string) => scanType(raw)?.pipes;

/** Split a type on its top-level `|` only: `Record<string, 'a' | 'b'>` is one member. */
function splitUnion(raw: string): string[] {
  const pipes = topLevelPipes(raw) ?? [];
  const bounds = [-1, ...pipes, raw.length];
  return bounds.slice(1).map((end, i) => raw.slice(bounds[i] + 1, end).trim());
}

/**
 * Union members, with a `Signal<T>` that wraps a whole member replaced by
 * T's members. A Signal inside a member stays: `Signal<string | number>[]`
 * is one array member.
 */
function unionMembers(raw: string): string[] {
  return splitUnion(raw).flatMap(m => {
    // Peel only when the final `>` closes this Signal: in
    // `Signal<number> & Record<string, string[]>` it closes the Record.
    const inner = /^Signal<([\s\S]*)>$/.exec(m)?.[1];
    return inner === undefined || topLevelPipes(inner) === undefined
      ? [m]
      : unionMembers(inner.trim());
  });
}

// Widgets in the order normalizeType prefers them, for a union whose declared
// `valueKinds` exclude the preferred one (`number | number[]` declared array).
const UNION_WIDGETS = [
  'boolean',
  'number',
  'string',
  'array',
  'object',
] as const;

// Only a widget a recognised member spells: `type: 'number'` declared
// `['string']` has no such member, and stays an error.
function widgetWithin(
  raw: string,
  kinds: readonly unknown[]
): PublicPidlPropType | undefined {
  const members = new Set<string>();
  const parts = unionMembers(raw);
  if (parts.length < 2) return undefined;
  for (const part of parts) {
    if (isArrayMember(part)) members.add('array');
    else if (part === 'number' || part === 'boolean') members.add(part);
    else if (part === 'string' || /^['"]/.test(part)) members.add('string');
    else if (/^Record</.test(part)) members.add('object');
  }
  return UNION_WIDGETS.find(w => kinds.includes(w) && members.has(w));
}

/**
 * Clone a PIDL `default` for the public registry.
 *
 * Deliberately NOT `clonePlaceholder`: that helper treats falsy as absent
 * (`""`, `[]`, `{}` → undefined, and booleans → undefined entirely), which is
 * right for a placeholder and wrong for a default. `default: false` and
 * `default: ""` are real, documented behaviour. Only genuinely absent values
 * — `undefined`, `null`, non-finite numbers — are dropped.
 */
function cloneDefault(value: unknown): unknown | undefined {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) return structuredClone(value);
  if (typeof value === 'object' && value !== null)
    return structuredClone(value);
  return undefined;
}

/** @codexApi {"parent":"pithy.ui-kit.pidl-extract","name":"extractVisibleWhen","stability":"stable","signature":"(raw: unknown, file: string, propName: string) => PublicVisibleWhen"} */
export function extractVisibleWhen(
  raw: unknown,
  file: string,
  propName: string
): PublicVisibleWhen {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(
      `PIDL ${file}: prop "${propName}" editor.visibleWhen must be an object`
    );
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.prop !== 'string' || obj.prop.length === 0) {
    throw new Error(
      `PIDL ${file}: prop "${propName}" editor.visibleWhen.prop must be a non-empty string`
    );
  }
  const isLiteral = (v: unknown): v is string | number | boolean =>
    typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
  if ('equals' in obj) {
    if (!isLiteral(obj.equals)) {
      throw new Error(
        `PIDL ${file}: prop "${propName}" editor.visibleWhen.equals must be string|number|boolean`
      );
    }
    return { prop: obj.prop, equals: obj.equals };
  }
  if ('in' in obj) {
    if (
      !Array.isArray(obj.in) ||
      obj.in.length === 0 ||
      !obj.in.every(isLiteral)
    ) {
      throw new Error(
        `PIDL ${file}: prop "${propName}" editor.visibleWhen.in must be a non-empty array of string|number|boolean`
      );
    }
    return {
      prop: obj.prop,
      in: obj.in as readonly (string | number | boolean)[],
    };
  }
  throw new Error(
    `PIDL ${file}: prop "${propName}" editor.visibleWhen must have "equals" or "in"`
  );
}

function extractItemSchema(
  raw: unknown,
  file: string,
  path: string
): Record<string, PublicPidlItemField> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, PublicPidlItemField> = {};
  for (const [fieldName, fieldDef] of Object.entries(
    raw as Record<string, unknown>
  )) {
    if (!fieldDef || typeof fieldDef !== 'object' || Array.isArray(fieldDef))
      continue;
    const def = fieldDef as Record<string, unknown>;
    if (typeof def.type !== 'string') {
      throw new Error(
        `PIDL ${file}: itemSchema field "${path}.${fieldName}" missing string "type"`
      );
    }
    const normalized = normalizeType(def.type);
    if (!normalized) continue;
    const editor = def.editor as { type?: unknown } | undefined;
    let effectiveType = normalized;
    if (editor && typeof editor.type === 'string') {
      if (!isMember(PROP_TYPES, editor.type)) {
        throw new Error(
          `PIDL ${file}: itemSchema field "${path}.${fieldName}" has invalid editor.type "${editor.type}" — allowed: ${[...PROP_TYPES].join(', ')}`
        );
      }
      effectiveType = editor.type;
    }
    const field: PublicPidlItemField = { type: effectiveType };
    if (def.required === true) field.required = true;
    if (Array.isArray(def.enum)) {
      const values: (string | number)[] = def.enum.map(v => {
        if (typeof v === 'string' || typeof v === 'number') return v;
        throw new Error(
          `PIDL ${file}: itemSchema field "${path}.${fieldName}" enum value ${JSON.stringify(v)} must be string or number`
        );
      });
      if (values.length > 0) field.enum = values;
    }
    const nested = extractItemSchema(
      def.itemSchema,
      file,
      `${path}.${fieldName}`
    );
    if (nested) field.itemSchema = nested;
    out[fieldName] = field;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

// Same rule as api-proxy's `extractPidlSlots`, so a bad name fails this build
// rather than the proxy's cold start.
const SLOT_NAME = /^[a-z][a-z0-9-]*$/;

/** @codexApi {"parent":"pithy.ui-kit.pidl-extract","name":"extractSlots","stability":"stable","signature":"(raw: unknown, file: string) => PublicPidlSlot[]"} */
export function extractSlots(raw: unknown, file: string): PublicPidlSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry, i) => {
    if (typeof entry === 'string') {
      if (!SLOT_NAME.test(entry)) {
        throw new Error(
          `PIDL ${file}: slots[${i}] name must match ${SLOT_NAME}`
        );
      }
      return { name: entry } as PublicPidlSlot;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`PIDL ${file}: slots[${i}] must be a string or object`);
    }
    const obj = entry as Record<string, unknown>;
    if (typeof obj.name !== 'string' || obj.name.length === 0) {
      throw new Error(
        `PIDL ${file}: slots[${i}] missing non-empty string "name"`
      );
    }
    if (!SLOT_NAME.test(obj.name)) {
      throw new Error(`PIDL ${file}: slots[${i}] name must match ${SLOT_NAME}`);
    }
    const slot: PublicPidlSlot = { name: obj.name };
    if (typeof obj.displayName === 'string' && obj.displayName.length > 0) {
      slot.displayName = obj.displayName;
    }
    if (Array.isArray(obj.accepts)) {
      for (const [j, a] of obj.accepts.entries()) {
        if (typeof a !== 'string') {
          throw new Error(
            `PIDL ${file}: slots[${i}].accepts[${j}] must be a string`
          );
        }
      }
      if (obj.accepts.length > 0) slot.accepts = obj.accepts as string[];
    }
    if (obj.required === true) slot.required = true;
    if (typeof obj.max === 'number') {
      if (!Number.isInteger(obj.max) || obj.max < 1) {
        throw new Error(
          `PIDL ${file}: slots[${i}].max must be a positive integer`
        );
      }
      slot.max = obj.max;
    }
    if (obj.media !== undefined) {
      if (!(MEDIA_FITS as readonly string[]).includes(obj.media as string)) {
        throw new Error(
          `PIDL ${file}: slots[${i}].media must be one of ${MEDIA_FITS.join(', ')}`
        );
      }
      slot.media = obj.media as PublicPidlSlot['media'];
    }
    return slot;
  });
}

/** @codexApi {"parent":"pithy.ui-kit.pidl-extract","name":"extractPublic","stability":"stable","signature":"(spec: Record<string, unknown>, file: string) => PublicPidlMeta"} */
export function extractPublic(
  spec: Record<string, unknown>,
  file: string
): PublicPidlMeta {
  for (const required of ['id', 'name', 'level', 'domain'] as const) {
    if (typeof spec[required] !== 'string') {
      throw new Error(
        `PIDL ${file}: missing required string field "${required}"`
      );
    }
  }
  const level = spec.level as string;
  const domain = spec.domain as string;
  if (!isMember(LEVELS, level)) {
    throw new Error(
      `PIDL ${file}: invalid level "${level}" — allowed: ${[...LEVELS].join(', ')}`
    );
  }
  if (!isMember(DOMAINS, domain)) {
    throw new Error(
      `PIDL ${file}: invalid domain "${domain}" — allowed: ${[...DOMAINS].join(', ')}`
    );
  }

  const rawProps = Array.isArray(spec.props)
    ? (spec.props as Record<string, unknown>[])
    : [];
  const props: PublicPidlProp[] = rawProps
    .map((p, i) => {
      if (typeof p.name !== 'string') {
        throw new Error(`PIDL ${file}: prop[${i}] missing string "name"`);
      }
      const out: PublicPidlProp = { name: p.name, tab: 'content' };
      if (typeof p.label === 'string' && p.label.length > 0)
        out.label = p.label;
      const editor = p.editor as
        | {
            tab?: unknown;
            type?: unknown;
            multiline?: unknown;
            visibleWhen?: unknown;
          }
        | undefined;
      if (editor && typeof editor.tab === 'string') {
        if (!isMember(TABS, editor.tab)) {
          throw new Error(
            `PIDL ${file}: prop "${p.name}" has invalid editor.tab "${editor.tab}" — allowed: ${[...TABS].join(', ')}`
          );
        }
        out.tab = editor.tab;
      }
      if (p.required === true) out.required = true;
      if (editor && typeof editor.type === 'string') {
        if (!isMember(PROP_TYPES, editor.type)) {
          throw new Error(
            `PIDL ${file}: prop "${p.name}" has invalid editor.type "${editor.type}" — allowed: ${[...PROP_TYPES].join(', ')}`
          );
        }
        out.type = editor.type;
      } else if (typeof p.type === 'string') {
        let normalized = normalizeType(p.type);
        // Rows with an item schema need the row editor, not union text.
        if (
          p.itemSchema !== undefined &&
          unionMembers(p.type).some(isArrayMember)
        )
          normalized = 'array';
        const declared: unknown = p.valueKinds;
        if (
          Array.isArray(declared) &&
          (!normalized ||
            !EDITOR_WRITES[normalized].every(k => declared.includes(k)))
        )
          normalized = widgetWithin(p.type, declared) ?? normalized;
        if (normalized) out.type = normalized;
      }
      const dflt = cloneDefault(p.default);
      if (dflt !== undefined) {
        // Not type-checked against `out.type` on purpose. That field is a
        // lossy widget hint normalized from a union, so it cannot validate a
        // value: `ui.heading.truncate` is `boolean | number` defaulting to
        // `false` under a "number" editor, `ui.image.rounded` is
        // `boolean | RadiusLevel` defaulting to `"none"` under a "boolean"
        // one, and `ui.grid.columns` is `number | ResponsiveColumns |
        // "auto-fit"` defaulting to `1` under a text editor. Every rule built
        // on `out.type` rejects one of those correct specs.
        //
        // The real failure mode — prose sitting in a value slot — is asserted
        // instead, over the whole spec corpus and against the RAW union type,
        // in tests/pidl-defaults.test.ts.
        out.default = dflt as
          | string
          | number
          | boolean
          | readonly unknown[]
          | Record<string, unknown>;
      }
      if (Array.isArray(p.enum)) {
        const values: (string | number)[] = p.enum.map(v => {
          if (typeof v === 'string' || typeof v === 'number') return v;
          throw new Error(
            `PIDL ${file}: prop "${p.name}" enum value ${JSON.stringify(v)} must be string or number`
          );
        });
        out.enum = values;
      }
      const placeholder = clonePlaceholder(p.placeholder);
      if (placeholder !== undefined) {
        out.placeholder = placeholder as
          | string
          | number
          | readonly unknown[]
          | Record<string, unknown>;
      }
      if (editor && editor.multiline === true) {
        out.multiline = true;
      }
      if (p.reactive === true) out.reactive = true;
      if (typeof p.kind === 'string' && p.kind.length > 0) {
        if (!isMember(PROP_KINDS, p.kind)) {
          throw new Error(
            `PIDL ${file}: prop "${p.name}" has invalid kind "${p.kind}" — allowed: ${[...PROP_KINDS].join(', ')}`
          );
        }
        out.kind = p.kind;
      }
      const itemSchema = extractItemSchema(
        p.itemSchema,
        file,
        `${p.name}.itemSchema`
      );
      if (itemSchema) out.itemSchema = itemSchema;
      if (editor && editor.visibleWhen !== undefined) {
        out.visibleWhen = extractVisibleWhen(editor.visibleWhen, file, p.name);
      }
      // An enum prop declares its kinds: the prompt and validate_pidl read
      // only declared ones, so a derived boolean would split them from Studio.
      let derived =
        out.type !== undefined &&
        typeof p.type === 'string' &&
        !Array.isArray(p.enum)
          ? unionValueKinds(p.type)
          : undefined;
      // An explicit editor.type writes its own kind, member or not.
      if (derived && out.type)
        derived = [...new Set([...derived, ...EDITOR_WRITES[out.type]])];
      const valueKinds = extractValueKinds(
        p.valueKinds === undefined ? derived : p.valueKinds,
        out.type,
        file,
        p.name
      );
      if (valueKinds) out.valueKinds = valueKinds;
      return out;
    })
    .filter(p => p.type !== undefined);

  const propsByName = new Map(props.map(p => [p.name, p]));
  for (const p of props) {
    if (!p.visibleWhen) continue;
    const ref = p.visibleWhen.prop;
    const sibling = propsByName.get(ref);
    if (!sibling) {
      throw new Error(
        `PIDL ${file}: prop "${p.name}" visibleWhen.prop "${ref}" does not match any sibling prop`
      );
    }
    if (sibling.enum) {
      const allowed = new Set<string | number | boolean>(sibling.enum);
      // A boolean kind stays open beside the enum (`ui.image.rounded`).
      if (sibling.valueKinds?.includes('boolean')) allowed.add(true).add(false);
      const values: readonly (string | number | boolean)[] =
        'equals' in p.visibleWhen ? [p.visibleWhen.equals] : p.visibleWhen.in;
      for (const v of values) {
        if (!allowed.has(v)) {
          throw new Error(
            `PIDL ${file}: prop "${p.name}" visibleWhen value ${JSON.stringify(v)} is not in "${ref}" enum [${sibling.enum.map(e => JSON.stringify(e)).join(', ')}]`
          );
        }
      }
    }
  }

  const slots = extractSlots(spec.slots, file);

  const out: PublicPidlMeta = {
    id: spec.id as string,
    name: spec.name as string,
    level,
    domain,
    props,
    slots,
  };
  if (typeof spec.displayName === 'string' && spec.displayName.length > 0) {
    out.displayName = spec.displayName;
  }
  if (spec.icon !== undefined) {
    if (typeof spec.icon !== 'string' || !ICON_NAME.test(spec.icon)) {
      throw new Error(
        `PIDL ${file}: icon ${JSON.stringify(spec.icon)} must be a lowercase-kebab name (e.g. "chevron-down")`
      );
    }
    out.icon = spec.icon;
  }
  // Only the explicit opt-out is surfaced; absent/true keeps the entry minimal
  // and lets consumers treat a missing flag as studio-ready.
  if (spec.studioReady === false) {
    out.studioReady = false;
  }
  return out;
}

/**
 * Flatten a spec's `a11y` into one list of notes.
 *
 * Two authored shapes: a flat array of strings, and an object keyed by
 * concern whose values nest further (`ui.navbar`, `ui.card`,
 * `ui.accordion`). The second is flattened depth-first with the dotted key
 * path prefixed onto each leaf, so the grouping survives as readable text and
 * consumers branch on nothing. A non-string leaf throws rather than being
 * dropped — a third shape should fail here, not silently lose content.
 */
/** @codexApi {"parent":"pithy.ui-kit.pidl-extract","name":"flattenA11y","stability":"stable","signature":"(raw: unknown, file: string) => string[]"} */
export function flattenA11y(raw: unknown, file: string): string[] {
  const out: string[] = [];
  const walk = (node: unknown, path: string): void => {
    if (typeof node === 'string') {
      out.push(path ? `${path}: ${node}` : node);
      return;
    }
    if (Array.isArray(node)) {
      for (const entry of node) walk(entry, path);
      return;
    }
    if (node && typeof node === 'object') {
      for (const [key, value] of Object.entries(node)) {
        walk(value, path ? `${path}.${key}` : key);
      }
      return;
    }
    // `typeof null` is "object", which would name the one shape that is not it.
    throw new Error(
      `PIDL ${file}: a11y${path ? ` at "${path}"` : ''} must be a string, array or object — got ${node === null ? 'null' : typeof node}`
    );
  };
  if (raw === undefined) return out;
  walk(raw, '');
  return out;
}

/**
 * The docs projection the registry writes to `docs.ts`: description, a11y
 * notes and examples, each with exactly one of `pithy` or `code`.
 *
 * @param spec - A parsed PIDL spec.
 * @param file - Named in the error.
 * @returns The docs entry.
 * @throws On the first field the registry cannot publish.
 */
/** @codexApi {"parent":"pithy.ui-kit.pidl-extract","name":"extractDocs","stability":"stable","signature":"(spec: Record<string, unknown>, file: string) => PublicPidlDocs"} */
export function extractDocs(
  spec: Record<string, unknown>,
  file: string
): PublicPidlDocs {
  if (typeof spec.description !== 'string' || spec.description.length === 0) {
    throw new Error(`PIDL ${file}: missing non-empty string "description"`);
  }

  if (spec.examples !== undefined && !Array.isArray(spec.examples)) {
    throw new Error(
      `PIDL ${file}: "examples" must be an array — got ${spec.examples === null ? 'null' : typeof spec.examples}`
    );
  }
  const rawExamples = spec.examples ?? [];
  const examples: PublicPidlExample[] = rawExamples.map((entry, i) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`PIDL ${file}: examples[${i}] must be an object`);
    }
    const obj = entry as Record<string, unknown>;
    for (const required of ['id', 'title'] as const) {
      if (typeof obj[required] !== 'string' || obj[required] === '') {
        throw new Error(
          `PIDL ${file}: examples[${i}] missing non-empty string "${required}"`
        );
      }
    }
    const id = obj.id as string;
    const title = obj.title as string;
    const assertions = Array.isArray(obj.assertions)
      ? obj.assertions.map(a => {
          if (typeof a !== 'string') {
            throw new Error(
              `PIDL ${file}: examples[${i}].assertions must be strings`
            );
          }
          return a;
        })
      : undefined;

    // `pithy` and `code` are alternatives, never both and never neither.
    const hasPithy = typeof obj.pithy === 'string' && obj.pithy !== '';
    const hasCode = typeof obj.code === 'string' && obj.code !== '';
    if (hasPithy === hasCode) {
      throw new Error(
        `PIDL ${file}: examples[${i}] ("${id}") must have exactly one of "pithy" or "code"`
      );
    }
    const base = { id, title, ...(assertions ? { assertions } : {}) };
    return hasPithy
      ? { ...base, pithy: obj.pithy as string }
      : { ...base, code: obj.code as string };
  });

  return {
    id: spec.id as string,
    description: spec.description,
    a11y: flattenA11y(spec.a11y, file),
    examples,
  };
}
