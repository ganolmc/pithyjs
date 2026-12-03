import { describe, expect, it } from 'vitest';

import {
  extractDocs,
  extractPublic,
} from '@pithyjs/ui-kit/registry/pidl-extract';

import { validatePidl } from './pidl.js';
import { repoKnowledge } from './test-support/repo.js';

const minimal = () => ({
  kind: 'component',
  id: 'ui.thing',
  name: 'Thing',
  displayName: 'Thing',
  version: '0.1.0',
  level: 'atom',
  domain: 'content',
  icon: 'square',
  bidi: true,
  description: 'A thing.',
  props: [
    {
      name: 'size',
      label: 'Size',
      type: 'enum',
      enum: ['sm', 'md'],
      default: 'md',
      description: 'How big.',
    },
  ],
  tokens: { bg: '--color-surface' },
  spacing: { internal: '--space-sm' },
  constraints: ['Tokens only.'],
  a11y: ['Has a name.'],
  ai: { synonyms: ['widget'], avoid: [], patterns: [] },
  examples: [
    {
      id: 'basic',
      title: 'Basic',
      pithy: '<Thing />',
      assertions: ['renders'],
    },
  ],
});

const paths = (spec: unknown) => validatePidl(spec).errors.map(e => e.path);

describe('validatePidl', () => {
  it('passes every spec in pidl-catalog', async () => {
    const k = await repoKnowledge('public');
    expect(k.components.length).toBeGreaterThan(40);
    const failing = k.components
      .map(c => ({ file: c.file, errors: validatePidl(c.spec).errors }))
      .filter(r => r.errors.length > 0);
    expect(failing).toEqual([]);
  });

  it('accepts a boolean default beside an enum only when the boolean kind is declared', () => {
    const withProp = (prop: Record<string, unknown>) => ({
      ...minimal(),
      props: [
        {
          name: 'rounded',
          type: 'boolean | RadiusLevel',
          enum: ['sm', 'md'],
          default: false,
          description: 'Radius.',
          ...prop,
        },
      ],
    });
    expect(
      validatePidl(withProp({ valueKinds: ['boolean', 'string'] })).errors
    ).toEqual([]);
    expect(paths(withProp({}))).toEqual(['props[0].default']);
  });

  it('accepts a visibleWhen on the boolean member beside an enum', () => {
    const spec = {
      ...minimal(),
      props: [
        {
          name: 'rounded',
          type: 'boolean | RadiusLevel',
          enum: ['sm', 'md'],
          valueKinds: ['boolean', 'string'],
          default: false,
          description: 'Radius.',
        },
        {
          name: 'ring',
          type: 'string',
          description: 'Ring.',
          editor: { visibleWhen: { prop: 'rounded', equals: true } },
        },
      ],
    };
    expect(validatePidl(spec).errors).toEqual([]);
  });

  it('rejects valueKinds that no member of the type spells', () => {
    const spec = {
      ...minimal(),
      props: [
        {
          name: 'n',
          type: 'number',
          valueKinds: ['string'],
          description: 'N.',
        },
      ],
    };
    expect(validatePidl(spec).valid).toBe(false);
  });

  // @codex:example pithy.mcp.pidl
  it('accepts a minimal spec, as an object or JSON text', () => {
    expect(validatePidl(minimal())).toMatchObject({ valid: true, errors: [] });
    expect(validatePidl(JSON.stringify(minimal())).valid).toBe(true);
  });

  it('reports each missing or mistyped required field by path', () => {
    const spec: Record<string, unknown> = minimal();
    delete spec.id;
    spec.version = 'one';
    spec.ai = { synonyms: 'cta' };
    expect(paths(spec)).toEqual([
      'id',
      'version',
      'ai.synonyms',
      'ai.avoid',
      'ai.patterns',
    ]);
  });

  it('checks ids, names and levels against the catalog conventions', () => {
    expect(
      paths({ ...minimal(), id: 'Thing', name: 'thing', level: 'page' })
    ).toEqual(['id', 'name', 'level']);
  });

  it('checks props: enum values, defaults, duplicates and requiredProps', () => {
    const spec = minimal();
    spec.props = [
      { name: 'size', label: 'S', type: 'enum', description: 'x' } as never,
      {
        name: 'tone',
        label: 'T',
        type: 'enum',
        enum: ['a'],
        default: 'b',
        description: 'x',
      },
      { name: 'tone', label: 'T', type: 'string', description: 'x' } as never,
      { name: '', type: 'string', description: 'x' } as never,
    ];
    expect(paths({ ...spec, requiredProps: ['nope'] })).toEqual([
      'props[0].enum',
      'props[1].default',
      'props[2].name',
      'props[3].name',
      'requiredProps[0]',
    ]);
  });

  it('requires each example to carry pithy or code', () => {
    const spec = minimal();
    spec.examples = [{ id: 'basic', title: 'B', assertions: [] } as never];
    expect(paths(spec)).toEqual(['examples[0]']);
    spec.examples = [];
    expect(paths(spec)).toEqual(['examples']);
  });

  it('rejects what is not a component spec', () => {
    expect(validatePidl('{nope').errors[0]).toMatchObject({
      path: '',
      message: expect.stringMatching(/JSON/),
    });
    expect(paths([])).toEqual(['']);
    expect(paths({ ...minimal(), kind: 'pattern' })).toEqual(['kind']);
  });

  it('runs the input guard on a spec given as JSON text', () => {
    const text = JSON.stringify(minimal()).replace(
      '"props":[{',
      '"props":[{"__proto__":{"polluted":true},'
    );
    expect(text).toContain('__proto__');
    const r = validatePidl(text);
    expect(r.valid).toBe(false);
    expect(r.errors).toEqual([
      { path: '', message: expect.stringMatching(/props\[0\]\.__proto__/) },
    ]);
  });

  it('agrees with the registry consumer on every catalog spec and on edits to Button', async () => {
    const k = await repoKnowledge('public');
    const button = k.components.find(c => c.name === 'Button')!.spec;
    const edit = (f: (s: Record<string, any>) => void) => {
      const s = structuredClone(button) as Record<string, any>;
      f(s);
      return s;
    };
    const cases: Array<[string, Record<string, unknown>]> = [
      ...k.components.map(c => [c.file, c.spec] as [string, typeof c.spec]),
      ['domain', edit(s => (s.domain = 'madeup'))],
      ['editor.tab', edit(s => (s.props[0].editor = { tab: 'madeup' }))],
      ['editor.type', edit(s => (s.props[0].editor = { type: 'madeup' }))],
      ['slot max 0', edit(s => (s.slots = [{ name: 'default', max: 0 }]))],
      ['slot max 1.5', edit(s => (s.slots = [{ name: 'default', max: 1.5 }]))],
      ['slot name', edit(s => (s.slots = [{ name: 'Default' }]))],
      ['slot string', edit(s => (s.slots = ['default']))],
      ['slot max 2', edit(s => (s.slots = [{ name: 'default', max: 2 }]))],
      ['icon', edit(s => (s.icon = 'Chevron Down'))],
      [
        'example pithy+code',
        edit(s => (s.examples[0].code = 'export const x=1;')),
      ],
      ['example empty pithy', edit(s => (s.examples[0].pithy = ''))],
      ['example empty title', edit(s => (s.examples[0].title = ''))],
      ['a11y null leaf', edit(s => (s.a11y = { label: null }))],
      ['a11y nested', edit(s => (s.a11y = { keyboard: ['Tab'], label: 'x' }))],
    ];
    const disagree = cases
      .map(([label, spec]) => {
        let consumer = true;
        // sync-registry runs both stages on every spec.
        try {
          extractPublic(spec, label);
          extractDocs(spec, label);
        } catch {
          consumer = false;
        }
        return { label, consumer, mcp: validatePidl(spec).valid };
      })
      .filter(r => r.consumer !== r.mcp);
    expect(disagree).toEqual([]);
    expect(cases.length).toBeGreaterThan(k.components.length);
  });

  it('accepts the documented string form of a slot', () => {
    expect(validatePidl({ ...minimal(), slots: ['default'] })).toMatchObject({
      valid: true,
      errors: [],
    });
  });

  it('reports a consumer rejection at its path', () => {
    expect(validatePidl({ ...minimal(), domain: 'madeup' }).errors).toEqual([
      { path: 'domain', message: expect.stringMatching(/invalid domain/) },
    ]);
  });

  it('reports a docs-stage rejection at its path', () => {
    const base = minimal();
    const check = (spec: Record<string, unknown>) =>
      validatePidl(spec).errors.map(e => e.path);
    expect(
      check({ ...base, examples: [{ ...base.examples[0], code: 'x' }] })
    ).toEqual(['examples[0]']);
    expect(check({ ...base, a11y: { keyboard: { label: null } } })).toEqual([
      'a11y.keyboard.label',
    ]);
  });

  it('warns about unknown top-level fields without failing', () => {
    const r = validatePidl({ ...minimal(), colour: 'red' });
    expect(r.valid).toBe(true);
    expect(r.warnings.map(w => w.path)).toEqual(['colour']);
  });
});
