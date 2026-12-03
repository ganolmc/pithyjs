import { describe, it, expect } from 'vitest';
import {
  extractVisibleWhen,
  extractPublic,
  extractSlots,
  extractDocs,
  flattenA11y,
} from '../scripts/sync-registry';

const FILE = 'test.pidl.json';

describe('extractVisibleWhen', () => {
  it('parses the equals form', () => {
    expect(
      extractVisibleWhen({ prop: 'variant', equals: 'split' }, FILE, 'imageSrc')
    ).toEqual({
      prop: 'variant',
      equals: 'split',
    });
  });

  it('parses the in form', () => {
    expect(
      extractVisibleWhen(
        { prop: 'mode', in: ['split', 'panel'] },
        FILE,
        'imageSrc'
      )
    ).toEqual({
      prop: 'mode',
      in: ['split', 'panel'],
    });
  });

  it('accepts number and boolean literals in equals', () => {
    expect(extractVisibleWhen({ prop: 'level', equals: 1 }, FILE, 'x')).toEqual(
      { prop: 'level', equals: 1 }
    );
    expect(
      extractVisibleWhen({ prop: 'enabled', equals: true }, FILE, 'x')
    ).toEqual({ prop: 'enabled', equals: true });
  });

  it('throws on non-object input', () => {
    expect(() => extractVisibleWhen('split', FILE, 'imageSrc')).toThrow(
      /must be an object/
    );
    expect(() => extractVisibleWhen(null, FILE, 'imageSrc')).toThrow(
      /must be an object/
    );
    expect(() => extractVisibleWhen([], FILE, 'imageSrc')).toThrow(
      /must be an object/
    );
  });

  it('throws when prop is missing or empty', () => {
    expect(() =>
      extractVisibleWhen({ equals: 'split' }, FILE, 'imageSrc')
    ).toThrow(/prop must be a non-empty string/);
    expect(() =>
      extractVisibleWhen({ prop: '', equals: 'split' }, FILE, 'imageSrc')
    ).toThrow(/prop must be a non-empty string/);
  });

  it('throws when neither equals nor in is provided', () => {
    expect(() =>
      extractVisibleWhen({ prop: 'variant' }, FILE, 'imageSrc')
    ).toThrow(/must have "equals" or "in"/);
  });

  it('throws when equals is a non-literal type', () => {
    expect(() =>
      extractVisibleWhen(
        { prop: 'variant', equals: { x: 1 } },
        FILE,
        'imageSrc'
      )
    ).toThrow(/equals must be string\|number\|boolean/);
    expect(() =>
      extractVisibleWhen({ prop: 'variant', equals: null }, FILE, 'imageSrc')
    ).toThrow(/equals must be string\|number\|boolean/);
  });

  it('throws when in is not an array or is empty', () => {
    expect(() =>
      extractVisibleWhen({ prop: 'mode', in: 'split' }, FILE, 'imageSrc')
    ).toThrow(/in must be a non-empty array/);
    expect(() =>
      extractVisibleWhen({ prop: 'mode', in: [] }, FILE, 'imageSrc')
    ).toThrow(/in must be a non-empty array/);
  });

  it('throws when in contains a non-literal element', () => {
    expect(() =>
      extractVisibleWhen(
        { prop: 'mode', in: ['split', { x: 1 }] },
        FILE,
        'imageSrc'
      )
    ).toThrow(/in must be a non-empty array/);
  });
});

