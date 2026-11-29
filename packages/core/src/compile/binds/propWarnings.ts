import { boundPropMessage, unexpectedPropsMessage } from '../evalDiagnostics';
import type { PropNames } from './propNames';

/**
 * Warns for props a component that destructures all of its props does not name.
 * Missing props are not reported: a template assembles props at runtime.
 */
export function warnUnexpectedProps(
  { names, exhaustive }: PropNames,
  props: Record<string, unknown>,
  tag: string
): void {
  if (!exhaustive || names.length === 0) return;
  const passed = Object.keys(props);
  const expected = new Set(names);
  const unexpected = passed.filter(p => !expected.has(p));
  if (unexpected.length)
    console.warn(unexpectedPropsMessage(tag, unexpected, names, passed));
}

const GLOBAL_ATTRS = new Set([
  'id',
  'class',
  'style',
  'title',
  'role',
  'tabindex',
  'hidden',
]);
const warned = new Set<string>();

/** Test-only: forget which bound props were warned about. */
export function __resetBoundPropWarnings(): void {
  warned.clear();
}

/** Warns once per tag for `[x]` on a component tag where `x` is one of its props. */
export function warnBoundProps(
  names: string[],
  bound: string[],
  tag: string
): void {
  for (const attr of bound) {
    const name = attr.toLowerCase();
    if (GLOBAL_ATTRS.has(name)) continue;
    const prop = names.find(p => p.toLowerCase() === name);
    const key = `${tag} ${name}`;
    if (!prop || warned.has(key)) continue;
    warned.add(key);
    console.warn(boundPropMessage(tag, name, prop));
  }
}
