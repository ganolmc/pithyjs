import { describe, it, expect } from 'vitest';
import {
  extractTypesFromFile,
  getTypeSignature,
  generateMethodTable,
} from './type-extractor.js';

// @codex:example pithy.codex.extraction.type-extractor
describe('extractTypesFromFile', () => {
  it('extracts an exported interface', () => {
    const code = `
export interface Foo {
  bar: string;
  baz?: number;
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types).toHaveLength(1);
    expect(types[0].name).toBe('Foo');
    expect(types[0].kind).toBe('interface');
    expect(types[0].exported).toBe(true);
    expect(types[0].members).toHaveLength(2);
    expect(types[0].members[0]).toMatchObject({
      name: 'bar',
      type: 'string',
      optional: false,
    });
    expect(types[0].members[1]).toMatchObject({
      name: 'baz',
      type: 'number',
      optional: true,
    });
  });

  it('extracts a non-exported interface', () => {
    const code = `interface Internal { x: number; }`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].exported).toBe(false);
  });

  it('extracts interface with generics and extends', () => {
    const code = `
export interface Container<T extends Base> extends Parent {
  value: T;
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].generics).toEqual(['T extends Base']);
    expect(types[0].extends).toEqual(['Parent']);
  });

  it('extracts interface with method signatures', () => {
    const code = `
export interface Handler {
  handle(req: Request): Response;
  optional?(): void;
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].members).toHaveLength(2);
    expect(types[0].members[0].name).toBe('handle');
    expect(types[0].members[0].type).toBe('method');
    expect(types[0].members[1].optional).toBe(true);
  });

  it('extracts interface with readonly and index signatures', () => {
    const code = `
export interface Config {
  readonly name: string;
  [key: string]: unknown;
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].members[0].readonly).toBe(true);
    expect(types[0].members[1].name).toBe('[index]');
  });

  it('extracts a type alias with object literal', () => {
    const code = `
export type Options = {
  verbose: boolean;
  count?: number;
};`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].kind).toBe('type');
    expect(types[0].name).toBe('Options');
    expect(types[0].members).toHaveLength(2);
  });

  it('extracts a union type alias as __type member', () => {
    const code = `export type Status = "active" | "inactive";`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].kind).toBe('type');
    expect(types[0].members).toHaveLength(1);
    expect(types[0].members[0].name).toBe('__type');
    expect(types[0].members[0].type).toContain('active');
  });

  it('extracts a type alias with generics', () => {
    const code = `export type Wrapper<T> = { inner: T };`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].generics).toEqual(['T']);
  });

  it('extracts an enum', () => {
    const code = `
export enum Direction {
  Up = "UP",
  Down = "DOWN",
  Left,
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].kind).toBe('enum');
    expect(types[0].name).toBe('Direction');
    expect(types[0].members).toHaveLength(3);
    expect(types[0].members[0]).toMatchObject({
      name: 'Up',
      type: '"UP"',
      readonly: true,
    });
    expect(types[0].members[2].type).toBe('auto'); // no initializer
  });

  it('extracts a class with public members only', () => {
    const code = `
export class MyService {
  public name: string = "";
  private secret: string = "";
  protected internal: number = 0;

  constructor() {}

  public greet(): string { return this.name; }
  private hash(): void {}
  protected compute(): void {}

  get value(): number { return 1; }
  set value(v: number) {}
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].kind).toBe('class');
    expect(types[0].exported).toBe(true);

    const memberNames = types[0].members.map(m => m.name);
    // Should include: name, greet, value (getter), value (setter)
    expect(memberNames).toContain('name');
    expect(memberNames).toContain('greet');
    expect(memberNames).toContain('value');
    // Should NOT include: secret, internal, hash, compute
    expect(memberNames).not.toContain('secret');
    expect(memberNames).not.toContain('internal');
    expect(memberNames).not.toContain('hash');
    expect(memberNames).not.toContain('compute');

    // Method signatures should not include the body
    const greet = types[0].members.find(m => m.name === 'greet');
    expect(greet?.signature).toBe('greet(): string');
    expect(greet?.signature).not.toContain('return');

    // Getter/setter signatures should be declaration-only
    const getter = types[0].members.find(
      m => m.name === 'value' && m.type === 'getter'
    );
    expect(getter?.signature).toBe('get value(): number');
    const setter = types[0].members.find(
      m => m.name === 'value' && m.type === 'setter'
    );
    expect(setter?.signature).toBe('set value(v: number)');
  });

  it('skips ECMAScript #private fields', () => {
    const code = `
export class Vault {
  #data: string = "";
  public label: string = "";
  #compute(): void {}
}`;
    const types = extractTypesFromFile('test.ts', code);
    const memberNames = types[0].members.map(m => m.name);
    expect(memberNames).toEqual(['label']);
  });

  it('extracts class with generics, extends, and implements', () => {
    const code = `
export class Store<T> extends BaseStore implements Disposable {
  public items: T[] = [];
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].generics).toEqual(['T']);
    expect(types[0].extends).toEqual(['BaseStore']);
    expect(types[0].implements).toEqual(['Disposable']);
  });

  it('extracts JSDoc description from types', () => {
    const code = `
/** A documented interface */
export interface Documented {
  value: string;
}`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].jsdoc).toBeDefined();
    expect(types[0].jsdoc!.description).toBe('A documented interface');
  });

  it('extracts JSDoc @param and @returns tags', () => {
    const code = `
/**
 * A service class
 * @param config - The configuration
 * @returns The instance
 * @since 1.0.0
 * @deprecated Use NewService instead
 */
export interface Service {
  run(): void;
}`;
    const types = extractTypesFromFile('test.ts', code);
    const jsdoc = types[0].jsdoc!;
    expect(jsdoc.params).toHaveLength(1);
    expect(jsdoc.params[0].name).toBe('config');
    expect(jsdoc.returns?.description).toBe('The instance');
    expect(jsdoc.since).toBe('1.0.0');
    expect(jsdoc.deprecated).toBeTruthy();
  });

  it('extracts multiple types from a single file', () => {
    const code = `
export interface A { x: number; }
export type B = string;
export enum C { X, Y }
export class D { public z = 1; }`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types).toHaveLength(4);
    expect(types.map(t => t.name)).toEqual(['A', 'B', 'C', 'D']);
    expect(types.map(t => t.kind)).toEqual([
      'interface',
      'type',
      'enum',
      'class',
    ]);
  });

  it('returns empty array for files with no type definitions', () => {
    const code = `const x = 5; function foo() { return x; }`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types).toEqual([]);
  });

  it('provides correct source locations', () => {
    const code = `\nexport interface Foo {\n  bar: string;\n}\n`;
    const types = extractTypesFromFile('test.ts', code);
    expect(types[0].location.file).toBe('test.ts');
    expect(types[0].location.line).toBe(2);
  });
});

// @codex:example pithy.codex.extraction.type-extractor
describe('getTypeSignature', () => {
  it('generates interface signature', () => {
    const sig = getTypeSignature({
      name: 'Foo',
      kind: 'interface',
      exported: true,
      generics: ['T'],
      extends: ['Bar'],
      members: [],
      location: { file: 'test.ts', line: 1 },
    });
    expect(sig).toBe('export interface Foo<T> extends Bar');
  });

  it('generates type signature', () => {
    const sig = getTypeSignature({
      name: 'Options',
      kind: 'type',
      exported: true,
      generics: ['K', 'V'],
      members: [],
      location: { file: 'test.ts', line: 1 },
    });
    expect(sig).toBe('export type Options<K, V>');
  });

  it('generates enum signature', () => {
    const sig = getTypeSignature({
      name: 'Status',
      kind: 'enum',
      exported: false,
      members: [],
      location: { file: 'test.ts', line: 1 },
    });
    expect(sig).toBe('enum Status');
  });

  it('generates class signature with implements', () => {
    const sig = getTypeSignature({
      name: 'Service',
      kind: 'class',
      exported: true,
      extends: ['Base'],
      implements: ['Disposable', 'Serializable'],
      members: [],
      location: { file: 'test.ts', line: 1 },
    });
    expect(sig).toBe(
      'export class Service extends Base implements Disposable, Serializable'
    );
  });
});

// @codex:example pithy.codex.extraction.type-extractor
describe('generateMethodTable', () => {
  it('returns empty string for no members', () => {
    expect(
      generateMethodTable({
        name: 'Empty',
        kind: 'interface',
        exported: true,
        members: [],
        location: { file: 'test.ts', line: 1 },
      })
    ).toBe('');
  });

  it('generates markdown table', () => {
    const table = generateMethodTable({
      name: 'Foo',
      kind: 'interface',
      exported: true,
      members: [
        {
          name: 'bar',
          type: 'string',
          optional: false,
          readonly: false,
          description: 'The bar',
        },
        { name: 'baz', type: 'number', optional: true, readonly: false },
        { name: 'id', type: 'string', optional: false, readonly: true },
      ],
      location: { file: 'test.ts', line: 1 },
    });

    expect(table).toContain('| Member | Type | Description |');
    expect(table).toContain('| `bar` | `string` | The bar |');
    expect(table).toContain('| `baz?` | `number` |  |');
    expect(table).toContain('| `readonly id` | `string` |  |');
  });

  it('renders both readonly and optional when both are set', () => {
    const table = generateMethodTable({
      name: 'Foo',
      kind: 'interface',
      exported: true,
      members: [
        { name: 'version', type: 'string', optional: true, readonly: true },
      ],
      location: { file: 'test.ts', line: 1 },
    });

    expect(table).toContain('| `readonly version?` | `string` |  |');
  });

  it('escapes pipes and newlines in descriptions', () => {
    const table = generateMethodTable({
      name: 'Foo',
      kind: 'interface',
      exported: true,
      members: [
        {
          name: 'bar',
          type: 'string',
          optional: false,
          readonly: false,
          description: 'A | B choice',
        },
        {
          name: 'baz',
          type: 'number',
          optional: false,
          readonly: false,
          description: 'Line1\nLine2',
        },
      ],
      location: { file: 'test.ts', line: 1 },
    });

    expect(table).toContain('A \\| B choice');
    expect(table).not.toContain('Line1\n');
    expect(table).toContain('Line1<br/>Line2');
  });

  it('uses signature over type when available', () => {
    const table = generateMethodTable({
      name: 'Foo',
      kind: 'interface',
      exported: true,
      members: [
        {
          name: 'handle',
          type: 'method',
          optional: false,
          readonly: false,
          signature: 'handle(req: Request): Response',
        },
      ],
      location: { file: 'test.ts', line: 1 },
    });

    expect(table).toContain('handle(req: Request): Response');
  });
});