describe('extractPublic — visibleWhen referential integrity', () => {
  function makeSpec(props: Record<string, unknown>[]) {
    return {
      id: 'test.comp',
      name: 'Test',
      level: 'atom',
      domain: 'content',
      props,
    };
  }

  it('throws when visibleWhen.prop references a non-existent sibling', () => {
    const spec = makeSpec([
      { name: 'variant', type: 'string', enum: ['centered', 'split'] },
      {
        name: 'imageSrc',
        type: 'string',
        editor: { visibleWhen: { prop: 'varient', equals: 'split' } },
      },
    ]);
    expect(() => extractPublic(spec, FILE)).toThrow(
      /does not match any sibling prop/
    );
  });

  it('accepts a boolean visibleWhen beside an enum with a boolean kind', () => {
    const spec = (equals: unknown) =>
      makeSpec([
        {
          name: 'rounded',
          type: 'boolean | RadiusLevel',
          enum: ['sm', 'md'],
          valueKinds: ['boolean', 'string'],
        },
        {
          name: 'ring',
          type: 'string',
          editor: { visibleWhen: { prop: 'rounded', equals } },
        },
      ]);
    expect(() => extractPublic(spec(true), FILE)).not.toThrow();
    expect(() => extractPublic(spec('huge'), FILE)).toThrow(/is not in/);
  });

  it('throws when visibleWhen equals value is not in sibling enum', () => {
    const spec = makeSpec([
      { name: 'variant', type: 'string', enum: ['centered', 'split'] },
      {
        name: 'imageSrc',
        type: 'string',
        editor: { visibleWhen: { prop: 'variant', equals: 'splitt' } },
      },
    ]);
    expect(() => extractPublic(spec, FILE)).toThrow(/is not in "variant" enum/);
  });

  it('throws when visibleWhen in value is not in sibling enum', () => {
    const spec = makeSpec([
      { name: 'variant', type: 'string', enum: ['centered', 'split'] },
      {
        name: 'imageSrc',
        type: 'string',
        editor: { visibleWhen: { prop: 'variant', in: ['split', 'stacked'] } },
      },
    ]);
    expect(() => extractPublic(spec, FILE)).toThrow(/is not in "variant" enum/);
  });

  it('passes when visibleWhen references a valid sibling and enum value', () => {
    const spec = makeSpec([
      { name: 'variant', type: 'string', enum: ['centered', 'split'] },
      {
        name: 'imageSrc',
        type: 'string',
        editor: { visibleWhen: { prop: 'variant', equals: 'split' } },
      },
    ]);
    expect(() => extractPublic(spec, FILE)).not.toThrow();
  });

  it('skips enum validation when sibling has no enum', () => {
    const spec = makeSpec([
      { name: 'variant', type: 'string' },
      {
        name: 'imageSrc',
        type: 'string',
        editor: { visibleWhen: { prop: 'variant', equals: 'anything' } },
      },
    ]);
    expect(() => extractPublic(spec, FILE)).not.toThrow();
  });
});

