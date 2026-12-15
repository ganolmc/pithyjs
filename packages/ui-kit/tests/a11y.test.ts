// @vitest-environment jsdom
//
// jsdom is required instead of happy-dom because axe-core relies on
// Range, getComputedStyle, and other DOM APIs that happy-dom does not
// fully implement. See: https://github.com/nicolo-ribaudo/vitest-axe#environment
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { html } from '@pithyjs/core';
import { Button } from '../src/atoms/actions/button/Button';
import { Text } from '../src/atoms/content/text/Text';
import { Heading } from '../src/atoms/content/heading/Heading';
import { Image } from '../src/atoms/content/image/Image';
import { Icon } from '../src/atoms/content/icon/Icon';
import { Input } from '../src/atoms/forms/input/Input';
import { SearchInput } from '../src/atoms/forms/search-input/SearchInput';
import { Select } from '../src/atoms/forms/select/Select';
import type { SelectOption } from '../src/shared/select';
import { Textarea } from '../src/atoms/forms/textarea/Textarea';
import { Slider } from '../src/atoms/forms/slider/Slider';
import { Checkbox } from '../src/atoms/forms/checkbox/Checkbox';
import { CheckboxGroup } from '../src/atoms/forms/checkbox/CheckboxGroup';
import { Form } from '../src/organisms/forms/Form';
import {
  DynamicForm,
  type FormConfig,
} from '../src/organisms/forms/DynamicForm';
import { SubscribeForm } from '../src/organisms/forms/SubscribeForm';
import { Stack } from '../src/layout/Stack';
import { Grid } from '../src/layout/Grid';
import { GridItem } from '../src/layout/GridItem';
import { SmartContainer } from '../src/layout/SmartContainer';
import { PageSection } from '../src/layout/PageSection';
import { Navbar } from '../src/organisms/navigation/Navbar';
import { CommandPalette } from '../src/organisms/navigation/CommandPalette';
import { DocsSidebar } from '../src/organisms/navigation/DocsSidebar';
import { Card } from '../src/organisms/content/Card';
import { CodeBlock } from '../src/atoms/content/code-block/CodeBlock';
import type { PithyNode } from '@pithyjs/compiler';
import { expectNoA11yViolations } from './helpers/a11y';

/* ------------------------------------------------------------------ */
/*  Setup                                                              */
/* ------------------------------------------------------------------ */

let main: HTMLElement;
/** Destroy functions collected during a test — all called in afterEach */
let destroyers: Array<() => void>;

beforeEach(() => {
  document.body.innerHTML = '';
  destroyers = [];
  // PithyJS stores component context on globalThis during compilation —
  // no teardown API exists yet, so we reset manually between tests.
  (globalThis as any).__pithyComponentContext = undefined;
  (globalThis as any).__getComponentContext = undefined;
  // Wrap all test content in <main> to satisfy axe "region" rule
  main = document.createElement('main');
  document.body.appendChild(main);
});

afterEach(() => {
  destroyers.forEach(d => d());
  destroyers = [];
  document.body.innerHTML = '';
});

function mount(el: HTMLElement | DocumentFragment): void {
  main.appendChild(el);
}

/* ------------------------------------------------------------------ */
/*  A11y Tests                                                         */
/* ------------------------------------------------------------------ */

