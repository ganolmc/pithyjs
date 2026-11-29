/** @codex { "id": "pithy.skills-pack.clusters", "title": "Skills Pack Clusters", "category": "feature", "risk": "low" } */

/** @codexApi {"parent":"pithy.skills-pack.clusters","name":"ApiRef","stability":"experimental","signature":"interface ApiRef { entry: string; name: string; from: string; group: string; on?: { cls: string; as: string }; pidl?: string }"} */
/**
 * One API a skill lists. Its signature, summary and stability are read from
 * Codex (`entry` + `name`); `from` is the import specifier an app uses.
 */
export interface ApiRef {
  entry: string;
  name: string;
  from: string;
  group: string;
  /** A method: the exported class it belongs to, and the variable shown. */
  on?: { cls: string; as: string };
  /** The PIDL spec whose props are listed under the API. */
  pidl?: string;
}

/** @codexApi {"parent":"pithy.skills-pack.clusters","name":"TokenFamily","stability":"experimental","signature":"interface TokenFamily { label: string; prefix: string; exclude?: string }"} */
/** A group of design tokens: every name starting with `prefix`, minus `exclude`. */
export interface TokenFamily {
  label: string;
  prefix: string;
  /** Regex source; matching names are counted but not shown. */
  exclude?: string;
}

/** @codexApi {"parent":"pithy.skills-pack.clusters","name":"SkillDef","stability":"experimental","signature":"interface SkillDef"} */
/** Everything that defines one generated skill, apart from its curated knowledge. */
export interface SkillDef {
  name: string;
  /** `knowledge/<file>.json`. */
  knowledge: string;
  title: string;
  description: string;
  intro: string;
  apis: ApiRef[];
  /** Codex examples by entry id and test name, in display order. */
  examples: Array<{ entry: string; name: string }>;
  tokenFamilies?: TokenFamily[];
}

const NOT_FOR =
  'Do NOT use for: React, Vue, Svelte, Angular, Solid or Preact code, or for projects that do not depend on @pithyjs packages.';

const S = '@pithyjs/signals';
const R = '@pithyjs/router';
const C = '@pithyjs/core';
const V = '@pithyjs/vite-plugin';
const U = '@pithyjs/ui-kit';
const D = '@pithyjs/design-system';

const sig = (name: string): ApiRef => ({
  entry: 'pithy.feature.signals',
  name,
  from: S,
  group: 'Primitives',
});

const routerMethod = (name: string): ApiRef => ({
  entry: 'pithy.router.core',
  name,
  from: R,
  group: 'The router instance',
  on: { cls: 'Router', as: 'router' },
});

const kit = (entry: string, name: string, group: string): ApiRef => ({
  entry: `pithy.ui-kit.${entry}`,
  name,
  from: U,
  group,
  pidl: name,
});

