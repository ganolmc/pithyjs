/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.jsdoc-parser",
 *   "title": "JSDoc/TSDoc Parser",
 *   "category": "compiler"
 * }
 */

import type {
  ParsedJSDoc,
  ParamDoc,
  ReturnDoc,
  ExtractedExample,
  SourceLocation,
} from './types.js';

/**
 * Regex patterns for JSDoc parsing
 * Note: Tag regex uses atomic grouping simulation to prevent ReDoS
 */
// Require /** at line start (optional whitespace) to avoid matching
// /** inside line comments like: // delimiters (*, */, /**)
const JSDOC_BLOCK_REGEX = /(?:^|(?<=\n))\s*\/\*\*\s*([\s\S]*?)\s*\*\//g;
const EXAMPLE_CODE_BLOCK_REGEX = /```(\w*)\s*\n([\s\S]*?)\n\s*```/g;

/**
 * Parses JSDoc tags using a safer line-by-line approach to avoid ReDoS
 * @param tagContent - Content containing JSDoc tags
 * @returns Array of parsed tag objects
 */
function parseJSDocTags(tagContent: string): Array<{
  tagName: string;
  type?: string;
  name?: string;
  description: string;
}> {
  const tags: Array<{
    tagName: string;
    type?: string;
    name?: string;
    description: string;
  }> = [];

  const lines = tagContent.split('\n');
  let currentTag: {
    tagName: string;
    type?: string;
    name?: string;
    description: string;
  } | null = null;

  for (const line of lines) {
    const trimmed = line.replace(/^\s*\*?\s*/, '');

    // Check if this line starts a new tag
    // Only named tags (`@param x`) have a name; `@returns HTML-safe string` does not.
    const tagMatch =
      trimmed.match(
        /^@(param|parameter|arg|argument|property|prop|template)\b(?:\s+\{([^}]*)\})?\s*(\[?\w+(?:\.\w+)*\]?)?\s*(?:-\s*)?(.*)$/
      ) ?? trimmed.match(/^@(\w+)(?:\s+\{([^}]*)\})?()\s*(?:-\s+)?(.*)$/);

    if (tagMatch) {
      // Save previous tag if exists
      if (currentTag) {
        tags.push(currentTag);
      }

      currentTag = {
        tagName: tagMatch[1],
        type: tagMatch[2] || undefined,
        name: tagMatch[3] || undefined,
        description: tagMatch[4] || '',
      };
    } else if (currentTag && trimmed && !trimmed.startsWith('@')) {
      // Continue previous tag's description
      currentTag.description += '\n' + trimmed;
    }
  }

  // Don't forget the last tag
  if (currentTag) {
    tags.push(currentTag);
  }

  return tags;
}

/**
 * Parses a single JSDoc comment block
 * @param comment - The JSDoc comment content (without delimiters)
 * @param location - Source location of the comment
 * @returns Parsed JSDoc structure
 * @codexApi {"parent":"pithy.codex.extraction.jsdoc-parser","name":"parseJSDocComment","stability":"stable","signature":"(comment: string, location: SourceLocation) => ParsedJSDoc"}
 */
