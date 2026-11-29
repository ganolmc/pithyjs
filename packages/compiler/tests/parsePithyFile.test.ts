import { describe, it, expect } from 'vitest';
import { parsePithyFile } from '../src/parse/parsePithyFile';

const identifiersFor = (template: string): string[] =>
  parsePithyFile(`<template>${template}</template>`).identifiers ?? [];

describe('parsePithyFile identifiers', () => {
  // @codex:example pithy.compiler.parse
  it('keeps the object root of a member expression but not the property', () => {
    const ids = identifiersFor('<p>{{ user.name }}</p>');
    expect(ids).toContain('user');
    expect(ids).not.toContain('name');
  });

  it('keeps values referenced in an object literal but not its keys', () => {
    const ids = identifiersFor('<p>{{ {id: x} }}</p>');
    expect(ids).toContain('x');
    expect(ids).not.toContain('id');
  });

  it('keeps the iterable but not arrow params or member accessors', () => {
    const ids = identifiersFor('<p>{{ items.map(i => i.n) }}</p>');
    expect(ids).toContain('items');
    expect(ids).not.toContain('i');
    expect(ids).not.toContain('n');
  });

  it('keeps the callee but not string-literal contents', () => {
    const ids = identifiersFor("<p>{{ label('name') }}</p>");
    expect(ids).toContain('label');
    expect(ids).not.toContain('name');
  });

  it('scans multi-line interpolations', () => {
    const ids = identifiersFor('<p>{{\n a() \n}}</p>');
    expect(ids).toContain('a');
  });

  it('excludes PascalCase component tag names from the render context', () => {
    const ids = identifiersFor('<MyWidget>{{ label }}</MyWidget>');
    expect(ids).toContain('label');
    expect(ids).not.toContain('MyWidget');
  });
});
