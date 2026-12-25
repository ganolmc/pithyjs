// Structural components
export { For, type ForProps } from './structural/For';
export { Show, type ShowProps } from './structural/Show';
export { NavLink, type NavLinkProps } from './structural/NavLink';
export { Lazy, type LazyProps } from './structural/Lazy';
export {
  ErrorBoundary,
  type ErrorBoundaryProps,
} from './structural/ErrorBoundary';

// Layout components
export { Stack, type StackProps } from './layout/Stack';
export { Grid, type GridProps, type ResponsiveColumns } from './layout/Grid';
export { GridItem, type GridItemProps } from './layout/GridItem';
export {
  SmartContainer,
  type SmartContainerProps,
} from './layout/SmartContainer';
export { PageSection, type PageSectionProps } from './layout/PageSection';

// Action components
export { Button, type ButtonProps } from './atoms/actions/button/Button';
export {
  SegmentedControl,
  type SegmentedControlProps,
  type SegmentedItem,
} from './atoms/actions/segmented-control/SegmentedControl';
export {
  IconGroup,
  type IconGroupProps,
  type IconGroupItem,
} from './atoms/actions/icon-group/IconGroup';
export {
  IconButton,
  type IconButtonProps,
} from './atoms/actions/icon-button/IconButton';
export {
  Tooltip,
  resetTooltipIdCounter,
  type TooltipProps,
} from './atoms/feedback/tooltip/Tooltip';

// Form components
export type { FormControlBaseProps } from './shared/types';
export { Input, type InputProps } from './atoms/forms/input/Input';
export { Select, type SelectProps } from './atoms/forms/select/Select';
export type { SelectOption } from './shared/select';
export { Textarea, type TextareaProps } from './atoms/forms/textarea/Textarea';
export { Checkbox, type CheckboxProps } from './atoms/forms/checkbox/Checkbox';
export {
  CheckboxGroup,
  type CheckboxGroupProps,
} from './atoms/forms/checkbox/CheckboxGroup';
export { Radio, type RadioProps } from './atoms/forms/radio/Radio';
export {
  RadioGroup,
  type RadioGroupProps,
} from './atoms/forms/radio/RadioGroup';
export { Toggle, type ToggleProps } from './atoms/forms/toggle/Toggle';
export { Slider, type SliderProps } from './atoms/forms/slider/Slider';
export {
  FilePicker,
  type FilePickerFailure,
  type FilePickerProps,
} from './atoms/forms/file-picker/FilePicker';
export {
  FormField,
  type FormFieldProps,
} from './atoms/forms/form-field/FormField';
export {
  SearchInput,
  type SearchInputProps,
  type SearchInputHandle,
} from './atoms/forms/search-input/SearchInput';

// Form organisms
export {
  createFormState,
  type FormState,
  type FormStateOptions,
  type ValidateOn,
} from './organisms/forms/form-state';
export {
  checkRule,
  validateField,
  type ValidationRule,
} from './organisms/forms/validation';
export { Form, type FormProps, type FormResult } from './organisms/forms/Form';
export {
  DynamicForm,
  defaultFormFields,
  type DynamicFormProps,
  type FormConfig,
  type FieldConfig,
} from './organisms/forms/DynamicForm';
export {
  SubscribeForm,
  type SubscribeFormProps,
  type SubscribeFormResult,
  type SubscribeFormState,
} from './organisms/forms/SubscribeForm';

// Navigation organisms
export {
  Navbar,
  type NavbarProps,
  type NavbarItem,
} from './organisms/navigation/Navbar';
export {
  DocsSidebar,
  DEFAULT_DOCS_SIDEBAR_LABEL,
  DEFAULT_DOCS_SIDEBAR_STORAGE_KEY,
  type DocsSidebarProps,
  type DocsSidebarItem,
} from './organisms/navigation/DocsSidebar';
export {
  SideNav,
  DEFAULT_SIDE_NAV_STORAGE_KEY,
  type SideNavProps,
  type SideNavItem,
} from './organisms/navigation/SideNav';
export {
  TableOfContents,
  DEFAULT_TOC_CONTAINER,
  DEFAULT_TOC_LABEL,
  type TableOfContentsProps,
  type TableOfContentsContainer,
} from './organisms/navigation/TableOfContents';
export {
  CommandPalette,
  defaultCommandFilter,
  type CommandPaletteProps,
  type CommandPaletteItem,
  type CommandPaletteHandle,
} from './organisms/navigation/CommandPalette';

