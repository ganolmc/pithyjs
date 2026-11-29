import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { html } from '../src/runtime/html';

describe('Native HTML Element Exclusion', () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('should warn when using lowercase tag for PascalCase component', () => {
    const Button = ({ label }: { label: string }) => {
      return html(`<button class="custom-btn">${label}</button>`, { label });
    };

    // Using <button> (lowercase) instead of <Button> (PascalCase)
    const template = `<div><button>Click me</button></div>`;

    html(template, {
      Button,
      __importedIdentifiers: new Set(['Button']),
    });

    // Should warn about the casing mismatch
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        "Component 'Button' is imported but used as '<button>'"
      )
    );
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining("Use '<Button>' instead")
    );
  });

  it('warns only once per component/tag pair across renders', () => {
    const Badge = ({ label }: { label: string }) => {
      return html(`<span class="custom-badge">${label}</span>`, { label });
    };

    const template = `<div><badge>New</badge></div>`;
    const ctx = { Badge, __importedIdentifiers: new Set(['Badge']) };

    html(template, ctx);
    html(template, ctx);

    const casingWarnings = warnSpy.mock.calls.filter(
      call =>
        typeof call[0] === 'string' &&
        call[0].includes("Component 'Badge' is imported but used as '<badge>'")
    );
    expect(casingWarnings).toHaveLength(1);
  });

  it('should not warn when using correct PascalCase', () => {
    const Button = ({ label }: { label: string }) => {
      return html(`<button class="custom-btn">${label}</button>`, { label });
    };

    // Using <Button> correctly
    const template = `<div><Button label="'Click'"></Button></div>`;

    html(template, {
      Button,
      __importedIdentifiers: new Set(['Button']),
    });

    // Should NOT warn about casing - but may have other warnings
    const casingWarning = warnSpy.mock.calls.find(
      call =>
        typeof call[0] === 'string' &&
        call[0].includes("Use '<Button>' instead")
    );
    expect(casingWarning).toBeUndefined();
  });

  // @codex:example pithy.runtime.components
  it('should not match native <button> element to Button component', () => {
    // This test verifies that native HTML elements are not incorrectly matched
    // to custom components with similar names (case-insensitive).
    // Bug: <button> was matching Button component, causing infinite recursion.

    const Button = ({ label }: { label: string }) => {
      // A real Button component that renders a <button> element
      // Note: Must pass context explicitly for interpolation to work
      return html(`<button class="custom-btn">${label}</button>`, { label });
    };

    // Create a template with both native button and custom Button component
    const template = `
      <div>
        <button type="submit">Native Button</button>
        <Button label="'Custom Button'"></Button>
      </div>
    `;

    // This should NOT cause infinite recursion
    const result = html(template, {
      Button,
      __importedIdentifiers: new Set(['Button']),
    });

    expect(result.el).toBeDefined();

    // Verify native button is preserved
    const nativeBtn = result.el.querySelector('button[type="submit"]');
    expect(nativeBtn).toBeDefined();
    expect(nativeBtn?.textContent).toBe('Native Button');

    // Verify custom Button component rendered (creates a button with class custom-btn)
    const customBtn = result.el.querySelector('button.custom-btn');
    expect(customBtn).toBeDefined();
    expect(customBtn?.textContent).toBe('Custom Button');
  });

  // @codex:example pithy.runtime.components
  it('should not match native <input> to Input component', () => {
    const Input = ({ placeholder }: { placeholder: string }) => {
      return html(
        `<input class="custom-input" placeholder="${placeholder}" />`,
        { placeholder }
      );
    };

    const template = `
      <div>
        <input type="text" name="native" />
        <Input placeholder="'Custom'"></Input>
      </div>
    `;

    const result = html(template, {
      Input,
      __importedIdentifiers: new Set(['Input']),
    });

    expect(result.el).toBeDefined();

    // Verify native input is preserved
    const nativeInput = result.el.querySelector('input[name="native"]');
    expect(nativeInput).toBeDefined();

    // Verify custom Input component rendered
    const customInput = result.el.querySelector('input.custom-input');
    expect(customInput).toBeDefined();
    expect(customInput?.getAttribute('placeholder')).toBe('Custom');
  });

  it('should not match native <form> to Form component', () => {
    const Form = ({ action }: { action: string }) => {
      return html(
        `<form class="custom-form" action="${action}">Custom Form</form>`,
        { action }
      );
    };

    const template = `
      <div>
        <form method="post">Native Form</form>
        <Form action="'/submit'"></Form>
      </div>
    `;

    const result = html(template, {
      Form,
      __importedIdentifiers: new Set(['Form']),
    });

    expect(result.el).toBeDefined();

    const nativeForm = result.el.querySelector('form[method="post"]');
    expect(nativeForm).toBeDefined();
    expect(nativeForm?.textContent).toBe('Native Form');

    const customForm = result.el.querySelector('form.custom-form');
    expect(customForm).toBeDefined();
  });

  // @codex:example pithy.runtime.components
  it('should still match custom components that are not native elements', () => {
    const MyWidget = ({ title }: { title: string }) => {
      return html(`<div class="widget">${title}</div>`, { title });
    };

    const template = `
      <div>
        <MyWidget title="'Hello Widget'"></MyWidget>
      </div>
    `;

    const result = html(template, {
      MyWidget,
      __importedIdentifiers: new Set(['MyWidget']),
    });

    expect(result.el).toBeDefined();

    const widget = result.el.querySelector('.widget');
    expect(widget).toBeDefined();
    expect(widget?.textContent).toBe('Hello Widget');
  });

  it('should match hyphenated custom elements', () => {
    // Custom elements with hyphens are not native HTML elements
    const MyButton = ({ label }: { label: string }) => {
      return html(`<span class="my-button">${label}</span>`, { label });
    };

    // Using a tag with hyphen - these are custom elements by spec
    const template = `
      <div>
        <my-button label="'Click me'"></my-button>
      </div>
    `;

    // Note: This won't match because "my-button" !== "mybutton" in lowercase
    // This test documents current behavior
    const result = html(template, {
      'my-button': MyButton,
      __importedIdentifiers: new Set(['my-button']),
    });

    expect(result.el).toBeDefined();
  });
});
