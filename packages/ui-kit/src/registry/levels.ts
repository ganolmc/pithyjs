/** @codex { "id": "pithy.ui-kit.registry-levels", "title": "Component Levels", "category": "types" } */

/** @codexApi {"parent":"pithy.ui-kit.registry-levels","name":"COMPONENT_LEVELS","stability":"stable","signature":"readonly [\"atom\", \"molecule\", \"organism\", \"section\"]"} */
export const COMPONENT_LEVELS = [
  'atom',
  'molecule',
  'organism',
  'section',
] as const;

/** @codexApi {"parent":"pithy.ui-kit.registry-levels","name":"ComponentLevel","stability":"stable","signature":"type ComponentLevel = \"atom\" | \"molecule\" | \"organism\" | \"section\""} */
export type ComponentLevel = (typeof COMPONENT_LEVELS)[number];
