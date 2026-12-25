/** @codex { "id": "pithy.pidl-catalog", "title": "PIDL Catalog", "category": "feature" } */

/**
 * @pithyjs/pidl-catalog — full PIDL specs, for tooling and servers.
 */

// Atoms — actions
import button from '../specs/atoms/actions/button.pidl.json';
import iconGroup from '../specs/atoms/actions/icon-group.pidl.json';
import segmentedControl from '../specs/atoms/actions/segmented-control.pidl.json';

// Atoms — content
import badge from '../specs/atoms/content/badge.pidl.json';
import heading from '../specs/atoms/content/heading.pidl.json';
import icon from '../specs/atoms/content/icon.pidl.json';
import image from '../specs/atoms/content/image.pidl.json';
import text from '../specs/atoms/content/text.pidl.json';
import stat from '../specs/atoms/content/stat.pidl.json';
import tile from '../specs/atoms/content/tile.pidl.json';
import actionTile from '../specs/atoms/content/action-tile.pidl.json';
import codeBlock from '../specs/atoms/content/code-block.pidl.json';
import callout from '../specs/atoms/content/callout.pidl.json';
import prose from '../specs/atoms/content/prose.pidl.json';
import tabs from '../specs/atoms/content/tabs.pidl.json';

// Atoms — data
import bars from '../specs/atoms/data/bars.pidl.json';
import donut from '../specs/atoms/data/donut.pidl.json';
import gauge from '../specs/atoms/data/gauge.pidl.json';
import line from '../specs/atoms/data/line.pidl.json';
import lineArea from '../specs/atoms/data/line-area.pidl.json';
import metricFrame from '../specs/atoms/data/metric-frame.pidl.json';
import stackedBar from '../specs/atoms/data/stacked-bar.pidl.json';
import sourceStatusList from '../specs/atoms/data/source-status-list.pidl.json';
import statTile from '../specs/atoms/data/stat-tile.pidl.json';

// Atoms — forms
import checkbox from '../specs/atoms/forms/checkbox.pidl.json';
import checkboxGroup from '../specs/atoms/forms/checkbox-group.pidl.json';
import filePicker from '../specs/atoms/forms/file-picker.pidl.json';
import formField from '../specs/atoms/forms/form-field.pidl.json';
import input from '../specs/atoms/forms/input.pidl.json';
import radio from '../specs/atoms/forms/radio.pidl.json';
import radioGroup from '../specs/atoms/forms/radio-group.pidl.json';
import searchInput from '../specs/atoms/forms/search-input.pidl.json';
import select from '../specs/atoms/forms/select.pidl.json';
import slider from '../specs/atoms/forms/slider.pidl.json';
import textarea from '../specs/atoms/forms/textarea.pidl.json';
import toggle from '../specs/atoms/forms/toggle.pidl.json';

// Layout
import grid from '../specs/layout/grid.pidl.json';
import gridItem from '../specs/layout/grid-item.pidl.json';
import pageSection from '../specs/layout/page-section.pidl.json';
import smartContainer from '../specs/layout/smart-container.pidl.json';
import stack from '../specs/layout/stack.pidl.json';

// Organisms
import accordion from '../specs/organisms/content/accordion.pidl.json';
import card from '../specs/organisms/content/card.pidl.json';
import modal from '../specs/organisms/feedback/modal.pidl.json';
import alertDialog from '../specs/organisms/feedback/alert-dialog.pidl.json';
import toast from '../specs/organisms/feedback/toast.pidl.json';
import dynamicForm from '../specs/organisms/forms/dynamic-form.pidl.json';
import form from '../specs/organisms/forms/form.pidl.json';
import subscribeForm from '../specs/organisms/forms/subscribe-form.pidl.json';
import commandPalette from '../specs/organisms/navigation/command-palette.pidl.json';
import docsSidebar from '../specs/organisms/navigation/docs-sidebar.pidl.json';
import navbar from '../specs/organisms/navigation/navbar.pidl.json';
import sideNav from '../specs/organisms/navigation/side-nav.pidl.json';
import tableOfContents from '../specs/organisms/navigation/table-of-contents.pidl.json';

// Sections
import contactSection from '../specs/sections/contact-section.pidl.json';
import ctaSection from '../specs/sections/cta-section.pidl.json';
import faqSection from '../specs/sections/faq-section.pidl.json';
import featuresSection from '../specs/sections/features-section.pidl.json';
import footerSection from '../specs/sections/footer-section.pidl.json';
import heroSection from '../specs/sections/hero-section.pidl.json';

/** All full PIDL specs, keyed by component id. */
export const ALL_PIDL_SPECS = {
  [button.id]: button,
  [iconGroup.id]: iconGroup,
  [segmentedControl.id]: segmentedControl,
  [badge.id]: badge,
  [stat.id]: stat,
  [heading.id]: heading,
  [icon.id]: icon,
  [image.id]: image,
  [text.id]: text,
  [tile.id]: tile,
  [actionTile.id]: actionTile,
  [codeBlock.id]: codeBlock,
  [callout.id]: callout,
  [prose.id]: prose,
  [tabs.id]: tabs,
  [bars.id]: bars,
  [donut.id]: donut,
  [gauge.id]: gauge,
  [line.id]: line,
  [lineArea.id]: lineArea,
  [stackedBar.id]: stackedBar,
  [metricFrame.id]: metricFrame,
  [statTile.id]: statTile,
  [sourceStatusList.id]: sourceStatusList,
  [checkbox.id]: checkbox,
  [checkboxGroup.id]: checkboxGroup,
  [filePicker.id]: filePicker,
  [formField.id]: formField,
  [input.id]: input,
  [radio.id]: radio,
  [radioGroup.id]: radioGroup,
  [searchInput.id]: searchInput,
  [select.id]: select,
  [slider.id]: slider,
  [textarea.id]: textarea,
  [toggle.id]: toggle,
  [grid.id]: grid,
  [gridItem.id]: gridItem,
  [pageSection.id]: pageSection,
  [smartContainer.id]: smartContainer,
  [stack.id]: stack,
  [accordion.id]: accordion,
  [card.id]: card,
  [modal.id]: modal,
  [alertDialog.id]: alertDialog,
  [toast.id]: toast,
  [dynamicForm.id]: dynamicForm,
  [form.id]: form,
  [subscribeForm.id]: subscribeForm,
  [commandPalette.id]: commandPalette,
  [docsSidebar.id]: docsSidebar,
  [sideNav.id]: sideNav,
  [navbar.id]: navbar,
  [tableOfContents.id]: tableOfContents,
  [contactSection.id]: contactSection,
  [ctaSection.id]: ctaSection,
  [faqSection.id]: faqSection,
  [featuresSection.id]: featuresSection,
  [footerSection.id]: footerSection,
  [heroSection.id]: heroSection,
} as const;
