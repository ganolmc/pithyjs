/**
 * Every PIDL `icon` must resolve to real markup.
 *
 * A typo in a spec's `icon` is otherwise invisible: `<Icon>` falls back to a
 * dashed-circle placeholder, so a catalog or palette renders something and
 * nothing fails. `resolveIconSvg(...).missing` is the only signal that
 * distinguishes the two — `hasBuiltinIcon` cannot, because it never sees the
 * sprite or the placeholder.
 */

import { describe, it, expect, afterEach } from 'vitest';
import {
  getBuiltinIconNames,
  resetBuiltinIcons,
  BUILTIN_ICONS,
} from '../src/icons';
// Not exported from icons/index.ts; tests/builtin-icons.test.ts deep-imports it
// the same way.
import { resolveIconSvg } from '../src/atoms/content/icon/resolveIconSvg';
import { registerCatalogIcons, CATALOG_ICONS } from '../src/icons/catalog';

interface RawField {
  type?: string;
  editor?: { type?: string };
}
interface RawProp {
  name: string;
  type?: string;
  editor?: { type?: string };
  itemSchema?: Record<string, RawField>;
}
interface RawSpec {
  id?: string;
  name?: string;
  icon?: string;
  props?: RawProp[];
  examples?: { id: string; pithy?: string }[];
}

// `import.meta.glob` resolves relative to THIS FILE — see the note in
// pidl-defaults.test.ts for why a cwd-relative path is wrong here.
const modules = import.meta.glob('../../pidl-catalog/specs/**/*.pidl.json', {
  eager: true,
}) as Record<string, { default: RawSpec }>;

const specs: RawSpec[] = Object.values(modules).map(m => m.default);

/**
 * Which props name an icon, read from PIDL's own `type: "icon"` rather than a
 * hand-kept list: `Icon.name`, `Button.iconStart` / `iconEnd`,
 * `Badge.iconStart`, `Callout.icon`, `AlertDialog.icon`.
 *
 * Reading it from the specs is what makes the scan decidable. A list of
 * attribute names cannot work — `name` is the icon on `<Icon>` and the HTML
 * form-field name on `<Radio>` and `<CheckboxGroup>`, and a version keyed on
 * the attribute name alone reported 19 false positives (`name="'plan'"`,
 * `name="'toppings'"`). It also keeps itself current: declare a new
 * icon-typed prop and its examples are scanned.
 */
const isIcon = (decl: RawField) =>
  decl.type === 'icon' || decl.editor?.type === 'icon';

const ICON_PROPS_BY_TAG = new Map<string, Set<string>>();

/**
 * Icon names also sit inside an ARRAY prop's items —
 * `contacts="[{icon:'mail', …}]"`. Five props declare an icon-typed
 * `itemSchema` field (`ContactSection.contacts`, and `items` on `Tabs`,
 * `IconGroup`, `CommandPalette` and `FeaturesSection`), and a typo in one of
 * those renders the placeholder with nothing red.
 *
 * Tag → prop → the field names inside it that name an icon.
 */
const ICON_ITEM_FIELDS_BY_TAG = new Map<string, Map<string, Set<string>>>();

for (const spec of specs) {
  if (!spec.name) continue;
  const names = (spec.props ?? []).filter(isIcon).map(prop => prop.name);
  if (names.length > 0) ICON_PROPS_BY_TAG.set(spec.name, new Set(names));

  const arrays = new Map<string, Set<string>>();
  for (const prop of spec.props ?? []) {
    const fields = Object.entries(prop.itemSchema ?? {})
      .filter(([, decl]) => decl && isIcon(decl))
      .map(([field]) => field);
    if (fields.length > 0) arrays.set(prop.name, new Set(fields));
  }
  if (arrays.size > 0) ICON_ITEM_FIELDS_BY_TAG.set(spec.name, arrays);
}

