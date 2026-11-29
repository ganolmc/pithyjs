import { describe, expect, it } from 'vitest';

import { GuardError, guardInput, guardTransport } from './guard.js';

const rejects = (value: unknown, reason: RegExp) =>
  expect(() => guardInput(value)).toThrowError(reason);

describe('guardInput', () => {
  // @codex:example pithy.mcp.guard
  it('rejects an own __proto__ key, as JSON.parse creates one', () => {
    const value = JSON.parse('{"__proto__":{"x":1}}');
    expect(Object.getOwnPropertyNames(value)).toEqual(['__proto__']);
    rejects(value, /__proto__/);
    expect(() => guardInput(value)).toThrow(GuardError);
  });

  it('rejects constructor and prototype keys at any depth', () => {
    rejects(JSON.parse('{"a":{"b":{"constructor":{}}}}'), /a\.b\.constructor/);
    rejects(
      JSON.parse('{"a":[{"ok":1},{"prototype":1}]}'),
      /a\[1\]\.prototype/
    );
    rejects(JSON.parse('[[{"__proto__":null}]]'), /\[0\]\[0\]\.__proto__/);
  });

  it('accepts plain JSON, including the words as values', () => {
    expect(() =>
      guardInput(
        JSON.parse(
          '{"query":"constructor __proto__","n":1,"b":true,"z":null,"list":["prototype",{"k":"v"}]}'
        )
      )
    ).not.toThrow();
    expect(() => guardInput(undefined)).not.toThrow();
    expect(() => guardInput(Object.create(null))).not.toThrow();
  });

  it('rejects objects that are not plain', () => {
    rejects({ when: new Date() }, /when.*plain/);
    rejects({ m: new Map() }, /m.*plain/);
    rejects({ f: () => 1 }, /f.*function/);
    rejects({ s: Symbol('x') }, /s.*symbol/);
    rejects({ [Symbol('k')]: 1 }, /symbol key/);
    class Thing {}
    rejects({ t: new Thing() }, /t.*plain/);
  });

  it('caps depth', () => {
    let deep: unknown = 'leaf';
    for (let i = 0; i < 40; i++) deep = { d: deep };
    rejects(deep, /depth/);
    let ok: unknown = 'leaf';
    for (let i = 0; i < 10; i++) ok = { d: ok };
    expect(() => guardInput(ok)).not.toThrow();
  });

  it('caps the number of values and the total string length', () => {
    rejects({ list: Array.from({ length: 20_001 }, () => 0) }, /values/);
    rejects({ code: 'x'.repeat(2_000_001) }, /characters/);
    expect(() => guardInput({ code: 'x'.repeat(100_000) })).not.toThrow();
  });

  it('counts a key toward the character cap whatever its value is', () => {
    const key = 'x'.repeat(2_000_001);
    for (const value of [0, true, null, {}, []])
      rejects({ [key]: value }, /characters/);
  });

  it('does not recurse forever on a cycle', () => {
    const a: Record<string, unknown> = {};
    a.self = a;
    rejects(a, /depth/);
  });
});

describe('guardTransport', () => {
  const fakeTransport = () => {
    const sent: unknown[] = [];
    const inner = {
      onmessage: undefined as ((m: unknown) => void) | undefined,
      start: async () => {},
      close: async () => {},
      send: async (m: unknown) => {
        sent.push(m);
      },
    };
    return { inner, sent };
  };

  it('answers a tools/call with forbidden arguments itself and never forwards it', async () => {
    const { inner, sent } = fakeTransport();
    const outer = guardTransport(inner as never);
    const seen: unknown[] = [];
    outer.onmessage = m => seen.push(m);
    await outer.start();
    inner.onmessage!(
      JSON.parse(
        '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"search","arguments":{"query":"x","__proto__":{"p":1}}}}'
      )
    );
    expect(seen).toEqual([]);
    expect(sent).toEqual([
      {
        jsonrpc: '2.0',
        id: 7,
        error: { code: -32602, message: expect.stringMatching(/__proto__/) },
      },
    ]);
  });

  it('guards resources/read params the same way', async () => {
    const { inner, sent } = fakeTransport();
    const outer = guardTransport(inner as never);
    const seen: unknown[] = [];
    outer.onmessage = m => seen.push(m);
    inner.onmessage!(
      JSON.parse(
        '{"jsonrpc":"2.0","id":"r1","method":"resources/read","params":{"uri":"pithy://tokens","__proto__":{"p":1}}}'
      )
    );
    expect(seen).toEqual([]);
    expect(sent).toEqual([
      {
        jsonrpc: '2.0',
        id: 'r1',
        error: { code: -32602, message: expect.stringMatching(/__proto__/) },
      },
    ]);
  });

  it('forwards sessionId and setProtocolVersion from the inner transport', () => {
    const versions: string[] = [];
    const inner = {
      sessionId: 's-1',
      start: async () => {},
      close: async () => {},
      send: async () => {},
      setProtocolVersion: (v: string) => versions.push(v),
    };
    const outer = guardTransport(inner as never);
    expect(outer.sessionId).toBe('s-1');
    inner.sessionId = 's-2';
    expect(outer.sessionId).toBe('s-2');
    outer.setProtocolVersion?.('2025-06-18');
    expect(versions).toEqual(['2025-06-18']);
    expect(
      guardTransport(fakeTransport().inner as never).setProtocolVersion
    ).toBeUndefined();
  });

  it('forwards clean messages unchanged', async () => {
    const { inner, sent } = fakeTransport();
    const outer = guardTransport(inner as never);
    const seen: unknown[] = [];
    outer.onmessage = m => seen.push(m);
    await outer.start();
    const msg = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'search', arguments: { query: 'signal' } },
    };
    inner.onmessage!(msg);
    expect(seen).toEqual([msg]);
    expect(sent).toEqual([]);
  });
});
