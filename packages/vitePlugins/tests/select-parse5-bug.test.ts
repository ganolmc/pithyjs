/**
 * Tests for the parse5 component tag corruption fix.
 *
 * parse5 lowercases all tag names per HTML5 spec. When a PithyJS component
 * matches a native HTML element (e.g., <Select>), parse5 enters special
 * insertion modes that corrupt the parse tree (dropping children).
 *
 * The fix escapes PascalCase tags with a "pithy-" prefix before parse5
 * parsing, then strips it afterwards.
 */

import { describe, it, expect } from 'vitest';
import { parseFragment } from 'parse5';
import {
  escapeComponentTags,
  stripEscapePrefix,
  parse5ToPithyTree,
} from '@pithyjs/compiler';
import {
  extractOriginalTagNames,
  extractOriginalAttributeNames,
} from '../../compiler/src/parse/extractOriginalTagNames';

// ─── Unit tests: escapeComponentTags ────────────────────────────────────────

describe('escapeComponentTags', () => {
  it('prefixes PascalCase opening tags', () => {
    expect(escapeComponentTags('<Select>')).toBe('<pithy-Select>');
  });

  it('prefixes PascalCase closing tags', () => {
    expect(escapeComponentTags('</Select>')).toBe('</pithy-Select>');
  });

  it('prefixes both opening and closing tags', () => {
    expect(escapeComponentTags('<Select></Select>')).toBe(
      '<pithy-Select></pithy-Select>'
    );
  });

  it('does not prefix lowercase native tags', () => {
    expect(escapeComponentTags('<div><span>text</span></div>')).toBe(
      '<div><span>text</span></div>'
    );
  });

  it('handles multiple different component tags', () => {
    const input = '<Select><Option></Option></Select><Button />';
    const expected =
      '<pithy-Select><pithy-Option></pithy-Option></pithy-Select><pithy-Button />';
    expect(escapeComponentTags(input)).toBe(expected);
  });

  it('handles tags with attributes', () => {
    expect(escapeComponentTags('<Select label="test" size="sm">')).toBe(
      '<pithy-Select label="test" size="sm">'
    );
  });

  it('handles self-closing component tags', () => {
    expect(escapeComponentTags('<MyComponent />')).toBe(
      '<pithy-MyComponent />'
    );
  });

  it('is idempotent — prefixed tags start with lowercase so regex skips them', () => {
    const once = escapeComponentTags('<Select>');
    const twice = escapeComponentTags(once);
    expect(twice).toBe(once);
  });

  it('leaves text content and attribute values untouched', () => {
    const input = '<div class="Select">Select a value</div>';
    expect(escapeComponentTags(input)).toBe(input);
  });

  it('handles mixed native and component tags', () => {
    const input = '<div><Select></Select><input /><Button /></div>';
    const expected =
      '<div><pithy-Select></pithy-Select><input /><pithy-Button /></div>';
    expect(escapeComponentTags(input)).toBe(expected);
  });
});

// ─── Unit tests: stripEscapePrefix ──────────────────────────────────────────

describe('stripEscapePrefix', () => {
  it('strips the prefix from a prefixed tag name', () => {
    expect(stripEscapePrefix('pithy-Select')).toBe('Select');
  });

  it('strips the prefix from lowercased prefixed tag name', () => {
    expect(stripEscapePrefix('pithy-select')).toBe('select');
  });

  it('returns unprefixed tag names unchanged', () => {
    expect(stripEscapePrefix('div')).toBe('div');
    expect(stripEscapePrefix('Select')).toBe('Select');
  });

  it('does not strip partial prefix matches', () => {
    expect(stripEscapePrefix('pithy')).toBe('pithy');
  });
});

// ─── Integration: parse5 + escape preserves Select children ─────────────────