// Feedback organisms
export { Modal, type ModalProps } from './organisms/feedback/Modal';
export { Popover, type PopoverProps } from './organisms/feedback/Popover';
export {
  AlertDialog,
  type AlertDialogProps,
  type AlertTone,
} from './organisms/feedback/AlertDialog';
export {
  Toast,
  toast,
  createToaster,
  type Toaster,
  type ToastOptions,
  type ToastSugarOptions,
  type ToastAction,
  type ToastVariant,
} from './organisms/feedback/Toast';

// Content organisms
export { Card, type CardProps } from './organisms/content/Card';
export {
  Accordion,
  type AccordionProps,
  type AccordionItem,
  type AccordionMode,
} from './organisms/content/Accordion';
export {
  CARD_VARIANTS,
  CARD_PADDINGS,
  CARD_RADII,
  CARD_MEDIA_ASPECTS,
  type CardVariant,
  type CardPadding,
  type CardRadius,
  type CardMediaAspect,
} from './shared/card';

// Content components
export { Badge, type BadgeProps } from './atoms/content/badge/Badge';
export {
  Stat,
  STAT_ALIGNS,
  type StatProps,
  type StatAlign,
} from './atoms/content/stat/Stat';
export {
  Callout,
  type CalloutProps,
  type CalloutTone,
  type DeprecatedCalloutTone,
  type CalloutSize,
  type CalloutContent,
} from './atoms/content/callout/Callout';
export {
  Prose,
  PROSE_SIZES,
  PROSE_ELEMENTS,
  type ProseProps,
  type ProseSize,
  type ProseElement,
  type ProseContent,
} from './atoms/content/prose/Prose';
export { Text, type TextProps } from './atoms/content/text/Text';
export { Heading, type HeadingProps } from './atoms/content/heading/Heading';
export {
  Image,
  type ImageProps,
  type ImageSource,
} from './atoms/content/image/Image';
export { Icon, type IconProps } from './atoms/content/icon/Icon';
export { Tile, type TileProps } from './atoms/content/tile/Tile';
export {
  ActionTile,
  type ActionTileProps,
} from './atoms/content/action-tile/ActionTile';
export {
  CodeBlock,
  type CodeBlockProps,
} from './atoms/content/code-block/CodeBlock';
export {
  Tabs,
  resetTabsIdCounter,
  type TabsProps,
  type TabItem,
  type TabContent,
} from './atoms/content/tabs/Tabs';

// Data visualisation components
export {
  Donut,
  type DonutProps,
  type DonutSegment,
} from './atoms/data/donut/Donut';
export { Gauge, type GaugeProps } from './atoms/data/gauge/Gauge';
export { Bars, type BarsProps, type BarDatum } from './atoms/data/bars/Bars';
export {
  StackedBar,
  type StackedBarProps,
  type StackedBarSegment,
} from './atoms/data/stacked-bar/StackedBar';
export { LineArea, type LineAreaProps } from './atoms/data/line-area/LineArea';
export { Line, type LineProps, type LineSeries } from './atoms/data/line/Line';
export {
  MetricFrame,
  METRIC_STATES,
  type MetricFrameProps,
  type MetricMessages,
  type MetricState,
} from './atoms/data/metric-frame/MetricFrame';
export {
  StatTile,
  DELTA_TONES,
  type DeltaTone,
  type StatTileDelta,
  type StatTileProps,
} from './atoms/data/stat-tile/StatTile';