describe('extractSlots', () => {
  it('auto-expands string entries to objects', () => {
    expect(extractSlots(['media', 'default'], FILE)).toEqual([
      { name: 'media' },
      { name: 'default' },
    ]);
  });

  it('extracts object slots with all public fields', () => {
    const slots = [
      {
        name: 'media',
        displayName: 'Media',
        accepts: ['ui.image', 'ui.icon'],
        required: false,
        max: 1,
        description: 'private',
      },
    ];
    expect(extractSlots(slots, FILE)).toEqual([
      {
        name: 'media',
        displayName: 'Media',
        accepts: ['ui.image', 'ui.icon'],
        max: 1,
      },
    ]);
  });

  it('strips the description field (private)', () => {
    const slots = [{ name: 'default', description: 'Should not appear' }];
    const result = extractSlots(slots, FILE);
    expect(result).toEqual([{ name: 'default' }]);
    expect(
      (result[0] as { description?: unknown }).description
    ).toBeUndefined();
  });

  it('validates accepts entries are strings', () => {
    expect(() =>
      extractSlots([{ name: 'media', accepts: [123] }], FILE)
    ).toThrow(/accepts\[0\] must be a string/);
  });

  it('validates max is a positive integer', () => {
    expect(() => extractSlots([{ name: 'media', max: 0 }], FILE)).toThrow(
      /must be a positive integer/
    );
    expect(() => extractSlots([{ name: 'media', max: -1 }], FILE)).toThrow(
      /must be a positive integer/
    );
    expect(() => extractSlots([{ name: 'media', max: 1.5 }], FILE)).toThrow(
      /must be a positive integer/
    );
  });

  it.each([['Media'], ['my_slot'], [{ name: '1st' }], [{ name: 'a b' }]])(
    'rejects a non-kebab slot name %j',
    entry => {
      expect(() => extractSlots([entry], FILE)).toThrow(/name must match/);
    }
  );

  it('returns empty array for empty slots', () => {
    expect(extractSlots([], FILE)).toEqual([]);
  });

  it('returns empty array for non-array input', () => {
    expect(extractSlots(undefined, FILE)).toEqual([]);
    expect(extractSlots(null, FILE)).toEqual([]);
  });

  it('throws on slot entry that is neither string nor object', () => {
    expect(() => extractSlots([42], FILE)).toThrow(
      /must be a string or object/
    );
  });

  it('throws on slot object with missing name', () => {
    expect(() => extractSlots([{ displayName: 'No Name' }], FILE)).toThrow(
      /missing non-empty string "name"/
    );
    expect(() => extractSlots([{ name: '' }], FILE)).toThrow(
      /missing non-empty string "name"/
    );
  });

  it('handles mixed string and object entries', () => {
    const slots = [
      'default',
      { name: 'media', displayName: 'Media', accepts: ['ui.image'], max: 1 },
    ];
    expect(extractSlots(slots, FILE)).toEqual([
      { name: 'default' },
      { name: 'media', displayName: 'Media', accepts: ['ui.image'], max: 1 },
    ]);
  });

  it('preserves required: true', () => {
    expect(extractSlots([{ name: 'default', required: true }], FILE)).toEqual([
      { name: 'default', required: true },
    ]);
  });

  it('omits accepts when array is empty', () => {
    expect(extractSlots([{ name: 'default', accepts: [] }], FILE)).toEqual([
      { name: 'default' },
    ]);
  });

  it('preserves a valid media fit', () => {
    expect(extractSlots([{ name: 'brand', media: 'logo' }], FILE)).toEqual([
      { name: 'brand', media: 'logo' },
    ]);
  });

  it('throws on an unknown media fit', () => {
    expect(() =>
      extractSlots([{ name: 'brand', media: 'huge' }], FILE)
    ).toThrow(/media must be one of/);
  });
});

describe('extractPublic — slots integration', () => {
  function makeSpec(overrides: Record<string, unknown> = {}) {
    return {
      id: 'test.comp',
      name: 'Test',
      level: 'atom',
      domain: 'content',
      props: [],
      ...overrides,
    };
  }

  it('includes slots in extracted output', () => {
    const spec = makeSpec({
      slots: ['default', { name: 'media', displayName: 'Media' }],
    });
    const result = extractPublic(spec, FILE);
    expect(result.slots).toEqual([
      { name: 'default' },
      { name: 'media', displayName: 'Media' },
    ]);
  });

  it('defaults to empty slots when not present', () => {
    const spec = makeSpec();
    const result = extractPublic(spec, FILE);
    expect(result.slots).toEqual([]);
  });
});

describe('extractPublic — valueKinds', () => {
  const extract = (prop: Record<string, unknown>) =>
    extractPublic(
      {
        id: 'test.comp',
        name: 'Test',
        level: 'atom',
        domain: 'content',
        props: [{ name: 'columns', ...prop }],
      },
      FILE
    ).props[0];

  it('carries valueKinds through beside the editor type', () => {
    expect(
      extract({
        editor: { type: 'string' },
        valueKinds: ['number', 'string', 'object'],
      })
    ).toMatchObject({
      type: 'string',
      valueKinds: ['number', 'string', 'object'],
    });
  });

  it('throws on an unknown kind', () => {
    expect(() =>
      extract({ editor: { type: 'string' }, valueKinds: ['string', 'date'] })
    ).toThrow(/valueKinds must be a non-empty array/);
  });

  // Otherwise a value saved from the properties panel fails validation.
  it('throws when valueKinds omits what the editor writes', () => {
    expect(() =>
      extract({ editor: { type: 'string' }, valueKinds: ['number'] })
    ).toThrow(/omits "string"/);
  });

  it('emits no valueKinds when the spec declares none', () => {
    expect(extract({ editor: { type: 'string' } })).not.toHaveProperty(
      'valueKinds'
    );
  });
});