/** @codexApi {"parent":"pithy.skills-pack.clusters","name":"SKILLS","stability":"experimental","signature":"readonly SkillDef[]"} */
/** The five public skills, in pack order. */
export const SKILLS: readonly SkillDef[] = [
  {
    name: 'pithy-signals',
    knowledge: 'signals',
    title: 'PithyJS signals',
    description: `Explains the reactive model of @pithyjs/signals for app authors: when reads are tracked, when effects run, and what does not notify. Use when writing or debugging code that calls signal(), computed(), effect(), batch(), untrack(), onCleanup(), createRoot() or isSignal(), or when a PithyJS view does not update after a write. ${NOT_FOR}`,
    intro:
      'Signals are getter functions: `count()` reads, `count.set(v)` writes. Components never re-render; only the DOM bound to a signal updates.',
    apis: [
      sig('signal'),
      sig('computed'),
      sig('effect'),
      sig('batch'),
      sig('untrack'),
      sig('onCleanup'),
      sig('createRoot'),
      sig('isSignal'),
    ],
    examples: [
      'creates a reactive signal with initial value',
      'supports functional updates via .set()',
      'derives a value from other signals',
      'defers effect execution until batch completes',
      'runs cleanup on disposal',
    ].map(name => ({ entry: 'pithy.feature.signals', name })),
  },
  {
    name: 'pithy-router',
    knowledge: 'router',
    title: 'PithyJS router',
    description: `Explains file-based routing in @pithyjs/router for app authors: route file names, guards, loaders, layouts and navigation. Use when adding routes, page.ts, layout.ts, loader.ts or config.ts files, writing a GuardFunction or LoaderFunction, or calling createRouter(), router.navigate(), router.mount(), router.params() or router.loaderData(). ${NOT_FOR}`,
    intro:
      'Routes are files under `src/routes/`, collected by the `pithyRouter()` Vite plugin into `virtual:pithy/routes.gen`. A navigation runs guards, then writes history, then runs loaders, then mounts.',
    apis: [
      {
        entry: 'pithy.router.core',
        name: 'createRouter',
        from: R,
        group: 'Setup',
      },
      {
        entry: 'pithy.runtime.bootstrap',
        name: 'bootstrap',
        from: C,
        group: 'Setup',
      },
      {
        entry: 'pithy.vite-plugin-router',
        name: 'pithyRouter',
        from: V,
        group: 'Setup',
      },
      routerMethod('navigate'),
      routerMethod('mount'),
      routerMethod('path'),
      routerMethod('params'),
      routerMethod('query'),
      routerMethod('loaderData'),
      routerMethod('state'),
      routerMethod('back'),
      routerMethod('forward'),
      routerMethod('dispose'),
      {
        entry: 'pithy.router.directive-binding',
        name: 'getGlobalRouter',
        from: R,
        group: 'Helpers',
      },
      {
        entry: 'pithy.router.core.params',
        name: 'parseQueryParams',
        from: R,
        group: 'Helpers',
      },
      {
        entry: 'pithy.router.core.params',
        name: 'stringifyQueryParams',
        from: R,
        group: 'Helpers',
      },
      {
        entry: 'pithy.router.view-transitions',
        name: 'supportsViewTransitions',
        from: R,
        group: 'Helpers',
      },
    ],
    examples: [],
  },
  {
    name: 'pithy-directives',
    knowledge: 'directives',
    title: 'PithyJS templates and directives',
    description: `Explains PithyJS html templates for app authors: {{ }} interpolation, [attr] bindings, @click events and the @if, @else, @for, @switch, @case, @bind, @ref, @defer and @routerLink directives. Use when writing an html\`\` template, a .pithy component, a list with @for, or lazy loading with lazy() and @defer. ${NOT_FOR}`,
    intro:
      'A template is HTML with `{{ expr }}` text, `[attr]="expr"` bindings, `@event="expr"` handlers and `@directive` attributes. Expressions are JavaScript evaluated against the component\'s scope.',
    apis: [
      {
        entry: 'pithy.runtime.html',
        name: 'html',
        from: C,
        group: 'Templates',
      },
      {
        entry: 'pithy.runtime.onDestroy',
        name: 'onDestroy',
        from: C,
        group: 'Templates',
      },
      { entry: 'pithy.feature.refs', name: 'ref', from: C, group: 'Templates' },
      {
        entry: 'pithy.compiler.html-parser',
        name: 'loadJITCompiler',
        from: `${C}/compile/parseHtml`,
        group: 'Templates',
      },
      {
        entry: 'pithy.core.lazy',
        name: 'lazy',
        from: C,
        group: 'Lazy loading',
      },
      {
        entry: 'pithy.core.lazy',
        name: 'preloadLazy',
        from: C,
        group: 'Lazy loading',
      },
      {
        entry: 'pithy.core.resource',
        name: 'createResource',
        from: C,
        group: 'Async state',
      },
      {
        entry: 'pithy.core.resource.action',
        name: 'createAction',
        from: C,
        group: 'Async state',
      },
      {
        entry: 'pithy.vite.plugin',
        name: 'pithyPlugin',
        from: V,
        group: 'Build',
      },
      {
        entry: 'pithy.vite.html-transform-plugin',
        name: 'htmlTransformPlugin',
        from: V,
        group: 'Build',
      },
    ],
    examples: [],
  },
  {
    name: 'pithy-ui-kit',
    knowledge: 'ui-kit',
    title: 'PithyJS UI kit',
    description: `Explains how app authors compose pages from @pithyjs/ui-kit components and pass their props correctly. Use when writing <Button>, <Text>, <Heading>, <Badge>, <Stack>, <Grid>, <Input>, <FormField>, <Select>, <Show>, <For>, <NavLink> or <Navbar> in an html template, or when a ui-kit prop is ignored, throws a ReferenceError or renders the wrong thing. ${NOT_FOR} Not for Tailwind, shadcn or other component libraries.`,
    intro:
      'Import components by name from `@pithyjs/ui-kit` and write them as self-closing or wrapping PascalCase tags in an `html` template. Every attribute on a component tag except `class`, `slot` and `data-*` is a JavaScript expression.',
    apis: [
      kit('button', 'Button', 'Actions and text'),
      kit('text', 'Text', 'Actions and text'),
      kit('heading', 'Heading', 'Actions and text'),
      kit('badge', 'Badge', 'Actions and text'),
      kit('icon', 'Icon', 'Actions and text'),
      kit('stack', 'Stack', 'Layout'),
      kit('grid', 'Grid', 'Layout'),
      kit('page-section', 'PageSection', 'Layout'),
      kit('form-field', 'FormField', 'Forms'),
      kit('input', 'Input', 'Forms'),
      kit('select', 'Select', 'Forms'),
      kit('checkbox', 'Checkbox', 'Forms'),
      kit('toggle', 'Toggle', 'Forms'),
      kit('textarea', 'Textarea', 'Forms'),
      { entry: 'pithy.ui-kit.show', name: 'Show', from: U, group: 'Structure' },
      { entry: 'pithy.ui-kit.for', name: 'For', from: U, group: 'Structure' },
      {
        entry: 'pithy.ui-kit.nav-link',
        name: 'NavLink',
        from: U,
        group: 'Structure',
      },
      kit('navbar', 'Navbar', 'Structure'),
      kit('card', 'Card', 'Structure'),
      {
        entry: 'pithy.ui-kit.icon-registry',
        name: 'registerIconSprite',
        from: `${U}/icons`,
        group: 'Setup',
      },
    ],
    examples: [],
  },
  {
    name: 'pithy-design-tokens',
    knowledge: 'design-tokens',
    title: 'PithyJS design tokens',
    description: `Explains the @pithyjs/design-system CSS custom properties and styling rules for app authors: which --color-*, --space-*, --font-size-*, --radius-*, --shadow-*, --motion-* and --z-* tokens exist, logical properties, and the a11y SCSS mixins. Use when writing CSS or SCSS for a PithyJS app, picking a token, or calling initTheme(), setColor() or toggleMode(). ${NOT_FOR} Not for Tailwind or Bootstrap utilities.`,
    intro:
      'Style with design tokens (`var(--color-primary)`), never raw colors, pixel sizes or font names, so themes and dark mode apply everywhere. Every token named in this file exists; check any other name before you use it.',
    apis: [
      {
        entry: 'pithy.design-system.colors.theme-manager',
        name: 'initTheme',
        from: `${D}/colors`,
        group: 'Theme',
      },
      {
        entry: 'pithy.design-system.colors.theme-manager',
        name: 'getThemeManager',
        from: `${D}/colors`,
        group: 'Theme',
      },
      ...['toggleMode', 'setMode', 'getMode'].map(
        (name): ApiRef => ({
          entry: 'pithy.design-system.colors.theme-manager',
          name,
          from: `${D}/colors`,
          group: 'Theme',
          on: { cls: 'ThemeManager', as: 'theme' },
        })
      ),
      ...['setColor', 'getColor'].map(
        (name): ApiRef => ({
          entry: 'pithy.design-system.colors.theme-manager',
          name,
          from: `${D}/colors`,
          group: 'Theme',
        })
      ),
      {
        entry: 'pithy.vite-plugin-design-system',
        name: 'designSystemPlugin',
        from: V,
        group: 'Build',
      },
    ],
    examples: [],
    tokenFamilies: [
      {
        label: 'Color',
        prefix: '--color-',
        exclude:
          '-(c|h|l|rgb|hover|active|selected|disabled)$|^--color-(on|categorical)-',
      },
      {
        label: 'Text on a color role',
        prefix: '--color-on-',
        exclude: '-(c|h|l|rgb)$',
      },
      {
        label: 'Primary color states',
        prefix: '--color-primary-',
        exclude: '-(c|h|l|rgb)$',
      },
      {
        label: 'Chart colors',
        prefix: '--color-categorical-',
        exclude: '-(c|h|l|rgb)$',
      },
      {
        label: 'Spacing',
        prefix: '--space-',
        exclude: '-(base|fluid|max|min|ratio)$',
      },
      { label: 'Control sizing', prefix: '--control-' },
      { label: 'Font size', prefix: '--font-size-' },
      { label: 'Font weight', prefix: '--font-weight-' },
      { label: 'Font family', prefix: '--font-family-' },
      { label: 'Line height', prefix: '--line-height-' },
      {
        label: 'Radius',
        prefix: '--radius-',
        exclude: '-(base|max|scale-factor)$',
      },
      { label: 'Shadow', prefix: '--shadow-', exclude: '-(base|ratio)' },
      { label: 'Border width', prefix: '--border-width-' },
      { label: 'Motion duration', prefix: '--motion-duration-' },
      { label: 'Motion easing', prefix: '--motion-easing-' },
      { label: 'Motion transition', prefix: '--motion-transition-' },
      { label: 'Stacking', prefix: '--z-' },
      { label: 'Focus ring', prefix: '--focus-ring-' },
      {
        label: 'State opacity',
        prefix: '--state-',
        exclude: '-(multiplier|delta)$',
      },
      { label: 'Icon size', prefix: '--icon-size-' },
    ],
  },
];