export function parseJSDocComment(
  comment: string,
  location: SourceLocation
): ParsedJSDoc {
  // Clean up the comment: remove leading asterisks and normalize whitespace
  const cleanedComment = comment
    .split('\n')
    .map(line => line.replace(/^\s*\*\s?/, ''))
    .join('\n')
    .trim();

  const result: ParsedJSDoc = {
    description: '',
    params: [],
    examples: [],
    tags: {},
    location,
  };

  // Extract the main description (text before the first tag at line start).
  // Mid-sentence @mentions (e.g. "parses @codex annotations") are not tags.
  const firstTagIndex = cleanedComment.search(/^@\w+/m);
  if (firstTagIndex === -1) {
    result.description = cleanedComment;
  } else if (firstTagIndex > 0) {
    result.description = cleanedComment.slice(0, firstTagIndex).trim();
  }

  // Parse all tags using safer line-by-line approach
  const tagContent =
    firstTagIndex >= 0 ? cleanedComment.slice(firstTagIndex) : '';
  const parsedTags = parseJSDocTags(tagContent);

  for (const { tagName, type, name, description } of parsedTags) {
    const cleanDesc = (description || '').trim();

    switch (tagName.toLowerCase()) {
      case 'param':
      case 'parameter':
      case 'arg':
      case 'argument':
        result.params.push(parseParam(type, name, cleanDesc));
        break;

      case 'returns':
      case 'return':
        result.returns = parseReturn(type, cleanDesc);
        break;

      case 'example':
        result.examples.push(...parseExamples(cleanDesc, location));
        break;

      case 'throws':
      case 'exception':
        result.throws = result.throws || [];
        result.throws.push(cleanDesc);
        break;

      case 'see':
        result.see = result.see || [];
        result.see.push(cleanDesc);
        break;

      case 'since':
        result.since = cleanDesc;
        break;

      case 'deprecated':
        result.deprecated = cleanDesc || true;
        break;

      default:
        // Store unknown tags for extensibility
        if (!result.tags[tagName]) {
          result.tags[tagName] = [];
        }
        result.tags[tagName].push(cleanDesc);
    }
  }

  return result;
}

/**
 * Parses a @param tag into structured data
 */
function parseParam(
  type: string | undefined,
  name: string | undefined,
  description: string
): ParamDoc {
  const isOptional = name?.startsWith('[') || false;
  let cleanName = name?.replace(/^\[|\]$/g, '') || '';
  let defaultValue: string | undefined;

  // Handle default values: [param=default]
  if (cleanName.includes('=')) {
    const [paramName, defVal] = cleanName.split('=');
    cleanName = paramName;
    defaultValue = defVal;
  }

  return {
    name: cleanName,
    type: type || undefined,
    description,
    optional: isOptional,
    defaultValue,
  };
}

/**
 * Parses a @returns tag into structured data
 */
function parseReturn(type: string | undefined, description: string): ReturnDoc {
  return {
    type: type || undefined,
    description,
  };
}

/**
 * Parses @example content into ExtractedExample objects
 */
function parseExamples(
  content: string,
  baseLocation: SourceLocation
): ExtractedExample[] {
  const examples: ExtractedExample[] = [];

  // Reset regex state
  EXAMPLE_CODE_BLOCK_REGEX.lastIndex = 0;

  let match;
  while ((match = EXAMPLE_CODE_BLOCK_REGEX.exec(content)) !== null) {
    const [, language, code] = match;
    const isDoctest = language?.includes('doctest') || false;
    const lang = language?.replace('doctest', '').trim() || 'typescript';

    examples.push({
      code: code.trim(),
      language: lang || 'typescript',
      runnable: isDoctest || lang === 'ts' || lang === 'typescript',
      isDoctest,
      location: baseLocation,
    });
  }

  // If no code blocks found, treat the whole content as an example
  if (examples.length === 0 && content.trim()) {
    // Strip JSDoc comment delimiter artifacts that leak in when
    // two adjacent /** */ blocks are captured as one.
    // Only remove lines that are exactly delimiters (*, */, /**), not blank lines.
    const cleanedCode = content
      .split('\n')
      .filter(
        l =>
          !/^\s*\*\/$/.test(l) &&
          !/^\s*\/\*\*?\s*$/.test(l) &&
          !/^\s*\*\s*$/.test(l)
      )
      .join('\n')
      .trim();
    if (cleanedCode) {
      examples.push({
        code: cleanedCode,
        language: 'typescript',
        runnable: false,
        isDoctest: false,
        location: baseLocation,
      });
    }
  }

  return examples;
}