describe('extractPublic — union types (BUG-212)', () => {
  const extract = (prop: Record<string, unknown>) =>
    extractPublic(
      {
        id: 'test.comp',
        name: 'Test',
        level: 'atom',
        domain: 'content',
        props: [{ name: 'p', ...prop }],
      },
      FILE
    ).props[0];

  it('reads "number | number[]" as a number editor accepting both kinds', () => {
    expect(extract({ type: 'number | number[]' })).toMatchObject({
      type: 'number',
      valueKinds: ['number', 'array'],
    });
  });

  it('still reads an all-array union as an array, with no valueKinds', () => {
    const p = extract({ type: 'number[] | Signal<number[]>' });
    expect(p.type).toBe('array');
    expect(p).not.toHaveProperty('valueKinds');
  });

  it('derives valueKinds beside an explicit editor type', () => {
    expect(
      extract({ type: 'boolean | number', editor: { type: 'number' } })
    ).toMatchObject({ type: 'number', valueKinds: ['boolean', 'number'] });
  });

  it('derives no boolean kind from a lone literal: `string | false` rejects `true`', () => {
    const p = extract({ type: 'string | false', editor: { type: 'string' } });
    expect(p.type).toBe('string');
    expect(p).not.toHaveProperty('valueKinds');
  });

  it('splits only top-level pipes: a union inside a generic is one member', () => {
    const p = extract({ type: "Record<string, 'light' | 'dark'>" });
    expect(p.type).toBe('object');
    expect(p).not.toHaveProperty('valueKinds');
    expect(
      extract({ type: "number | Record<string, 'a' | 'b'>" })
    ).toMatchObject({ type: 'number', valueKinds: ['number', 'object'] });
  });

  it('picks a widget the declared valueKinds allow (array-only form stays valid)', () => {
    expect(
      extract({ type: 'number | number[]', valueKinds: ['array'] })
    ).toMatchObject({ type: 'array', valueKinds: ['array'] });
  });

  it('skips an escaped quote inside a literal when splitting', () => {
    expect(
      extract({ type: "number | Record<string, 'a\\'b'> | boolean" })
    ).toMatchObject({ valueKinds: ['number', 'object', 'boolean'] });
  });

  it('recovers a declared widget a member spells (mixed scalars plus an array)', () => {
    expect(
      extract({ type: 'number | string | number[]', valueKinds: ['array'] })
    ).toMatchObject({ type: 'array', valueKinds: ['array'] });
  });

  it('keeps an implicit mixed-scalar union with an array member as an array', () => {
    expect(extract({ type: 'number | string | number[]' })).toMatchObject({
      type: 'array',
      valueKinds: ['number', 'string', 'array'],
    });
    expect(() =>
      extract({ type: 'number | string | number[]', valueKinds: ['object'] })
    ).toThrow(/omits "array"/);
  });

  it("adds an explicit editor type's kind to the derived kinds", () => {
    expect(
      extract({ type: 'number | number[]', editor: { type: 'string' } })
    ).toMatchObject({
      type: 'string',
      valueKinds: ['number', 'array', 'string'],
    });
    expect(
      extract({ type: 'number | boolean', editor: { type: 'string' } })
    ).toMatchObject({ type: 'string' });
    expect(
      extract({ type: 'string | number', editor: { type: 'array' } })
    ).toMatchObject({ type: 'array' });
  });

  it.each([
    ['string | string[]', ['string', 'array']],
    ['boolean | boolean[]', ['boolean', 'array']],
  ])(
    'keeps the array editor for %s: only a number edits as union text',
    (type, kinds) => {
      expect(extract({ type })).toMatchObject({
        type: 'array',
        valueKinds: kinds,
      });
    }
  );

  it('reads an array with an unset member as an array', () => {
    expect(extract({ type: 'Foo[] | undefined' }).type).toBe('array');
  });

  it('keeps the row editor for a signal-wrapped union array with an item schema', () => {
    expect(
      extract({
        type: 'number | Signal<Row[]>',
        itemSchema: { label: { type: 'string', required: true } },
      })
    ).toMatchObject({ type: 'array' });
  });

  it.each([
    ['number | string[]', ['number', 'array']],
    ['number | boolean[]', ['number', 'array']],
  ])(
    'keeps the row editor for %s: union text edits numeric lists only',
    (type, kinds) => {
      expect(extract({ type })).toMatchObject({
        type: 'array',
        valueKinds: kinds,
      });
    }
  );

  it('unwraps a Signal whose argument nests brackets', () => {
    const type = 'number | Signal<Record<string, string>[]>';
    // Not `Record<string, string[]>`, which would derive an object kind.
    expect(
      extract({
        type,
        itemSchema: { label: { type: 'string', required: true } },
      })
    ).toMatchObject({ type: 'array', valueKinds: ['number', 'array'] });
    expect(
      extract({ type: 'Signal<Record<string, string>[]> | number' })
    ).toMatchObject({
      valueKinds: ['array', 'number'],
    });
  });

  it.each([
    "number | Signal<'<'[]>",
    "number | Signal<Record<string, 'a>b'>[]>",
    'number | Signal<`<`[]>',
    'number | Signal<`${`<`}`[]>',
  ])('ignores quoted brackets when peeling a Signal: %s', type => {
    expect(extract({ type })).toMatchObject({
      type: 'array',
      valueKinds: ['number', 'array'],
    });
  });

  it('peels a Signal only when its own > ends the member', () => {
    const p = extract({
      type: 'number | Signal<number> & Record<string, string[]>',
    });
    expect(p.type).toBe('number');
    expect(p).not.toHaveProperty('valueKinds');
  });

  it.each([
    'number | Signal<() => string[]>',
    'number | Signal<() => number | string[]>',
    'number | Signal<<T>() => string[]>',
    'number | Signal<(\n  a: string\n) => string[]>',
  ])('keeps a callable out of the union: %s', type => {
    const p = extract({ type });
    expect(p.type).toBe('number');
    expect(p).not.toHaveProperty('valueKinds');
  });

  it('skips a parenthesised accessor when deriving kinds', () => {
    expect(
      extract({ type: 'number | boolean | (() => number)' })
    ).toMatchObject({ valueKinds: ['number', 'boolean'] });
  });

  it('reads a row with an optional callback as an array member', () => {
    const type = 'number | ({ label: string; onClick?: () => void })[]';
    const itemSchema = { label: { type: 'string', required: true } };
    expect(extract({ type, itemSchema })).toMatchObject({
      type: 'array',
      valueKinds: ['number', 'array'],
    });
    expect(extract({ type, itemSchema, valueKinds: ['array'] })).toMatchObject({
      type: 'array',
      valueKinds: ['array'],
    });
  });

  it('keeps a Signal inside an array member: Signal<string | number>[] is array-only', () => {
    const p = extract({ type: 'Signal<string | number>[]' });
    expect(p.type).toBe('array');
    expect(p).not.toHaveProperty('valueKinds');
    expect(
      extract({ type: 'boolean | Signal<string | number>[]' })
    ).toMatchObject({
      type: 'array',
      valueKinds: ['boolean', 'array'],
    });
  });

  it('derives no kinds beside an enum: only a declared boolean opens it', () => {
    const p = extract({ type: 'number | boolean', enum: [1, 2] });
    expect(p).not.toHaveProperty('valueKinds');
    expect(
      extract({
        type: 'number | boolean',
        enum: [1, 2],
        valueKinds: ['number', 'boolean'],
      })
    ).toMatchObject({ valueKinds: ['number', 'boolean'] });
  });

  it('edits number | boolean | number[] as union text, not a toggle', () => {
    expect(extract({ type: 'number | boolean | number[]' })).toMatchObject({
      type: 'number',
      valueKinds: ['number', 'boolean', 'array'],
    });
  });

  it('keeps the row editor for a union array with an item schema', () => {
    expect(
      extract({
        type: 'number | Record<string, unknown>[]',
        itemSchema: { label: { type: 'string', required: true } },
      })
    ).toMatchObject({ type: 'array', valueKinds: ['number', 'array'] });
  });

  it('still rejects declared kinds no member spells', () => {
    expect(() => extract({ type: 'number', valueKinds: ['string'] })).toThrow(
      /omits "number"/
    );
    expect(() =>
      extract({ type: 'number | boolean', valueKinds: ['string'] })
    ).toThrow(/omits/);
  });

  it('rejects an explicit null valueKinds instead of deriving one', () => {
    expect(() =>
      extract({ type: 'number | number[]', valueKinds: null })
    ).toThrow(/valueKinds must be a non-empty array/);
  });

  it.each([
    'string | Signal<string>',
    'boolean | () => boolean',
    'string | null',
    // A named member's kind is unknown here; the spec must say valueKinds.
    'boolean | RadiusLevel',
  ])('derives no valueKinds from %s', type => {
    expect(extract({ type })).not.toHaveProperty('valueKinds');
  });

  it('prefers a declared valueKinds over the derived one', () => {
    expect(
      extract({ type: 'number | number[]', valueKinds: ['number'] })
    ).toMatchObject({ valueKinds: ['number'] });
  });
});

