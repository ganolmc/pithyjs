/** @codex
{
  "id": "pithy.compiler.tag-names",
  "title": "Original Tag Name Extractor",
  "category": "compiler"
}
*/

/** @codexApi {"parent":"pithy.compiler.tag-names","name":"extractOriginalTagNames","stability":"stable","signature":"(template: string) => Map<number, string>"} */
export function extractOriginalTagNames(template: string): Map<number, string> {
  const tagNameCasingMap = new Map<number, string>();

  const regex = /<([a-zA-Z][\w-]*)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(template)) !== null) {
    const index = match.index + 1; // skip "<"
    const tagName = match[1];
    tagNameCasingMap.set(index, tagName);
  }

  return tagNameCasingMap;
}

/** @codexApi {"parent":"pithy.compiler.tag-names","name":"extractOriginalAttributeNames","stability":"stable","signature":"(template: string) => Map<string, string>"} */
export function extractOriginalAttributeNames(
  template: string
): Map<string, string> {
  const attrMap = new Map<string, string>();

  // Anchored to the start of a whitespace run, or a long run is quadratic.
  const regex = /(?<!\s)\s+([a-zA-Z][a-zA-Z0-9-]*)\s*=/g;

  let match;
  while ((match = regex.exec(template))) {
    const originalAttr = match[1];
    const lowerAttr = originalAttr.toLowerCase();

    if (!attrMap.has(lowerAttr)) {
      attrMap.set(lowerAttr, originalAttr);
    }
  }

  return attrMap;
}