describe('parse5 Select component corruption fix', () => {
  const importedIdentifiers = new Set(['Select', 'Button']);

  it('WITHOUT escape: parse5 drops non-option children inside <Select>', () => {
    // This demonstrates the bug — parse5 treats <Select> as native <select>
    // and enters "in select" insertion mode, dropping non-option children.
    const html = '<Select label="test"><span>child</span></Select>';
    const fragment = parseFragment(html, { sourceCodeLocationInfo: true });
    const children = (fragment as any).childNodes;

    // parse5 parses <Select> as <select> and drops <span> child
    const selectNode = children.find((n: any) => n.tagName === 'select');
    expect(selectNode).toBeDefined();
    // <span> is dropped or moved outside — this is the corruption
    const hasSpanChild = selectNode.childNodes?.some(
      (n: any) => n.tagName === 'span'
    );
    expect(hasSpanChild).toBeFalsy();
  });

  it('WITH escape: parse5 preserves all children inside <pithy-Select>', () => {
    const html = '<Select label="test"><span>child</span></Select>';
    const escaped = escapeComponentTags(html);

    expect(escaped).toBe(
      '<pithy-Select label="test"><span>child</span></pithy-Select>'
    );

    const fragment = parseFragment(escaped, { sourceCodeLocationInfo: true });
    const children = (fragment as any).childNodes;

    // pithy-Select is treated as a generic custom element — children preserved
    const selectNode = children.find((n: any) => n.tagName === 'pithy-select');
    expect(selectNode).toBeDefined();
    const hasSpanChild = selectNode.childNodes?.some(
      (n: any) => n.tagName === 'span'
    );
    expect(hasSpanChild).toBeTruthy();
  });

  it('full pipeline: escaped Select → PithyNode with isComponent and correct tagName', () => {
    const html = '<Select loading="alwaysLoading" options="items"></Select>';
    const escaped = escapeComponentTags(html);

    const fragment = parseFragment(escaped, { sourceCodeLocationInfo: true });
    const tagNameCasingMap = extractOriginalTagNames(escaped);
    const attributeNameCasingMap = extractOriginalAttributeNames(escaped);

    const tree = parse5ToPithyTree(
      (fragment as any).childNodes[0],
      importedIdentifiers,
      tagNameCasingMap,
      undefined,
      attributeNameCasingMap
    );

    expect(tree).not.toBeNull();
    expect(tree!.type).toBe('element');
    // tagName should have prefix stripped
    expect(tree!.tagName).toBe('select');
    // originalTagName should be restored to PascalCase
    expect(tree!.originalTagName).toBe('Select');
    // Should be recognized as a component
    expect(tree!.isComponent).toBe(true);
  });

  it('escaped Select PithyNode preserves all props for identifier extraction', () => {
    const html =
      '<Select loading="alwaysLoading" options="items" onChange="handleChange"></Select>';
    const escaped = escapeComponentTags(html);

    const fragment = parseFragment(escaped, { sourceCodeLocationInfo: true });
    const tagNameCasingMap = extractOriginalTagNames(escaped);
    const attributeNameCasingMap = extractOriginalAttributeNames(escaped);

    const tree = parse5ToPithyTree(
      (fragment as any).childNodes[0],
      importedIdentifiers,
      tagNameCasingMap,
      undefined,
      attributeNameCasingMap
    );

    // The PithyNode must be a component with all attributes preserved —
    // this is what extractUsedIdentifiers walks at build time.
    expect(tree).not.toBeNull();
    expect(tree!.isComponent).toBe(true);
    expect(tree!.attrs).toEqual({
      loading: 'alwaysLoading',
      options: 'items',
      onchange: 'handleChange',
    });
  });

  it('handles Table component (another native element with special parsing)', () => {
    const html =
      '<Table rows="data" onSort="handleSort"><span>header</span></Table>';
    const escaped = escapeComponentTags(html);
    const importedIds = new Set(['Table']);

    const fragment = parseFragment(escaped, { sourceCodeLocationInfo: true });
    const tagNameCasingMap = extractOriginalTagNames(escaped);
    const attributeNameCasingMap = extractOriginalAttributeNames(escaped);

    const tree = parse5ToPithyTree(
      (fragment as any).childNodes[0],
      importedIds,
      tagNameCasingMap,
      undefined,
      attributeNameCasingMap
    );

    expect(tree).not.toBeNull();
    expect(tree!.originalTagName).toBe('Table');
    expect(tree!.isComponent).toBe(true);
    // Children should be preserved (not dropped by "in table" mode)
    expect(tree!.children?.length).toBeGreaterThan(0);
  });
});