const TAGS = /<([A-Z][A-Za-z0-9]*)((?:"[^"]*"|'[^']*'|[^>])*?)\/?>/g;

/**
 * BOTH attribute quote styles. HTML allows either and the compiler reads
 * either, so a single-quoted attribute was an invisible corner.
 */
const ATTRS = /([A-Za-z_$][\w$-]*)\s*=\s*("[^"]*"|'[^']*')/g;

/**
 * Any string literal in the value. The attribute's own delimiter cannot appear
 * inside it, so reading both styles is unambiguous.
 */
const STRING_LITERAL = /'([^']+)'|"([^"]+)"/g;

/**
 * A literal that is an operand of a comparison, or a `case` label, is a value
 * being TESTED rather than one the expression produces.
 *
 * The one place this scan reads the shape of an expression rather than its
 * text, and a heuristic: a comparison form not listed here yields a literal
 * that is no icon name and FAILS the gate. That is the safe direction — a loud
 * false positive on a valid snippet, never a missed icon.
 */
const COMPARED = /(?:===?|!==?|\bcase)\s*$/;

/**
 * Every icon name one template asks for, in source order.
 *
 * EXPORTED as the single extractor so the control below exercises this
 * function rather than a copy of it: a local re-implementation went green with
 * the real literal pattern broken, which is the one regression the control
 * exists to catch.
 */
export function iconNamesIn(template: string): string[] {
  const names: string[] = [];

  /** The literals the expression could evaluate TO. */
  const produced = (value: string, pattern: RegExp): string[] => {
    const out: string[] = [];
    for (const lit of value.matchAll(pattern)) {
      const literal = lit[1] ?? lit[2];
      if (literal === undefined) continue;
      if (COMPARED.test(value.slice(0, lit.index))) continue;
      out.push(literal);
    }
    return out;
  };

  for (const tag of template.matchAll(TAGS)) {
    const iconProps = ICON_PROPS_BY_TAG.get(tag[1]);
    const itemFields = ICON_ITEM_FIELDS_BY_TAG.get(tag[1]);
    if (!iconProps && !itemFields) continue;
    for (const attr of (tag[2] ?? '').matchAll(ATTRS)) {
      const name = attr[1];
      const value = attr[2].slice(1, -1);
      if (iconProps?.has(name)) {
        // Every literal in the value, not just a bare `name="'check'"`: an
        // expression names icons too, and `name="() => … ? 'sun' : 'moon'"`
        // shipped two that nothing resolved.
        names.push(...produced(value, STRING_LITERAL));
        continue;
      }
      for (const field of itemFields?.get(name) ?? []) {
        // The key's own quotes are optional: `{"icon":"x"}` is as valid an
        // expression as `{icon:'x'}`, and only the second was being read.
        names.push(
          ...produced(
            value,
            new RegExp(`\\b${field}["']?\\s*:\\s*(?:'([^']+)'|"([^"]+)")`, 'g')
          )
        );
      }
    }
  }
  return names;
}

/**
 * They fail the way a spec's own `icon` does: REGISTRY_DOCS ships the snippet,
 * a catalog renders it, and a name nothing resolves paints a dashed circle
 * with nothing red.
 */
const EXAMPLE_ICONS = specs.flatMap(spec =>
  (spec.examples ?? []).flatMap(example =>
    iconNamesIn(example.pithy ?? '').map(name => ({
      where: `${spec.id}/${example.id}`,
      name,
    }))
  )
);

afterEach(() => {
  // One test resets the registry; restore the catalog for the rest.
  resetBuiltinIcons();
  registerCatalogIcons();
});

