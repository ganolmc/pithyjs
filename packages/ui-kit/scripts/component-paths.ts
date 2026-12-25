/**
 * id → import path map (relative to packages/ui-kit/src/registry/).
 *
 * Build-only. Consumed by sync-registry.ts to generate components.ts.
 * Never imported at runtime — paths are baked into the generated file.
 *
 * Adding a new component: write its PIDL spec in pidl-catalog/specs/, write
 * the component code in ui-kit/src/, then add one line here. Run
 * `pnpm --filter @pithyjs/ui-kit sync-registry` to regenerate.
 */

export const COMPONENT_PATHS: Record<string, string> = {
  // Atoms — actions
  'ui.button': '../atoms/actions/button/Button',
  'ui.icon-group': '../atoms/actions/icon-group/IconGroup',
  'ui.segmented-control': '../atoms/actions/segmented-control/SegmentedControl',

  // Atoms — content
  'ui.text': '../atoms/content/text/Text',
  'ui.heading': '../atoms/content/heading/Heading',
  'ui.image': '../atoms/content/image/Image',
  'ui.icon': '../atoms/content/icon/Icon',
  'ui.badge': '../atoms/content/badge/Badge',
  'ui.stat': '../atoms/content/stat/Stat',
  'ui.callout': '../atoms/content/callout/Callout',
  'ui.prose': '../atoms/content/prose/Prose',
  'ui.tile': '../atoms/content/tile/Tile',
  'ui.action-tile': '../atoms/content/action-tile/ActionTile',
  'ui.code-block': '../atoms/content/code-block/CodeBlock',
  'ui.tabs': '../atoms/content/tabs/Tabs',

  // Atoms — data visualisation
  'ui.donut': '../atoms/data/donut/Donut',
  'ui.gauge': '../atoms/data/gauge/Gauge',
  'ui.bars': '../atoms/data/bars/Bars',
  'ui.stacked-bar': '../atoms/data/stacked-bar/StackedBar',
  'ui.line-area': '../atoms/data/line-area/LineArea',
  'ui.line': '../atoms/data/line/Line',
  'ui.metric-frame': '../atoms/data/metric-frame/MetricFrame',
  'ui.stat-tile': '../atoms/data/stat-tile/StatTile',
  'ui.source-status-list': '../atoms/data/source-status-list/SourceStatusList',

  // Forms (atoms + molecules)
  'ui.input': '../atoms/forms/input/Input',
  'ui.select': '../atoms/forms/select/Select',
  'ui.textarea': '../atoms/forms/textarea/Textarea',
  'ui.checkbox': '../atoms/forms/checkbox/Checkbox',
  'ui.checkbox-group': '../atoms/forms/checkbox/CheckboxGroup',
  'ui.radio': '../atoms/forms/radio/Radio',
  'ui.radio-group': '../atoms/forms/radio/RadioGroup',
  'ui.toggle': '../atoms/forms/toggle/Toggle',
  'ui.slider': '../atoms/forms/slider/Slider',
  'ui.file-picker': '../atoms/forms/file-picker/FilePicker',
  'ui.form-field': '../atoms/forms/form-field/FormField',
  'ui.search-input': '../atoms/forms/search-input/SearchInput',

  // Organisms — forms
  'ui.form': '../organisms/forms/Form',
  'ui.dynamic-form': '../organisms/forms/DynamicForm',
  'ui.subscribe-form': '../organisms/forms/SubscribeForm',

  // Organisms — content
  'ui.card': '../organisms/content/Card',
  'ui.accordion': '../organisms/content/Accordion',

  // Organisms — feedback
  'ui.modal': '../organisms/feedback/Modal',
  'ui.alert-dialog': '../organisms/feedback/AlertDialog',
  'ui.toast': '../organisms/feedback/Toast',

  // Organisms — navigation
  'ui.navbar': '../organisms/navigation/Navbar',
  'ui.docs-sidebar': '../organisms/navigation/DocsSidebar',
  'ui.side-nav': '../organisms/navigation/SideNav',
  'ui.table-of-contents': '../organisms/navigation/TableOfContents',
  'ui.command-palette': '../organisms/navigation/CommandPalette',

  // Layout
  'ui.stack': '../layout/Stack',
  'ui.grid': '../layout/Grid',
  'ui.grid-item': '../layout/GridItem',
  'ui.smart-container': '../layout/SmartContainer',
  'ui.page-section': '../layout/PageSection',

  // Sections
  'ui.hero-section': '../sections/hero/HeroSection',
  'ui.features-section': '../sections/features/FeaturesSection',
  'ui.cta-section': '../sections/cta/CTASection',
  'ui.contact-section': '../sections/contact/ContactSection',
  'ui.faq-section': '../sections/faq/FaqSection',
  'ui.footer-section': '../sections/footer/FooterSection',
};