export {
  SourceStatusList,
  SOURCE_STATUSES,
  type SourceStatus,
  type SourceStatusKind,
  type SourceStatusListProps,
} from './atoms/data/source-status-list/SourceStatusList';
export {
  buildAxisRow,
  buildValueAxis,
  createGridRules,
  seriesRange,
  type ChartGridRules,
  type ChartAxisRow,
  type ChartValueAxis,
} from './atoms/data/chart/axis';
export {
  CHART_SIZES,
  type ChartSize,
  type ChartReactive,
  type ChartBaseProps,
} from './atoms/data/chart/types';
export {
  CHART_COLORS,
  isChartColor,
  resolveSeriesColor,
  type ChartColor,
} from './atoms/data/chart/colors';
export {
  wireChartEmphasis,
  type ChartEmphasis,
  type ChartEmphasisOptions,
} from './atoms/data/chart/emphasis';
export {
  CHART_LEGEND_PLACEMENTS,
  createChartLegend,
  type ChartLegend,
  type ChartLegendEntry,
  type ChartLegendOptions,
  type ChartLegendPlacement,
} from './atoms/data/chart/legend';
export {
  CHART_STATUSES,
  DEFAULT_CHART_MESSAGES,
  resolveChartStatus,
  applyChartState,
  createChartStatusRegion,
  type ChartStatus,
  type ChartStateMessages,
  type ChartStateReaders,
  type ChartStateElements,
} from './atoms/data/chart/state';
export {
  createChartTable,
  createChartTableBody,
  createChartTableFoot,
  wrapChartTable,
  formatChartNumber,
  formatChartPercent,
  type ChartTableRow,
  type ChartTableSpec,
} from './atoms/data/chart/a11y-table';
export {
  CHART_UNITS,
  chartAxisScale,
  chartUnitScale,
  formatChartValue,
  isChartFormat,
  type ChartFormat,
  type ChartUnit,
  type ChartUnitScale,
  type FormatChartValueOptions,
} from './atoms/data/chart/format';
export {
  createChartInspector,
  type ChartInspector,
  type ChartInspectorOptions,
  type ChartInspection,
  type ChartInspectRow,
} from './atoms/data/chart/inspector';
export {
  // Named for what it does to a NUMBER: bare `clamp` on a package's root
  // export is a very generic word to claim, and it collides in a reader's head
  // with CSS `clamp()`, which this is not.
  clampNumber,
  isPlottable,
  circleCircumference,
  semicircleLength,
  semicirclePath,
  donutGeometry,
  gaugeGeometry,
  barsGeometry,
  stackedBarGeometry,
  formatBarWidth,
  MIN_VISIBLE_ARC_LENGTH,
  MIN_VISIBLE_BAR_PERCENT,
  DONUT_VIEWBOX_SIZE,
  DONUT_CENTER,
  DONUT_RADIUS,
  DONUT_STROKE_WIDTH,
  GAUGE_VIEWBOX_WIDTH,
  GAUGE_VIEWBOX_HEIGHT,
  GAUGE_CENTER_X,
  GAUGE_CENTER_Y,
  GAUGE_RADIUS,
  GAUGE_STROKE_WIDTH,
  type DonutArc,
  type DonutGeometry,
  type DonutGeometryOptions,
  type GaugeGeometry,
  type GaugeGeometryOptions,
  type BarMark,
  type BarsGeometry,
  type BarsGeometryOptions,
  type StackedSegment,
  type StackedBarGeometry,
  type StackedBarGeometryOptions,
  pointSeriesGeometry,
  isPlottablePoint,
  axisLabelVisibility,
  LINE_AREA_VIEWBOX_WIDTH,
  LINE_AREA_PLOT_HEIGHT,
  LINE_VIEWBOX_WIDTH,
  LINE_PLOT_HEIGHT,
  LINE_AREA_HEADROOM,
  LINE_HEADROOM,
  LINE_AREA_GRID_FRACTIONS,
  LINE_GRID_FRACTIONS,
  VALUE_AXIS_TARGET_TICKS,
  LINE_STROKE_WIDTH,
  LINE_GRID_STROKE_WIDTH,
  LINE_AREA_DOT_RADIUS,
  LINE_DOT_RADIUS,
  AXIS_THINNING_THRESHOLD,
  type PointMark,
  type PointSeriesMarks,
  type PointSeriesGeometry,
  type PointSeriesGeometryOptions,
} from './atoms/data/chart/geometry';

export {
  niceTicks,
  type AxisTick,
  type NiceTicksOptions,
} from './atoms/data/chart/ticks';

// Shared
export {
  readReactive,
  hasReactive,
  bindReactive,
  guardClick,
  type Reactive,
  type ReactiveText,
} from './shared/clickable';
export { FOCUSABLE_SELECTOR, getFirstFocusable } from './shared/focusable';
export { debounce, type Debounced } from './shared/debounce';
export {
  TONES,
  TONE_COLOR,
  TONE_ICON,
  TONE_LABEL,
  TONE_ALIASES,
  resolveTone,
  type Tone,
  type ResolveToneOptions,
} from './shared/feedback-tone';

// Section templates
export {
  HeroSection,
  type HeroSectionProps,
} from './sections/hero/HeroSection';
export {
  FeaturesSection,
  type FeaturesSectionProps,
  type FeatureItem,
  type FeaturesVariant,
} from './sections/features/FeaturesSection';
export { CTASection, type CTASectionProps } from './sections/cta/CTASection';
export {
  ContactSection,
  type ContactSectionProps,
  type ContactInfo,
} from './sections/contact/ContactSection';
export {
  FaqSection,
  type FaqSectionProps,
  type FaqItem,
} from './sections/faq/FaqSection';
export {
  FooterSection,
  type FooterSectionProps,
  type FooterLinkGroup,
} from './sections/footer/FooterSection';
export {
  observeEntrance,
  ENTRANCE_CLASSES,
  type ObserveEntranceOptions,
} from './sections/entrance';
export { resetSectionIdCounter } from './shared/section';
export {
  setEntranceConfig,
  getEntranceConfig,
  type EntrancePreset,
  type EntranceConfig,
} from './shared/entrance-config';

// Animation
export { animateIn } from './animation/animate-in';
