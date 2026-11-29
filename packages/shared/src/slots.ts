/**
 * Canonical slot-name ordering: `'default'` first, then remaining names in
 * alphabetical order.
 */
export function orderSlotNames(names: readonly string[]): string[] {
  const rest = names.filter(n => n !== 'default').sort();
  return names.includes('default') ? ['default', ...rest] : rest;
}
