import { describe, it, expect } from 'vitest';
import { parsePithyFile, compileToModule } from '@pithyjs/compiler';
import { parsePropNames, stripComments } from '../src/compile/binds/propNames';

describe('parsePropNames', () => {
  // BUG-102: a comment in the pattern held a comma or a quote.
  it.each([
    [
      'a line comment with a comma',
      "function CodeBlock({\n  // Defaulted, not assumed present: the renderer's call\n  code = '',\n  lang = 'ts',\n}) {}",
    ],
    [
      'a block comment',
      "function Card({ /* Display value, kept verbatim. */ code = '', lang = '' }) {}",
    ],
  ])('reads every prop past %s', (_name, src) => {
    expect(parsePropNames(src)).toEqual({
      names: ['code', 'lang'],
      fromParam: true,
      exhaustive: true,
    });
  });

  // Review of #520: each signature lost its later props to a misread `/`.
  // The raw read is the fallback, so no `/` can cost a prop it shows.
  it.each([
    ["function Field({ separator = /\\//, displayValue = '' }) {}"],
    ["function Field({ separator = /[/*]+/g, displayValue = '' }) {}"],
    ["function Field({ separator = /a\\/b/i, displayValue = '' }) {}"],
    [
      "function Field({ separator = /* path separator */ /\\//, displayValue = '' }) {}",
    ],
    [
      "function Field({ separator = // path separator\n /\\//, displayValue = '' }) {}",
    ],
  ])('reads every prop past a regex default: %s', src => {
    expect(parsePropNames(src).names).toEqual(['separator', 'displayValue']);
  });

  it.each([
    [
      "function Field({ amount = n++ / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = n-- / 2, // a, b\n url = '', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = a / b / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = a /* half */ / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = dimensions.in / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = { valueOf() { return 8; } } / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = 8 / { valueOf() { return 2; } } / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = function () { return 2; } / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = class extends B { static valueOf() { return 2; } } / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
    [
      "function Field({ amount = of / 2, url = 'file:///tmp', displayValue = '' }) {}",
    ],
  ])('reads every prop past a division: %s', src => {
    expect(parsePropNames(src).names).toEqual([
      'amount',
      'url',
      'displayValue',
    ]);
  });

  it('reads a prop read after a regex in the body', () => {
    expect(
      parsePropNames(
        "function A(props) { const r = /\\/\\//; if (r.test('')) return /x/; return props.label; }"
      ).names
    ).toEqual(['label']);
  });

  it('sees a rest element a comment hid', () => {
    expect(
      parsePropNames("function A({ /* it's */ ...rest, /* isn't */ a }) {}")
    ).toEqual({ names: ['a'], fromParam: true, exhaustive: false });
  });

  it('keeps the props a misread strip drops', () => {
    const src = "function Field({ separator = /\\//, displayValue = '' }) {}";
    expect(stripComments(src)).not.toContain('displayValue');
    expect(parsePropNames(src).names).toEqual(['separator', 'displayValue']);
  });

  it('keeps comment markers inside strings', () => {
    expect(
      parsePropNames("function A({ href = 'http://x/*y', b }) {}").names
    ).toEqual(['href', 'b']);
  });

  it('reads the props a compiled .pithy factory destructures and reads', () => {
    const module = compileToModule(
      parsePithyFile(`<template>
  <article>{{ title }}<p>{{ body }}</p></article>
</template>

<script lang="ts">
  const { body, onPick = () => {} } = props;
  const label = props.title;
</script>`),
      { filename: 'Card.pithy' }
    );
    const factory = module.slice(
      module.indexOf('export default function') + 'export default '.length
    );

    expect(parsePropNames(factory)).toEqual({
      names: ['body', 'onPick', 'title'],
      fromParam: false,
      exhaustive: false,
    });
  });

  it('reads a prop declared after a nested default', () => {
    expect(
      parsePropNames(
        "function C({ options = { a: 1, b: '}' }, list = [1, 2], disabled = false, ...rest }) {}"
      )
    ).toEqual({
      names: ['options', 'list', 'disabled'],
      fromParam: true,
      exhaustive: false,
    });
  });

  it('reads an arrow function parameter', () => {
    expect(parsePropNames('({ text, level: l = 2 }) => null').names).toEqual([
      'text',
      'level',
    ]);
  });

  it('ignores a destructure of another object', () => {
    expect(
      parsePropNames(
        'function C(props = {}) { const { x } = other; const { y } = props.nested; }'
      ).names
    ).toEqual(['nested']);
  });

  it('is not exhaustive with a rest element', () => {
    expect(parsePropNames('function C({ a, ...rest }) {}')).toEqual({
      names: ['a'],
      fromParam: true,
      exhaustive: false,
    });
  });

  it('reads a concise arrow by its parameter, not its returned object', () => {
    expect(
      parsePropNames('props => ({ el: props.root, destroy() {} })')
    ).toEqual({
      names: ['root'],
      fromParam: false,
      exhaustive: false,
    });
  });
});
