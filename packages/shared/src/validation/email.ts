/** @codex
{
  "id": "pithy.shared.validation.email",
  "title": "Email Address Validation",
  "category": "runtime"
}
*/

const LOCAL_RE =
  /^[\p{L}\p{M}\p{N}!#$%&'*+=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+=?^_`{|}~-]+)*$/u;
const LABEL_RE = /^(?!-)[\p{L}\p{M}\p{N}-]{1,63}(?<!-)$/u;
const TLD_RE = /^[\p{L}][\p{L}\p{M}\p{N}-]*$/u;

/**
 * Whether `value` reads as a single deliverable email address: one `@`, a
 * dot-separated local part of address characters (no `/`) up to 64 long,
 * and a domain of two or more valid DNS labels. A shape check only; it does not look the domain up.
 *
 * @example
 * ```ts
 * isEmailAddress('owner@firm.test')        // true
 * isEmailAddress('owner@firm..test')       // false
 * isEmailAddress('mailto:owner@firm.test') // false
 * ```
 */
/** @codexApi {"parent":"pithy.shared.validation.email","name":"isEmailAddress","stability":"experimental","signature":"(value: unknown) => boolean"} */
export function isEmailAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const parts = value.trim().split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.length > 64 || !LOCAL_RE.test(local)) return false;
  const labels = domain.split('.');
  return (
    labels.length >= 2 &&
    labels.every(label => LABEL_RE.test(label)) &&
    TLD_RE.test(labels[labels.length - 1])
  );
}
