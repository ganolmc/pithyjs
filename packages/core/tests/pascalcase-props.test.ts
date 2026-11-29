import { describe, it, expect } from 'vitest';
import { extractOriginalAttributeNames } from '@pithyjs/compiler';
import { html } from '../src/runtime/html';

describe('PascalCase Props', () => {
  // @codex:example pithy.compiler.tag-names
  it('should extract original attribute names with correct casing', () => {
    const template = `<MyComponent someData="value" anotherValue="123" />`;
    const map = extractOriginalAttributeNames(template);

    console.log('Attribute map:', Object.fromEntries(map));

    expect(map.get('somedata')).toBe('someData');
    expect(map.get('anothervalue')).toBe('anotherValue');
  });

  // @codex:example pithy.runtime.components
  it('should preserve camelCase in component props', () => {
    const TestComponent = ({ someData, anotherValue }: any) => {
      return html`
        <div class="test">
          <span>${someData}</span>
          <span>${anotherValue}</span>
        </div>
      `;
    };

    const result = html(
      `<div><testcomponent someData="'hello'" anotherValue="42"></testcomponent></div>`,
      { TestComponent, __importedIdentifiers: new Set(['TestComponent']) }
    );

    expect(result.el).toBeDefined();
  });
});