/**
 * Extracts all JSDoc blocks from a source file
 * @param content - File content
 * @param filePath - Path to the file for location tracking
 * @returns Array of parsed JSDoc blocks with locations
 * @codexApi {"parent":"pithy.codex.extraction.jsdoc-parser","name":"extractJSDocBlocks","stability":"stable","signature":"(content: string, filePath: string) => { jsdoc: ParsedJSDoc; followingCode: string }[]"}
 */
export function extractJSDocBlocks(
  content: string,
  filePath: string
): { jsdoc: ParsedJSDoc; followingCode: string }[] {
  const results: { jsdoc: ParsedJSDoc; followingCode: string }[] = [];

  // Reset regex state
  JSDOC_BLOCK_REGEX.lastIndex = 0;

  let match;
  while ((match = JSDOC_BLOCK_REGEX.exec(content)) !== null) {
    const [fullMatch, commentContent] = match;
    const startIndex = match.index;

    // Calculate line number
    const textBefore = content.slice(0, startIndex);
    const lineNumber = textBefore.split('\n').length;

    // Find the code following this JSDoc block
    const afterMatch = content.slice(startIndex + fullMatch.length);
    const nextLineMatch = afterMatch.match(/^\s*\n?\s*(.+)/);
    const followingCode = nextLineMatch ? nextLineMatch[1] : '';

    const location: SourceLocation = {
      file: filePath,
      line: lineNumber,
    };

    const jsdoc = parseJSDocComment(commentContent, location);
    results.push({ jsdoc, followingCode });
  }

  return results;
}

/**
 * Links JSDoc blocks to their associated function/class declarations
 * @param content - File content
 * @param filePath - Path to the file
 * @returns Map of declaration names to their JSDoc
 * @codexApi {"parent":"pithy.codex.extraction.jsdoc-parser","name":"linkJSDocToDeclarations","stability":"stable","signature":"(content: string, filePath: string) => Map<string, ParsedJSDoc>"}
 */
export function linkJSDocToDeclarations(
  content: string,
  filePath: string
): Map<string, ParsedJSDoc> {
  const linked = new Map<string, ParsedJSDoc>();
  const blocks = extractJSDocBlocks(content, filePath);

  for (const { jsdoc, followingCode } of blocks) {
    // Try to extract declaration name from following code
    const declarationMatch = followingCode.match(
      /(?:export\s+)?(?:async\s+)?(?:function|class|const|let|var|interface|type)\s+(\w+)|(\w+)\s*[=:]\s*(?:function|\(|async)/
    );

    if (declarationMatch) {
      const name = declarationMatch[1] || declarationMatch[2];
      if (name) {
        linked.set(name, jsdoc);
      }
    }
  }

  return linked;
}

/**
 * Extracts function signature from source code
 * @param code - Code following the JSDoc block
 * @returns Extracted signature or undefined
 * @codexApi {"parent":"pithy.codex.extraction.jsdoc-parser","name":"extractSignature","stability":"stable","signature":"(code: string) => string | undefined"}
 */
export function extractSignature(code: string): string | undefined {
  // Match function declarations
  const funcMatch = code.match(
    /(?:export\s+)?(?:async\s+)?function\s+\w+\s*(<[^>]+>)?\s*\(([^)]*)\)\s*(?::\s*([^{]+))?/
  );
  if (funcMatch) {
    const [, generics, params, returnType] = funcMatch;
    return `${generics || ''}(${params})${returnType ? ` => ${returnType.trim()}` : ''}`;
  }

  // Match arrow functions
  const arrowMatch = code.match(
    /(?:const|let|var)\s+\w+\s*(?::\s*[^=]+)?\s*=\s*(?:async\s+)?(?:<[^>]+>)?\s*\(([^)]*)\)\s*(?::\s*([^=]+))?\s*=>/
  );
  if (arrowMatch) {
    const [, params, returnType] = arrowMatch;
    return `(${params})${returnType ? ` => ${returnType.trim()}` : ''}`;
  }

  return undefined;
}
