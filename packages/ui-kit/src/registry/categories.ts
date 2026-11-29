/** @codex { "id": "pithy.ui-kit.registry-categories", "title": "Component Domain Categories", "category": "types" } */

/** @codexApi {"parent":"pithy.ui-kit.registry-categories","name":"COMPONENT_DOMAINS","stability":"stable","signature":"readonly [\"actions\", \"content\", \"layout\", \"navigation\", \"forms\", \"data\", \"feedback\", \"sections\"]"} */
export const COMPONENT_DOMAINS = [
  'actions',
  'content',
  'layout',
  'navigation',
  'forms',
  'data',
  'feedback',
  'sections',
] as const;

/** @codexApi {"parent":"pithy.ui-kit.registry-categories","name":"ComponentDomain","stability":"stable","signature":"type ComponentDomain = \"actions\" | \"content\" | \"layout\" | \"navigation\" | \"forms\" | \"data\" | \"feedback\" | \"sections\""} */
export type ComponentDomain = (typeof COMPONENT_DOMAINS)[number];