describe('A11y: Action Components', () => {
  // @codex:example pithy.ui-kit.button
  it('<Button> has no a11y violations', async () => {
    const { el, destroy } = Button({ variant: 'solid', color: 'primary' });
    destroyers.push(destroy);
    // Append a text node instead of setting textContent — textContent would
    // wipe the internal liveSpan (role="status") that Button uses for loading
    // announcements. appendChild preserves Button's child order (liveSpan first).
    (el as HTMLElement).appendChild(document.createTextNode('Click me'));
    mount(el);
    await expectNoA11yViolations(el);
  });

  it("<Button as='a' href> has no a11y violations", async () => {
    const { el, destroy } = Button({
      as: 'a',
      href: '/test',
      variant: 'outline',
    });
    destroyers.push(destroy);
    (el as HTMLElement).appendChild(document.createTextNode('Learn more'));
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Form Components', () => {
  // @codex:example pithy.ui-kit.input
  it('<Input> has no a11y violations', async () => {
    const { el, destroy } = Input({ label: 'Email address', type: 'email' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input> with error has no a11y violations', async () => {
    const { el, destroy } = Input({ label: 'Email', error: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input> disabled has no a11y violations', async () => {
    const { el, destroy } = Input({ label: 'Name', disabled: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input floatingLabel> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Email address',
      floatingLabel: true,
      type: 'email',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input clearable> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Search',
      clearable: true,
      value: 'test',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  // @codex:example pithy.ui-kit.slider
  it('<Slider> has no a11y violations', async () => {
    const { el, destroy } = Slider({
      label: 'Hue',
      max: 360,
      value: 250,
      showLabel: true,
      showValue: true,
      formatValue: v => `${v}°`,
      helperText: 'Primary hue',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input loading> has no a11y violations', async () => {
    const { el, destroy } = Input({ label: 'Username', loading: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input success> has no a11y violations', async () => {
    const { el, destroy } = Input({ label: 'Email', success: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input errorMessage> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Email',
      error: true,
      errorMessage: 'Please enter a valid email',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input helperText> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Email',
      helperText: 'We will never share your email',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input helperText + errorMessage> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Email',
      helperText: 'We will never share your email',
      error: true,
      errorMessage: 'Invalid email address',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Input password> has no a11y violations', async () => {
    const { el, destroy } = Input({
      label: 'Password',
      type: 'password',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Select Components', () => {
  const options: SelectOption[] = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
    { value: 'c', label: 'Charlie' },
  ];

  // @codex:example pithy.ui-kit.select
  it('<Select> has no a11y violations', async () => {
    const { el, destroy } = Select({ label: 'Country', options });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> with value has no a11y violations', async () => {
    const { el, destroy } = Select({ label: 'Country', options, value: 'a' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> with error has no a11y violations', async () => {
    const { el, destroy } = Select({ label: 'Country', options, error: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> with errorMessage has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      error: true,
      errorMessage: 'Please select a country',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> with helperText has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      helperText: 'Choose your nearest region',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> disabled has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      disabled: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> success has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      success: true,
      value: 'a',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> loading has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      loading: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> required has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      required: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Select> clearable has no a11y violations', async () => {
    const { el, destroy } = Select({
      label: 'Country',
      options,
      clearable: true,
      value: 'a',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Textarea', () => {
  // @codex:example pithy.ui-kit.textarea
  it('<Textarea> has no a11y violations', async () => {
    const { el, destroy } = Textarea({ label: 'Bio' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea> with error has no a11y violations', async () => {
    const { el, destroy } = Textarea({ label: 'Bio', error: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea> disabled has no a11y violations', async () => {
    const { el, destroy } = Textarea({ label: 'Bio', disabled: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea floatingLabel> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      floatingLabel: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea clearable> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      clearable: true,
      value: 'test',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea loading> has no a11y violations', async () => {
    const { el, destroy } = Textarea({ label: 'Bio', loading: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea success> has no a11y violations', async () => {
    const { el, destroy } = Textarea({ label: 'Bio', success: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea errorMessage> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      error: true,
      errorMessage: 'This field is required',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea helperText> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      helperText: 'Max 500 characters',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea helperText + errorMessage> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      helperText: 'Max 500 characters',
      error: true,
      errorMessage: 'This field is required',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea maxLength> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      maxLength: 500,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Textarea readonly> has no a11y violations', async () => {
    const { el, destroy } = Textarea({
      label: 'Bio',
      readonly: true,
      value: 'Read-only content',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Checkbox', () => {
  // @codex:example pithy.ui-kit.checkbox
  it('<Checkbox> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'Accept terms' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox checked> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'Subscribe', checked: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox indeterminate> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({
      label: 'Select all',
      indeterminate: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox disabled> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'Locked', disabled: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox required> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'I agree', required: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox error + errorMessage> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({
      label: 'Accept',
      error: true,
      errorMessage: 'You must accept the terms',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox helperText> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({
      label: 'Marketing',
      helperText: 'You can unsubscribe at any time',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox success> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'Verified', success: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox loading> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({ label: 'Saving', loading: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Checkbox readonly> has no a11y violations', async () => {
    const { el, destroy } = Checkbox({
      label: 'Locked choice',
      readonly: true,
      checked: true,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<CheckboxGroup> has no a11y violations', async () => {
    const { el, destroy } = CheckboxGroup({ label: 'Toppings' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<CheckboxGroup error> has no a11y violations', async () => {
    const { el, destroy } = CheckboxGroup({
      label: 'Toppings',
      error: true,
      errorMessage: 'Pick at least one',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Form Organisms', () => {
  // @codex:example pithy.ui-kit.form
  it('<Form> has no a11y violations', async () => {
    const { el, destroy } = Form({
      onSubmit: () => {},
      initialValues: { email: '' },
    });
    destroyers.push(destroy);
    // Add a labelled input so the form has content
    const label = document.createElement('label');
    label.textContent = 'Email';
    label.htmlFor = 'form-email';
    const input = document.createElement('input');
    input.id = 'form-email';
    input.name = 'email';
    input.type = 'email';
    el.appendChild(label);
    el.appendChild(input);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Form> with validation errors has no a11y violations', async () => {
    const { el, destroy, state } = Form({
      onSubmit: () => {},
      initialValues: { email: '' },
      validationRules: { email: [{ type: 'required', message: 'Required' }] },
    });
    destroyers.push(destroy);
    const label = document.createElement('label');
    label.textContent = 'Email';
    label.htmlFor = 'form-email';
    const input = document.createElement('input');
    input.id = 'form-email';
    input.name = 'email';
    input.type = 'email';
    input.setAttribute('aria-invalid', 'true');
    el.appendChild(label);
    el.appendChild(input);
    mount(el);
    state.validateAll();
    await expectNoA11yViolations(el);
  });

  // @codex:example pithy.ui-kit.dynamic-form
  it('<DynamicForm> has no a11y violations', async () => {
    const config: FormConfig = {
      fields: [
        { name: 'name', type: 'text', label: 'Name', required: true },
        { name: 'email', type: 'email', label: 'Email' },
      ],
      submitLabel: 'Send',
    };
    const { el, destroy } = DynamicForm({ config, onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<DynamicForm> with no destination has no a11y violations', async () => {
    const config: FormConfig = {
      fields: [
        { name: 'name', type: 'text', label: 'Name', required: true },
        {
          name: 'topic',
          type: 'select',
          label: 'Topic',
          options: [{ label: 'Sales', value: 'sales' }],
        },
        { name: 'msg', type: 'textarea', label: 'Message' },
      ],
    };
    const { el, destroy } = DynamicForm({ config });
    destroyers.push(destroy);
    mount(el);
    expect(el.querySelector('fieldset[disabled]')).not.toBeNull();
    await expectNoA11yViolations(el);
  });

  it('<DynamicForm> with textarea has no a11y violations', async () => {
    const config: FormConfig = {
      fields: [{ name: 'msg', type: 'textarea', label: 'Message' }],
    };
    const { el, destroy } = DynamicForm({ config, onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<DynamicForm> with checkbox and toggle has no a11y violations', async () => {
    const config: FormConfig = {
      fields: [
        { name: 'agree', type: 'checkbox', label: 'I agree' },
        { name: 'notify', type: 'toggle', label: 'Notifications' },
      ],
    };
    const { el, destroy } = DynamicForm({ config, onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<DynamicForm> with radio group has no a11y violations', async () => {
    const config: FormConfig = {
      fields: [
        {
          name: 'size',
          type: 'radio',
          label: 'Size',
          options: [
            { label: 'Small', value: 'sm' },
            { label: 'Large', value: 'lg' },
          ],
        },
      ],
    };
    const { el, destroy } = DynamicForm({ config, onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  // @codex:example pithy.ui-kit.subscribe-form
  it('<SubscribeForm> has no a11y violations', async () => {
    const { el, destroy } = SubscribeForm({ onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SubscribeForm> with disclaimer has no a11y violations', async () => {
    const { el, destroy } = SubscribeForm({
      onSubmit: () => {},
      disclaimer: 'No spam, unsubscribe anytime.',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SubscribeForm> with a validation error has no a11y violations', async () => {
    const { el, destroy } = SubscribeForm({ onSubmit: () => {} });
    destroyers.push(destroy);
    mount(el);
    el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Content Components', () => {
  // @codex:example pithy.ui-kit.text
  it('<Text> has no a11y violations', async () => {
    const result = html`
      <Text>Hello world</Text>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.heading
  it('<Heading> has no a11y violations', async () => {
    const result = html`
      <Heading level="1">Page Title</Heading>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.image
  it('<Image> has no a11y violations', async () => {
    const { el, destroy } = Image({
      src: '/test.jpg',
      alt: 'A test image',
      width: 200,
      height: 100,
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  // @codex:example pithy.ui-kit.icon
  it('<Icon> has no a11y violations (decorative)', async () => {
    const { el, destroy } = Icon({ name: 'check', decorative: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<Icon> has no a11y violations (informative)', async () => {
    const { el, destroy } = Icon({ name: 'check', label: 'Success' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Layout Components', () => {
  // @codex:example pithy.ui-kit.stack
  it('<Stack> has no a11y violations', async () => {
    const result = html`
      <Stack><div>Item 1</div><div>Item 2</div></Stack>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.grid
  it('<Grid> has no a11y violations', async () => {
    const result = html`
      <Grid columns="2"><div>Cell 1</div><div>Cell 2</div></Grid>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.grid-item
  it('<GridItem> has no a11y violations', async () => {
    const result = html`
      <Grid columns="2"><GridItem span="2"><div>Wide cell</div></GridItem></Grid>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.smart-container
  it('<SmartContainer> has no a11y violations', async () => {
    const result = html`
      <SmartContainer><div>Content</div></SmartContainer>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });

  // @codex:example pithy.ui-kit.page-section
  it('<PageSection> has no a11y violations', async () => {
    const result = html`
      <PageSection><div>Section content</div></PageSection>
    `;
    destroyers.push(result.destroy);
    mount(result.el);
    await expectNoA11yViolations(main);
  });
});

describe('A11y: Navigation Organisms', () => {
  // @codex:example pithy.ui-kit.navbar
  it('<Navbar> basic has no a11y violations', async () => {
    // Provide a #main-content target so the default skip-to-content link resolves.
    main.id = 'main-content';
    const { el, destroy } = Navbar({
      label: 'Primary',
      brand: 'Acme',
      items: [
        { label: 'Features', href: '/features' },
        { label: 'Pricing', href: '/pricing' },
        { label: 'Docs', href: '/docs' },
      ],
    });
    destroyers.push(destroy);
    // Navbar must live OUTSIDE <main> (nav is its own landmark); mount on body.
    document.body.insertBefore(el, main);
    await expectNoA11yViolations(document.body);
  });

  it('<Navbar> with logo image has no a11y violations', async () => {
    main.id = 'main-content';
    const { el, destroy } = Navbar({
      label: 'Primary',
      brandImageSrc: '/logo.svg',
      brandImageAlt: 'Acme Inc.',
      items: [{ label: 'Home', href: '/' }],
      sticky: true,
    });
    destroyers.push(destroy);
    document.body.insertBefore(el, main);
    await expectNoA11yViolations(document.body);
  });

  it('<Navbar> transparent over hero has no a11y violations', async () => {
    main.id = 'main-content';
    const { el, destroy } = Navbar({
      label: 'Primary',
      brand: 'Acme',
      items: [{ label: 'Home', href: '/' }],
      sticky: true,
      transparent: true,
    });
    destroyers.push(destroy);
    document.body.insertBefore(el, main);
    await expectNoA11yViolations(document.body);
  });

  it('<Navbar> mobile popover in its open state has no a11y violations', async () => {
    // jsdom doesn't lay out CSS container queries, so axe sees the full
    // DOM regardless of viewport width. We force the popover visible so
    // axe evaluates the menu subtree (it would otherwise skip a
    // [popover]:not(:popover-open) element as hidden).
    main.id = 'main-content';
    const { el, destroy } = Navbar({
      label: 'Primary',
      brand: 'Acme',
      items: [
        { label: 'Features', href: '/features' },
        { label: 'Pricing', href: '/pricing' },
        { label: 'Docs', href: '/docs' },
      ],
    });
    destroyers.push(destroy);
    document.body.insertBefore(el, main);
    const menu = el.querySelector<HTMLElement>('.ui-navbar-menu');
    if (menu) {
      try {
        // Native Popover API path (jsdom 22+).
        (menu as HTMLElement & { showPopover?: () => void }).showPopover?.();
      } catch {
        /* ignored */
      }
      // Fallback + reinforcement: drop the popover attribute so the UA
      // can't treat the element as hidden, and mirror the invoker state
      // the live Navbar would reflect.
      menu.removeAttribute('popover');
      const toggle = el.querySelector<HTMLButtonElement>('.ui-navbar-toggle');
      toggle?.setAttribute('aria-expanded', 'true');
    }
    await expectNoA11yViolations(document.body);
  });
});

describe('A11y: Content Organisms', () => {
  /**
   * Card projects its slots via the component context's __childAstNodes —
   * same mechanism as the unit tests. We build a minimal PithyNode tree
   * and seed the context so captureChildren() + extractSlot() produce the
   * slotted DOM axe evaluates.
   */
  let cardNodeCounter = 0;
  const nid = (p: string) => `${p}-${++cardNodeCounter}`;
  const elNode = (
    tagName: string,
    attrs: Record<string, string> = {},
    children: PithyNode[] = []
  ): PithyNode =>
    ({
      type: 'element',
      tagName,
      nodeId: nid(tagName),
      attrs,
      children,
    }) as PithyNode;
  const txt = (s: string): PithyNode => ({
    type: 'text',
    textContent: s,
    nodeId: nid('t'),
  });
  const slot = (
    name: string,
    tagName: string,
    children: PithyNode[] = []
  ): PithyNode => elNode(tagName, { 'data-slot': name }, children);

  function mountCard(
    props: Parameters<typeof Card>[0] = {},
    nodes: PithyNode[] = []
  ) {
    cardNodeCounter = 0;
    const prev = (globalThis as any).__pithyComponentContext;
    (globalThis as any).__pithyComponentContext = { __childAstNodes: nodes };
    try {
      const result = Card(props);
      destroyers.push(result.destroy);
      mount(result.el);
      return result;
    } finally {
      (globalThis as any).__pithyComponentContext = prev;
    }
  }

  // @codex:example pithy.ui-kit.card
  it('<Card> default variant has no a11y violations', async () => {
    mountCard({}, [
      slot('header', 'header', [elNode('h2', {}, [txt('Title')])]),
      elNode('p', {}, [txt('Body copy explaining the card.')]),
    ]);
    await expectNoA11yViolations(main);
  });

  it('<Card clickable href> has no a11y violations', async () => {
    mountCard({ clickable: true, href: '/post/hello', variant: 'elevated' }, [
      slot('header', 'header', [elNode('h3', {}, [txt('Hello post')])]),
      elNode('p', {}, [txt('Short excerpt.')]),
    ]);
    await expectNoA11yViolations(main);
  });

  it('<Card horizontal with media + footer> has no a11y violations', async () => {
    mountCard(
      { orientation: 'horizontal', clickable: true, href: '/result/42' },
      [
        // An img with alt — satisfies image-alt
        slot('media', 'div', [
          elNode('img', { src: '/thumb.jpg', alt: 'Thumbnail' }),
        ]),
        slot('header', 'header', [elNode('h3', {}, [txt('Result title')])]),
        elNode('p', {}, [txt('Match snippet.')]),
        slot('footer', 'footer', [txt('3 min read')]),
      ]
    );
    await expectNoA11yViolations(main);
  });

  it('<Card selected clickable> (aria-current) has no a11y violations', async () => {
    mountCard(
      {
        selected: true,
        clickable: true,
        href: '/pricing?plan=pro',
        variant: 'outlined',
      },
      [
        slot('header', 'header', [elNode('h3', {}, [txt('Pro plan')])]),
        elNode('p', {}, [txt('$19/month — everything you need.')]),
      ]
    );
    await expectNoA11yViolations(main);
  });

  it('<Card disabled clickable> has no a11y violations', async () => {
    mountCard({ disabled: true, clickable: true, href: '/disabled-card' }, [
      slot('header', 'header', [elNode('h3', {}, [txt('Disabled card')])]),
      elNode('p', {}, [txt('This card is disabled.')]),
    ]);
    await expectNoA11yViolations(main);
  });

  it('<Card mediaOverlay clickable> has no a11y violations', async () => {
    mountCard(
      {
        mediaOverlay: true,
        clickable: true,
        href: '/overlay',
        eyebrow: 'Gallery',
      },
      [
        slot('media', 'div', [
          elNode('img', { src: '/test.jpg', alt: 'Test image' }),
        ]),
        slot('header', 'header', [elNode('h3', {}, [txt('Overlay card')])]),
        elNode('p', {}, [txt('Caption over image.')]),
      ]
    );
    await expectNoA11yViolations(main);
  });

  it('<Card with eyebrow> has no a11y violations', async () => {
    mountCard({ eyebrow: 'Engineering', clickable: true, href: '/post' }, [
      slot('header', 'header', [elNode('h3', {}, [txt('Blog post')])]),
      elNode('p', {}, [txt('Post excerpt.')]),
    ]);
    await expectNoA11yViolations(main);
  });

  it('<Card data-interactive> (non-clickable with button) has no a11y violations', async () => {
    mountCard({}, [
      slot('header', 'header', [elNode('h3', {}, [txt('Feature card')])]),
      elNode('p', {}, [txt('Description text.')]),
      slot('footer', 'footer', [elNode('button', {}, [txt('Learn more')])]),
    ]);
    await expectNoA11yViolations(main);
  });
});

describe('A11y: CodeBlock', () => {
  // @codex:example pithy.ui-kit.code-block
  it('<CodeBlock> has no a11y violations', async () => {
    const { el, destroy } = CodeBlock({
      code: 'const x = 1;',
      lang: 'typescript',
      ariaLabel: 'TypeScript example',
    });
    destroyers.push(destroy);
    mount(el as HTMLElement);
    await expectNoA11yViolations(main);
  });

  it('<CodeBlock> with filename has no a11y violations', async () => {
    const { el, destroy } = CodeBlock({
      code: 'export default function App() {}',
      lang: 'typescript',
      filename: 'App.ts',
    });
    destroyers.push(destroy);
    mount(el as HTMLElement);
    await expectNoA11yViolations(main);
  });

  it('<CodeBlock> without copy buttons has no a11y violations', async () => {
    const { el, destroy } = CodeBlock({
      code: 'hello world',
      lang: 'text',
      showCopy: false,
      showCopyAsPrompt: false,
    });
    destroyers.push(destroy);
    mount(el as HTMLElement);
    await expectNoA11yViolations(main);
  });
});

describe('A11y: SearchInput', () => {
  // @codex:example pithy.ui-kit.search-input
  it('<SearchInput> has no a11y violations', async () => {
    const { el, destroy } = SearchInput({ placeholder: 'Search the docs' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SearchInput> with a shortcut hint has no a11y violations', async () => {
    const { el, destroy } = SearchInput({ shortcutHint: '\u2318K' });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SearchInput showLabel> has no a11y violations', async () => {
    const { el, destroy } = SearchInput({
      showLabel: true,
      label: 'Search articles',
      size: 'lg',
    });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SearchInput landmark=false> has no a11y violations', async () => {
    const { el, destroy } = SearchInput({ landmark: false });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('<SearchInput disabled> has no a11y violations', async () => {
    const { el, destroy } = SearchInput({ disabled: true });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });

  it('two landmarks with distinct names have no a11y violations', async () => {
    for (const label of ['Search the docs', 'Search the API']) {
      const { el, destroy } = SearchInput({ label });
      destroyers.push(destroy);
      mount(el);
    }
    // Scoped to <main> rather than one field: landmark-unique is a
    // relationship between siblings, so a single-element target cannot see it.
    await expectNoA11yViolations(main);
  });

  it('catches two landmarks sharing a name (landmark-unique)', async () => {
    for (let i = 0; i < 2; i++) {
      const { el, destroy } = SearchInput({ label: 'Search' });
      destroyers.push(destroy);
      mount(el);
    }
    const results = await axe(main);
    expect(results.violations.some(v => v.id === 'landmark-unique')).toBe(true);
  });
});

describe('A11y: CommandPalette', () => {
  // The palette portals its dialog to <body>, so the assertion target is the
  // dialog itself rather than the handle's (hidden) backdrop root.
  async function openPalette(
    props: Partial<Parameters<typeof CommandPalette>[0]> = {}
  ): Promise<HTMLElement> {
    const handle = CommandPalette({
      open: true,
      onClose: () => {},
      items: [
        { id: 'home', label: 'Go home', group: 'Navigate', href: '/' },
        {
          id: 'docs',
          label: 'Open docs',
          group: 'Navigate',
          description: 'Guides and reference',
          icon: 'search',
        },
        {
          id: 'reset',
          label: 'Reset settings',
          group: 'Actions',
          disabled: true,
        },
      ],
      ...props,
    });
    destroyers.push(handle.destroy);
    document.body.appendChild(handle.el);
    // Modal mounts inside a microtask.
    await Promise.resolve();
    await Promise.resolve();
    return document.querySelector('[role="dialog"]') as HTMLElement;
  }

  // @codex:example pithy.ui-kit.command-palette
  it('<CommandPalette> has no a11y violations', async () => {
    const dialog = await openPalette();
    await expectNoA11yViolations(dialog);
  });

  it('<CommandPalette> empty state has no a11y violations', async () => {
    const dialog = await openPalette();
    const field = dialog.querySelector('input') as HTMLInputElement;
    field.value = 'zzzzz';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await expectNoA11yViolations(dialog);
  });

  it('<CommandPalette> grouped listbox has no a11y violations', async () => {
    const dialog = await openPalette();
    const groups = dialog.querySelectorAll('[role="group"]');
    expect(groups).toHaveLength(2);
    await expectNoA11yViolations(dialog);
  });

  it('<CommandPalette> ungrouped items have no a11y violations', async () => {
    const dialog = await openPalette({
      items: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
      ],
    });
    await expectNoA11yViolations(dialog);
  });
});

describe('A11y: DocsSidebar', () => {
  const DOCS_TREE = [
    { label: 'Introduction', href: '/docs' },
    {
      label: 'Guides',
      items: [
        { label: 'Installation', href: '/docs/guides/install' },
        {
          label: 'Routing',
          href: '/docs/guides/routing',
          items: [
            { label: 'Loaders', href: '/docs/guides/routing/loaders' },
            { label: 'Guards', href: '/docs/guides/routing/guards' },
          ],
        },
      ],
    },
  ];

  /**
   * Audit the sidebar in the state a reader actually meets it: a nested tree
   * with a current page, one branch expanded and one collapsed. The default
   * empty render exercises none of the ARIA this component adds.
   *
   * The location is set and restored inside the test, because the active entry
   * is derived from `window.location.pathname` when no router is mounted, and
   * a leaked pathname would change what later files in this suite see.
   */
  // @codex:example pithy.ui-kit.docs-sidebar
  it('<DocsSidebar> nested + collapsed + active has no a11y violations', async () => {
    const previousPath = window.location.pathname;
    window.history.pushState({}, '', '/docs/guides/routing/loaders');
    try {
      const { el, destroy } = DocsSidebar({
        items: DOCS_TREE,
        title: 'Documentation',
        label: 'Documentation',
        storageKey: null,
      });
      destroyers.push(destroy);
      mount(el);

      // Exactly the state the ARIA has to survive: one current link, one
      // expanded ancestor chain, one collapsed (and therefore hidden) subtree.
      const current = el.querySelectorAll('a[aria-current="page"]');
      expect(current).toHaveLength(1);

      const collapsible = el.querySelector(
        'button[aria-label="Routing submenu"]'
      ) as HTMLButtonElement;
      collapsible.click();
      expect(collapsible.getAttribute('aria-expanded')).toBe('false');

      await expectNoA11yViolations(el);
    } finally {
      window.history.pushState({}, '', previousPath);
    }
  });

  it('<DocsSidebar> empty state has no a11y violations', async () => {
    const { el, destroy } = DocsSidebar({ items: [], storageKey: null });
    destroyers.push(destroy);
    mount(el);
    await expectNoA11yViolations(el);
  });
});

describe('A11y: Infrastructure Validation', () => {
  it('catches a known violation (img without alt)', async () => {
    const img = document.createElement('img');
    img.src = '/test.jpg';
    mount(img);
    const results = await axe(img);
    expect(results.violations.length).toBeGreaterThan(0);
    expect(results.violations.some(v => v.id === 'image-alt')).toBe(true);
  });
});