describe('flattenA11y', () => {
  it('passes the flat array form through unchanged', () => {
    expect(
      flattenA11y(['Tab focuses the trigger', 'Esc closes'], FILE)
    ).toEqual(['Tab focuses the trigger', 'Esc closes']);
  });

  it('prefixes each leaf of the nested object form with its key path', () => {
    expect(
      flattenA11y(
        {
          landmarks: ['Semantic <article>'],
          keyboard: {
            trigger: 'Enter toggles',
            nested: { deep: 'Two levels' },
          },
          forcedColors: 'ButtonText border',
        },
        FILE
      )
    ).toEqual([
      'landmarks: Semantic <article>',
      'keyboard.trigger: Enter toggles',
      'keyboard.nested.deep: Two levels',
      'forcedColors: ButtonText border',
    ]);
  });

  it('treats a missing a11y as an empty list', () => {
    expect(flattenA11y(undefined, FILE)).toEqual([]);
  });

  it('throws on a non-string leaf rather than dropping it', () => {
    expect(() => flattenA11y({ keyboard: 42 }, FILE)).toThrow(
      /a11y at "keyboard" must be a string, array or object/
    );
  });
});

describe('extractDocs', () => {
  const makeSpec = (overrides: Record<string, unknown> = {}) => ({
    id: 'ui.thing',
    description: 'A thing.',
    ...overrides,
  });

  it('carries description, flattened a11y and examples', () => {
    const docs = extractDocs(
      makeSpec({
        a11y: { aria: { root: '<article>' } },
        examples: [
          {
            id: 'basic',
            title: 'Basic',
            pithy: '<Thing />',
            assertions: ['x'],
          },
        ],
      }),
      FILE
    );
    expect(docs).toEqual({
      id: 'ui.thing',
      description: 'A thing.',
      a11y: ['aria.root: <article>'],
      examples: [
        { id: 'basic', title: 'Basic', assertions: ['x'], pithy: '<Thing />' },
      ],
    });
  });

  it('accepts a `code` example in place of `pithy`', () => {
    const docs = extractDocs(
      makeSpec({ examples: [{ id: 'call', title: 'Call', code: 'thing()' }] }),
      FILE
    );
    expect(docs.examples[0]).toEqual({
      id: 'call',
      title: 'Call',
      code: 'thing()',
    });
  });

  it('rejects an example carrying both pithy and code', () => {
    expect(() =>
      extractDocs(
        makeSpec({
          examples: [
            { id: 'both', title: 'Both', pithy: '<T />', code: 't()' },
          ],
        }),
        FILE
      )
    ).toThrow(/must have exactly one of "pithy" or "code"/);
  });

  it('rejects an example carrying neither', () => {
    expect(() =>
      extractDocs(makeSpec({ examples: [{ id: 'none', title: 'None' }] }), FILE)
    ).toThrow(/must have exactly one of "pithy" or "code"/);
  });

  it('requires a description', () => {
    expect(() => extractDocs({ id: 'ui.thing' }, FILE)).toThrow(
      /missing non-empty string "description"/
    );
  });
});
