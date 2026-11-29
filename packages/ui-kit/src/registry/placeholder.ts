/** @codex { "id": "pithy.ui-kit.registry-placeholder", "title": "Registry Placeholder Clone", "category": "feature" } */

/** @codexApi {"parent":"pithy.ui-kit.registry-placeholder","name":"clonePlaceholder","stability":"stable","signature":"(value: unknown) => unknown | undefined"} */
export function clonePlaceholder(value: unknown): unknown | undefined {
  if (typeof value === 'string') return value.length > 0 ? value : undefined;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    return value.length > 0 ? structuredClone(value) : undefined;
  }
  if (typeof value === 'object' && value !== null)
    return Object.keys(value).length > 0 ? structuredClone(value) : undefined;
  return undefined;
}
