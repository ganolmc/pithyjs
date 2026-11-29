/**
 * @pithyjs/ssr - SSR Serialization Tests
 *
 * Tests for loader data serialization and deserialization.
 */

import { describe, it, expect } from 'vitest';
import {
  serializeLoaderData,
  deserializeLoaderData,
} from '../serialization.js';

// Marker prefix used in serialization
const MARKER_PREFIX = '$ssr$';

describe('SSR Serialization', () => {
  describe('serializeLoaderData', () => {
    it('should serialize primitive values', () => {
      const result = serializeLoaderData({
        string: 'hello',
        number: 42,
        boolean: true,
        null: null,
      });

      expect(result.data).toEqual({
        string: 'hello',
        number: 42,
        boolean: true,
        null: null,
      });
      expect(result.warnings).toBeUndefined();
    });

    it('should serialize nested objects', () => {
      const result = serializeLoaderData({
        user: {
          name: 'Test',
          profile: { age: 25 },
        },
      });

      expect(result.data).toEqual({
        user: {
          name: 'Test',
          profile: { age: 25 },
        },
      });
    });

    it('should serialize arrays', () => {
      const result = serializeLoaderData({
        items: [1, 'two', { three: 3 }],
      });

      expect(result.data).toEqual({
        items: [1, 'two', { three: 3 }],
      });
    });

    it('should serialize Date objects', () => {
      const date = new Date('2024-01-15T10:30:00Z');
      const result = serializeLoaderData({ date });

      expect(result.data.date).toEqual({
        [`${MARKER_PREFIX}date`]: '2024-01-15T10:30:00.000Z',
      });
    });

    it('should serialize BigInt values', () => {
      const result = serializeLoaderData({ big: BigInt('9007199254740993') });

      expect(result.data.big).toEqual({
        [`${MARKER_PREFIX}bigint`]: '9007199254740993',
      });
    });

    it('should serialize Map objects', () => {
      const map = new Map([
        ['key1', 'value1'],
        ['key2', 'value2'],
      ]);
      const result = serializeLoaderData({ map });

      expect(result.data.map).toEqual({
        [`${MARKER_PREFIX}map`]: [
          ['key1', 'value1'],
          ['key2', 'value2'],
        ],
      });
    });

    it('should serialize Set objects', () => {
      const set = new Set([1, 2, 3]);
      const result = serializeLoaderData({ set });

      expect(result.data.set).toEqual({ [`${MARKER_PREFIX}set`]: [1, 2, 3] });
    });

    it('should serialize RegExp objects', () => {
      const regex = /test/gi;
      const result = serializeLoaderData({ regex });

      expect(result.data.regex).toEqual({
        [`${MARKER_PREFIX}regexp`]: { source: 'test', flags: 'gi' },
      });
    });

    it('should serialize Error objects', () => {
      const error = new Error('Test error');
      error.name = 'CustomError';
      const result = serializeLoaderData({ error });

      expect(result.data.error).toMatchObject({
        [`${MARKER_PREFIX}error`]: {
          name: 'CustomError',
          message: 'Test error',
        },
      });
    });

    it('should filter out functions with warning', () => {
      const result = serializeLoaderData({
        fn: () => {},
        data: 'keep',
      });

      expect(result.data.fn).toBeUndefined();
      expect(result.data.data).toBe('keep');
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings![0]).toMatchObject({
        path: 'fn',
        type: 'function',
      });
    });

    it('should filter out symbols with warning', () => {
      const result = serializeLoaderData({
        sym: Symbol('test'),
        data: 'keep',
      });

      expect(result.data.sym).toBeUndefined();
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings![0]).toMatchObject({
        path: 'sym',
        type: 'symbol',
      });
    });

    it('should detect circular references with warning', () => {
      const obj: Record<string, unknown> = { name: 'test' };
      obj.self = obj;

      const result = serializeLoaderData({ circular: obj });

      expect(result.warnings).toBeDefined();
      expect(result.warnings!.some(w => w.type === 'circular')).toBe(true);
    });

    it('should handle deeply nested structures', () => {
      const result = serializeLoaderData({
        level1: {
          level2: {
            level3: {
              value: 'deep',
            },
          },
        },
      });

      expect(result.data.level1).toEqual({
        level2: {
          level3: {
            value: 'deep',
          },
        },
      });
    });

    it('should handle undefined values', () => {
      const result = serializeLoaderData({
        undef: undefined,
        defined: 'value',
      });

      expect(result.data.undef).toBeUndefined();
      expect(result.data.defined).toBe('value');
    });

    it('should handle empty objects and arrays', () => {
      const result = serializeLoaderData({
        emptyObj: {},
        emptyArr: [],
      });

      expect(result.data.emptyObj).toEqual({});
      expect(result.data.emptyArr).toEqual([]);
    });

    it('should handle nested special types', () => {
      const result = serializeLoaderData({
        nested: {
          date: new Date('2024-01-01'),
          map: new Map([['key', 'value']]),
        },
      });

      expect(result.data.nested).toEqual({
        date: { [`${MARKER_PREFIX}date`]: '2024-01-01T00:00:00.000Z' },
        map: { [`${MARKER_PREFIX}map`]: [['key', 'value']] },
      });
    });

    it('should handle arrays with special types', () => {
      const result = serializeLoaderData({
        items: [new Date('2024-01-01'), new Set([1, 2])],
      });

      expect(result.data.items).toEqual([
        { [`${MARKER_PREFIX}date`]: '2024-01-01T00:00:00.000Z' },
        { [`${MARKER_PREFIX}set`]: [1, 2] },
      ]);
    });

    it('should handle shared references (not circular)', () => {
      const shared = { value: 42 };
      const result = serializeLoaderData({
        a: shared,
        b: shared,
        arr: [shared, shared],
      });

      // Shared references should be serialized as duplicates, not filtered
      expect(result.data.a).toEqual({ value: 42 });
      expect(result.data.b).toEqual({ value: 42 });
      expect(result.data.arr).toEqual([{ value: 42 }, { value: 42 }]);
      expect(result.warnings).toBeUndefined();
    });

    it('should not convert user data with old marker keys', () => {
      // User data that happens to have keys like __date__ should NOT be converted
      const result = serializeLoaderData({
        legacy: { __date__: 'not a date', __map__: 'not a map' },
      });

      // Old markers should be preserved as-is (not converted)
      expect(result.data.legacy).toEqual({
        __date__: 'not a date',
        __map__: 'not a map',
      });
    });
  });

  describe('deserializeLoaderData', () => {
    it('should deserialize primitive values', () => {
      const result = deserializeLoaderData({
        string: 'hello',
        number: 42,
        boolean: true,
        null: null,
      });

      expect(result).toEqual({
        string: 'hello',
        number: 42,
        boolean: true,
        null: null,
      });
    });

    it('should deserialize Date objects', () => {
      const result = deserializeLoaderData({
        date: { [`${MARKER_PREFIX}date`]: '2024-01-15T10:30:00.000Z' },
      });

      expect(result.date).toBeInstanceOf(Date);
      expect((result.date as Date).toISOString()).toBe(
        '2024-01-15T10:30:00.000Z'
      );
    });

    it('should deserialize BigInt values', () => {
      const result = deserializeLoaderData({
        big: { [`${MARKER_PREFIX}bigint`]: '9007199254740993' },
      });

      expect(result.big).toBe(BigInt('9007199254740993'));
    });

    it('should deserialize Map objects', () => {
      const result = deserializeLoaderData({
        map: {
          [`${MARKER_PREFIX}map`]: [
            ['key1', 'value1'],
            ['key2', 'value2'],
          ],
        },
      });

      expect(result.map).toBeInstanceOf(Map);
      expect((result.map as Map<string, string>).get('key1')).toBe('value1');
    });

    it('should deserialize Set objects', () => {
      const result = deserializeLoaderData({
        set: { [`${MARKER_PREFIX}set`]: [1, 2, 3] },
      });

      expect(result.set).toBeInstanceOf(Set);
      expect((result.set as Set<number>).has(2)).toBe(true);
    });

    it('should deserialize RegExp objects', () => {
      const result = deserializeLoaderData({
        regex: { [`${MARKER_PREFIX}regexp`]: { source: 'test', flags: 'gi' } },
      });

      expect(result.regex).toBeInstanceOf(RegExp);
      expect((result.regex as RegExp).source).toBe('test');
      expect((result.regex as RegExp).flags).toBe('gi');
    });

    it('should deserialize Error objects', () => {
      const result = deserializeLoaderData({
        error: {
          [`${MARKER_PREFIX}error`]: {
            name: 'CustomError',
            message: 'Test error',
          },
        },
      });

      expect(result.error).toBeInstanceOf(Error);
      expect((result.error as Error).name).toBe('CustomError');
      expect((result.error as Error).message).toBe('Test error');
    });

    it('should handle invalid BigInt gracefully', () => {
      const result = deserializeLoaderData({
        invalid: { [`${MARKER_PREFIX}bigint`]: 'not-a-number' },
      });

      // Should return the string instead of throwing
      expect(result.invalid).toBe('not-a-number');
    });

    it('should handle invalid RegExp gracefully', () => {
      const result = deserializeLoaderData({
        invalid: {
          [`${MARKER_PREFIX}regexp`]: { source: '[invalid', flags: '' },
        },
      });

      // Should return fallback object instead of throwing
      expect(result.invalid).toEqual({ source: '[invalid', flags: '' });
    });

    it('should not convert old marker format (backwards compatibility)', () => {
      // Old markers should NOT be converted (they're just plain objects now)
      const result = deserializeLoaderData({
        oldDate: { __date__: '2024-01-15T10:30:00.000Z' },
        oldMap: { __map__: [['key', 'value']] },
      });

      // Should remain as plain objects
      expect(result.oldDate).toEqual({ __date__: '2024-01-15T10:30:00.000Z' });
      expect(result.oldMap).toEqual({ __map__: [['key', 'value']] });
    });

    it('should deserialize nested objects', () => {
      const result = deserializeLoaderData({
        user: {
          name: 'Test',
          profile: { age: 25 },
        },
      });

      expect(result).toEqual({
        user: {
          name: 'Test',
          profile: { age: 25 },
        },
      });
    });

    it('should deserialize arrays', () => {
      const result = deserializeLoaderData({
        items: [1, 'two', { three: 3 }],
      });

      expect(result).toEqual({
        items: [1, 'two', { three: 3 }],
      });
    });

    it('should handle undefined values', () => {
      const result = deserializeLoaderData({
        undef: undefined,
        defined: 'value',
      });

      expect(result.undef).toBeUndefined();
      expect(result.defined).toBe('value');
    });

    it('should handle empty objects and arrays', () => {
      const result = deserializeLoaderData({
        emptyObj: {},
        emptyArr: [],
      });

      expect(result.emptyObj).toEqual({});
      expect(result.emptyArr).toEqual([]);
    });

    it('should handle nested special types', () => {
      const result = deserializeLoaderData({
        nested: {
          date: { [`${MARKER_PREFIX}date`]: '2024-01-01T00:00:00.000Z' },
          map: { [`${MARKER_PREFIX}map`]: [['key', 'value']] },
        },
      });

      const nested = result.nested as { date: Date; map: Map<string, string> };
      expect(nested.date).toBeInstanceOf(Date);
      expect(nested.map).toBeInstanceOf(Map);
      expect(nested.map.get('key')).toBe('value');
    });

    it('should handle arrays with special types', () => {
      const result = deserializeLoaderData({
        items: [
          { [`${MARKER_PREFIX}date`]: '2024-01-01T00:00:00.000Z' },
          { [`${MARKER_PREFIX}set`]: [1, 2] },
        ],
      });

      const items = result.items as [Date, Set<number>];
      expect(items[0]).toBeInstanceOf(Date);
      expect(items[1]).toBeInstanceOf(Set);
    });
  });

  describe('Round-trip serialization', () => {
    it('should round-trip complex data', () => {
      const original = {
        user: {
          name: 'Test',
          joinDate: new Date('2024-01-01'),
          settings: new Map([['theme', 'dark']]),
          tags: new Set(['admin', 'user']),
        },
      };

      const serialized = serializeLoaderData(original);
      const deserialized = deserializeLoaderData(serialized.data);

      expect((deserialized.user as any).name).toBe('Test');
      expect((deserialized.user as any).joinDate).toBeInstanceOf(Date);
      expect((deserialized.user as any).settings).toBeInstanceOf(Map);
      expect((deserialized.user as any).tags).toBeInstanceOf(Set);
    });

    it('should round-trip BigInt values', () => {
      const original = { big: BigInt('9007199254740993') };
      const serialized = serializeLoaderData(original);
      const deserialized = deserializeLoaderData(serialized.data);

      expect(deserialized.big).toBe(BigInt('9007199254740993'));
    });

    it('should round-trip RegExp objects', () => {
      const original = { regex: /test\d+/gi };
      const serialized = serializeLoaderData(original);
      const deserialized = deserializeLoaderData(serialized.data);

      expect((deserialized.regex as RegExp).source).toBe('test\\d+');
      expect((deserialized.regex as RegExp).flags).toBe('gi');
    });

    it('should round-trip nested Maps and Sets', () => {
      const original = {
        data: {
          map: new Map([
            ['a', new Set([1, 2, 3])],
            ['b', new Set([4, 5, 6])],
          ]),
        },
      };

      const serialized = serializeLoaderData(original);
      const deserialized = deserializeLoaderData(serialized.data);

      const map = (deserialized.data as any).map as Map<string, Set<number>>;
      expect(map).toBeInstanceOf(Map);
      expect(map.get('a')).toBeInstanceOf(Set);
      expect(map.get('a')!.has(1)).toBe(true);
    });
  });
});
