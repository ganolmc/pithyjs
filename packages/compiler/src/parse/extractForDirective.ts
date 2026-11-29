/** @codex
{
  "id": "pithy.compiler.for-directive-parser",
  "title": "For Directive Parser",
  "category": "compiler"
}
*/

import { parseForExpression } from '@pithyjs/template-parse';
import { ParsedDirectives } from './types';

/** @codexApi {"parent":"pithy.compiler.for-directive-parser","name":"extractForDirective","stability":"stable","signature":"(attrValue: string) => ParsedDirectives[\"for\"] | null"} */
export function extractForDirective(
  attrValue: string
): ParsedDirectives['for'] | null {
  const parsed = parseForExpression(attrValue.trim());
  if (!parsed) return null;

  return {
    itemVar: parsed.itemVar.name,
    indexVar: parsed.indexVar?.name,
    collectionExpr: parsed.collectionExpr,
  };
}
