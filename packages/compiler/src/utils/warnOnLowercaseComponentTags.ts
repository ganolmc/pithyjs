/** @codex
{
  "id": "pithy.compiler.component-validator",
  "title": "Component Tag Validator",
  "category": "compiler"
}
*/

import { nativeTags } from './tagsFullList';

/** @codexApi {"parent":"pithy.compiler.component-validator","name":"warnOnLowercaseComponentTags","stability":"stable","signature":"(template: string, importedIdentifiers: Set<string>) => void"} */
export function warnOnLowercaseComponentTags(
  template: string,
  importedIdentifiers: Set<string>
): void {
  const tagMatches = template.matchAll(
    /<!--(?:-?>|[\s\S]*?-->)|<([a-zA-Z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g
  );

  for (const match of tagMatches) {
    const tag = match[1];
    if (tag === undefined) continue;

    // Check lowercase to handle SVG camelCase tags like clipPath, linearGradient
    if (nativeTags.has(tag.toLowerCase())) continue;

    const matchedImport = Array.from(importedIdentifiers).find(
      id => id.toLowerCase() === tag.toLowerCase()
    );

    // Case 1: Tag matches an imported component (case-insensitive)
    if (matchedImport) {
      if (/^[a-z]/.test(tag)) {
        throw new Error(buildErrorMessage(tag, matchedImport, 'lowercase'));
      }

      if (tag !== matchedImport) {
        throw new Error(buildErrorMessage(tag, matchedImport, 'mismatch'));
      }
    }
    // Case 2: Capitalized tag that doesn't match any imported component
    else if (/^[A-Z]/.test(tag)) {
      throw new Error(buildErrorMessage(tag, undefined, 'not-imported'));
    }
  }
}

function buildErrorMessage(
  tag: string,
  imported: string | undefined,
  type: 'lowercase' | 'mismatch' | 'not-imported'
) {
  if (type === 'not-imported') {
    return `
❌ PithyJS Error: Detected use of <${tag}> which appears to be a component tag.

This capitalized tag is not a native HTML element and doesn't match any imported component.

✅ Fix: Import the component first:
import ${tag} from "./path/to/${tag}";

Or if this should be a native HTML element, use lowercase: <${tag.toLowerCase()}>
`;
  }

  const fixedTag = capitalize(imported!);

  if (type === 'lowercase') {
    return `
❌ PithyJS Error: Detected use of <${tag}> as a lowercase tag.

This tag matches the imported component '${imported}', but PithyJS only recognizes components when their tag names start with a capital letter.

✅ Fix: Rename your tag to <${fixedTag}> in your template.
`;
  }

  return `
❌ PithyJS Error: Tag name <${tag}> casing does not match the imported component name '${imported}'.

✅ Fix: Rename your import to match the tag exactly:
import ${tag} from "..."
`;
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