describe('PIDL catalog icons', () => {
  it('reads the spec corpus and the catalog', () => {
    // Guard: an empty corpus would pass everything below.
    expect(specs.length).toBeGreaterThan(40);
    expect(Object.keys(CATALOG_ICONS).length).toBeGreaterThan(10);
    expect(specs.every(s => typeof s.id === 'string')).toBe(true);
  });

  it('every spec declares an icon', () => {
    const missing = specs
      .filter(s => typeof s.icon !== 'string' || s.icon.length === 0)
      .map(s => s.id);
    expect(missing, 'specs with no `icon` field').toEqual([]);
  });

  it('every declared icon resolves to real markup', () => {
    const unresolved = specs
      .filter(s => resolveIconSvg(s.icon)?.missing !== false)
      .map(s => `${s.id} -> ${s.icon}`);
    expect(
      unresolved,
      'the icon name has no sprite entry and no built-in — <Icon> would render the placeholder'
    ).toEqual([]);
  });

  it('reports an unknown name as missing', () => {
    // The control for the test above: proves `missing` can be true, so an
    // all-green corpus is evidence and not an artifact of the predicate.
    const resolved = resolveIconSvg('no-such-icon-xyz');
    expect(resolved?.missing).toBe(true);
  });

  it('resolution depends on the catalog registration', () => {
    // The second control: without `registerCatalogIcons()` the catalog-only
    // names do NOT resolve, so the test above is exercising the registration
    // rather than something that was already there.
    resetBuiltinIcons();
    const catalogOnly = Object.keys(CATALOG_ICONS).filter(
      name => !(name in BUILTIN_ICONS)
    );
    expect(catalogOnly.length).toBeGreaterThan(10);
    expect(
      catalogOnly.filter(name => resolveIconSvg(name)?.missing !== true)
    ).toEqual([]);

    registerCatalogIcons();
    expect(
      catalogOnly.filter(name => resolveIconSvg(name)?.missing !== false)
    ).toEqual([]);
  });

  it('knows which props name an icon, and reads inside an expression', () => {
    // PIDL is the source: `Icon.name` is an icon, `Radio.name` is the HTML
    // form-field name. Keying on the attribute name alone gave 19 false
    // positives.
    expect(ICON_PROPS_BY_TAG.get('Icon')?.has('name')).toBe(true);
    expect(ICON_PROPS_BY_TAG.get('Button')?.has('iconStart')).toBe(true);
    expect(ICON_PROPS_BY_TAG.has('Radio')).toBe(false);
    expect(ICON_PROPS_BY_TAG.has('CheckboxGroup')).toBe(false);

    // `iconNamesIn` is the extractor the corpus scan uses, called directly:
    // a local copy of it here passed with the real literal pattern broken.
    expect(
      iconNamesIn(
        `<Icon decorative="true" name="() => d() ? 'sun' : 'moon'" />`
      )
    ).toEqual(['sun', 'moon']);
    expect(iconNamesIn(`<Radio name="'plan'" value="'pro'" />`)).toEqual([]);
    expect(
      iconNamesIn(
        `<Icon decorative="true" name="() => r() ? 'eye-off' : 'eye'" />`
      )
    ).toEqual(['eye-off', 'eye']);
  });

  it('reads either attribute quote style, and skips a compared literal', () => {
    // A single-quoted ATTRIBUTE was invisible: the value's own delimiter
    // cannot appear inside it, so both styles read without ambiguity.
    expect(
      iconNamesIn(`<Icon name='"no-such-icon"' decorative="true" />`)
    ).toEqual(['no-such-icon']);
    expect(
      iconNamesIn(`<ContactSection contacts='[{icon:"mail"}]' />`)
    ).toEqual(['mail']);

    // A literal being COMPARED is a value tested, not one produced. Collecting
    // it rejected a valid snippet, because `dark` is no icon.
    expect(
      iconNamesIn(
        `<Icon name="() => mode() === 'dark' ? 'eye-off' : 'eye'" decorative="true" />`
      )
    ).toEqual(['eye-off', 'eye']);
    expect(
      iconNamesIn(
        `<Icon name="() => d() !== 'x' ? 'eye' : 'eye-off'" decorative="true" />`
      )
    ).toEqual(['eye', 'eye-off']);
    // And the plain form is untouched by that rule.
    expect(iconNamesIn(`<Icon name="'check'" decorative="true" />`)).toEqual([
      'check',
    ]);
  });

  it('reads icon names inside an array prop', () => {
    // Five props declare an icon-typed `itemSchema` field, and a name there
    // was invisible to a scan that only read the prop's own value.
    expect(
      ICON_ITEM_FIELDS_BY_TAG.get('ContactSection')?.get('contacts')
    ).toEqual(new Set(['icon']));
    expect(
      ICON_ITEM_FIELDS_BY_TAG.get('FeaturesSection')?.get('items')
    ).toEqual(new Set(['icon']));
    expect(
      iconNamesIn(
        `<ContactSection contacts="[{icon:'mail',label:'Email'},{icon:'phone',label:'Call'}]" />`
      )
    ).toEqual(['mail', 'phone']);
    // A field of the same name that is NOT icon-typed stays out, and so does
    // an array prop with no icon field at all.
    expect(
      iconNamesIn(`<Accordion items="[{title:'A',icon:'mail'}]" />`)
    ).toEqual([]);

    // A QUOTED key reads the same. One control per form, each naming an icon
    // that does not exist: a form the scan cannot see reports green on a
    // snippet that paints a dashed circle.
    expect(
      iconNamesIn(
        `<ContactSection contacts='[{icon:"no-such-icon",label:"Email",value:email()}]' />`
      )
    ).toEqual(['no-such-icon']);
    expect(
      iconNamesIn(
        `<ContactSection contacts='[{"icon":"no-such-icon","label":"Email","value":email()}]' />`
      )
    ).toEqual(['no-such-icon']);
    expect(
      iconNamesIn(`<ContactSection contacts="[{'icon':'no-such-icon'}]" />`)
    ).toEqual(['no-such-icon']);
  });

  it('every <Icon> inside a published example resolves', () => {
    // Floor guard: the regex silently matching nothing would report green.
    // Pinned near the real count (it was >3, which half the extractor
    // breaking still cleared) and to the two shapes that must be present.
    // Pinned just under the real count of 9 (it was >3, which losing most of
    // the extractor still cleared), and to one name from each path: `eye-off`
    // comes out of an expression, `mail` out of an array prop's itemSchema,
    // `sparkle` is catalog-only so the registration is exercised too.
    expect(EXAMPLE_ICONS.length).toBeGreaterThan(8);
    const names = EXAMPLE_ICONS.map(ref => ref.name);
    expect(names).toContain('eye-off');
    expect(names).toContain('mail');
    expect(names).toContain('sparkle');
    const unresolved = EXAMPLE_ICONS.filter(
      ref => resolveIconSvg(ref.name)?.missing !== false
    ).map(ref => `${ref.where} -> ${ref.name}`);
    expect(
      unresolved,
      'a published snippet names an icon nothing resolves — it renders the placeholder'
    ).toEqual([]);
  });

  it('the catalog shadows no built-in NAME', () => {
    // `BUILTIN_ICONS` is the functional set. A spec needing one of those
    // glyphs reuses the name (ui.search-input -> "search"). Note this checks
    // names only: a duplicate glyph under a different name passes.
    const overlap = Object.keys(CATALOG_ICONS).filter(
      name => name in BUILTIN_ICONS
    );
    expect(overlap, 'catalog glyph shadows a built-in name').toEqual([]);
  });

  it('registers every catalog glyph into the built-in registry', () => {
    // `registerBuiltinIcon` silently no-ops on an empty name or empty markup.
    const names = getBuiltinIconNames();
    const unregistered = Object.keys(CATALOG_ICONS).filter(
      name => !names.includes(name)
    );
    expect(unregistered).toEqual([]);
  });

  it('every catalog glyph draws at least one shape', () => {
    // `missing: false` is not enough. A bare `<svg></svg>` has a valid root, so
    // it registers and resolves like any other icon while painting nothing —
    // an invisible icon that no other assertion here can see.
    const blank = Object.keys(CATALOG_ICONS).filter(
      name => (resolveIconSvg(name)?.svg.children.length ?? 0) === 0
    );
    expect(blank, 'catalog glyph has an empty <svg> root').toEqual([]);
  });
});
