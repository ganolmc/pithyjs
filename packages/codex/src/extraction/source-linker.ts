/**
 * @codex
 * {
 *   "id": "pithy.codex.extraction.source-linker",
 *   "title": "Source Linker",
 *   "category": "compiler"
 * }
 */

import type {
  SourceLocation,
  ReadmeSection,
  ExtractedExample,
} from './types.js';

/**
 * Patterns for declaration extraction
 *
 * Note: These patterns are designed to reduce ReDoS risk by:
 * - Bounding matches and avoiding unbounded wildcards where practical
 * - Avoiding nested quantifiers with overlapping character classes
 * - Using (?:=>|[^=])+ to match type annotations including arrow types while stopping at assignment =
 */
const FUNCTION_DECLARATION_PATTERN =
  /(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*(?:<[^>]*>)?\s*\([^)]*\)/g;
// Pattern that matches const/let/var arrow functions with complex type annotations
// Uses (?:=>|[^=])+ to allow arrow types like (a: T) => U and object types like {a: string}
// while stopping at the assignment = (since standalone = is not matched, only =>)
const CONST_FUNCTION_PATTERN =
  /(?:export\s+)?(?:const|let|var)\s+(\w+)\s*(?::\s*(?:=>|[^=])+)?\s*=\s*(?:async\s+)?(?:\([^)]*\)|\w+)\s*=>/g;
const CLASS_DECLARATION_PATTERN =
  /(?:export\s+)?(?:abstract\s+)?class\s+(\w+)(?:\s+extends\s+\w+)?(?:\s+implements\s+[\w,\s]+)?/g;
const INTERFACE_PATTERN =
  /(?:export\s+)?interface\s+(\w+)(?:\s+extends\s+[\w,\s]+)?/g;
const TYPE_ALIAS_PATTERN = /(?:export\s+)?type\s+(\w+)\s*(?:<[^>]*>)?\s*=/g;

/**
 * Result of finding a declaration in source code
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"DeclarationLocation","stability":"stable","signature":"interface DeclarationLocation { name: string; type: string; location: SourceLocation; signature?: string; exported: boolean }"}
 */
export interface DeclarationLocation {
  name: string;
  type: 'function' | 'class' | 'interface' | 'type' | 'const';
  location: SourceLocation;
  signature?: string;
  exported: boolean;
}

/**
 * Finds the source location of a declaration by name
 * @param content - Source file content
 * @param filePath - Path to the source file
 * @param declarationName - Name of the declaration to find
 * @returns Source location or undefined if not found
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"findDeclarationLocation","stability":"stable","signature":"(content: string, filePath: string, declarationName: string) => DeclarationLocation | undefined"}
 */
export function findDeclarationLocation(
  content: string,
  filePath: string,
  declarationName: string
): DeclarationLocation | undefined {
  const declarations = extractAllDeclarations(content, filePath);
  return declarations.find(d => d.name === declarationName);
}

/**
 * Extracts all declarations from a source file
 * @param content - Source file content
 * @param filePath - Path to the source file
 * @returns Array of declaration locations
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"extractAllDeclarations","stability":"stable","signature":"(content: string, filePath: string) => DeclarationLocation[]"}
 */
export function extractAllDeclarations(
  content: string,
  filePath: string
): DeclarationLocation[] {
  const declarations: DeclarationLocation[] = [];

  // Extract functions
  FUNCTION_DECLARATION_PATTERN.lastIndex = 0;
  let match;
  while ((match = FUNCTION_DECLARATION_PATTERN.exec(content)) !== null) {
    const lineNumber = getLineNumber(content, match.index);
    const isExported = content
      .slice(Math.max(0, match.index - 10), match.index)
      .includes('export');

    declarations.push({
      name: match[1],
      type: 'function',
      location: { file: filePath, line: lineNumber },
      signature: match[0],
      exported: isExported,
    });
  }

  // Extract const/arrow functions
  CONST_FUNCTION_PATTERN.lastIndex = 0;
  while ((match = CONST_FUNCTION_PATTERN.exec(content)) !== null) {
    const lineNumber = getLineNumber(content, match.index);
    const isExported = content
      .slice(Math.max(0, match.index - 10), match.index)
      .includes('export');

    declarations.push({
      name: match[1],
      type: 'const',
      location: { file: filePath, line: lineNumber },
      signature: match[0],
      exported: isExported,
    });
  }

  // Extract classes
  CLASS_DECLARATION_PATTERN.lastIndex = 0;
  while ((match = CLASS_DECLARATION_PATTERN.exec(content)) !== null) {
    const lineNumber = getLineNumber(content, match.index);
    const isExported = content
      .slice(Math.max(0, match.index - 10), match.index)
      .includes('export');

    declarations.push({
      name: match[1],
      type: 'class',
      location: { file: filePath, line: lineNumber },
      signature: match[0],
      exported: isExported,
    });
  }

  // Extract interfaces
  INTERFACE_PATTERN.lastIndex = 0;
  while ((match = INTERFACE_PATTERN.exec(content)) !== null) {
    const lineNumber = getLineNumber(content, match.index);
    const isExported = content
      .slice(Math.max(0, match.index - 10), match.index)
      .includes('export');

    declarations.push({
      name: match[1],
      type: 'interface',
      location: { file: filePath, line: lineNumber },
      signature: match[0],
      exported: isExported,
    });
  }

  // Extract type aliases
  TYPE_ALIAS_PATTERN.lastIndex = 0;
  while ((match = TYPE_ALIAS_PATTERN.exec(content)) !== null) {
    const lineNumber = getLineNumber(content, match.index);
    const isExported = content
      .slice(Math.max(0, match.index - 10), match.index)
      .includes('export');

    declarations.push({
      name: match[1],
      type: 'type',
      location: { file: filePath, line: lineNumber },
      signature: match[0],
      exported: isExported,
    });
  }

  return declarations;
}

/**
 * Gets the line number for a character index
 */
function getLineNumber(content: string, index: number): number {
  return content.slice(0, index).split('\n').length;
}

/**
 * Parses README content into sections
 * @param content - README file content
 * @param filePath - Path to the README file
 * @returns Array of parsed sections
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"parseReadmeSections","stability":"stable","signature":"(content: string, filePath: string) => ReadmeSection[]"}
 */
export function parseReadmeSections(
  content: string,
  filePath: string
): ReadmeSection[] {
  const sections: ReadmeSection[] = [];
  const lines = content.split('\n');

  let currentSection: ReadmeSection | null = null;
  let contentBuffer: string[] = [];
  let lineNumber = 0;
  let sectionContentStart = 0;
  let fenceChar: string | null = null;
  let fenceLen = 0;

  for (const line of lines) {
    lineNumber++;

    // Track fenced code blocks (``` or ~~~, 3+ chars) so we skip
    // heading-like lines inside them (e.g. "## More" in a template literal).
    // CommonMark allows up to 3 leading spaces before a fence.
    // Closing fences must have only trailing whitespace (no info string).
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      const trailing = fenceMatch[2];
      if (!fenceChar) {
        // Opening fence (info string allowed)
        fenceChar = ch;
        fenceLen = len;
      } else if (
        ch === fenceChar &&
        len >= fenceLen &&
        /^\s*$/.test(trailing)
      ) {
        // Closing fence (same char, at least as many, no info string)
        fenceChar = null;
        fenceLen = 0;
      }
    }

    // Check for heading (only outside code fences)
    const headingMatch = !fenceChar && line.match(/^(#{1,6})\s+(.+)/);

    if (headingMatch) {
      // Save previous section
      if (currentSection) {
        currentSection.content = contentBuffer.join('\n').trim();
        currentSection.codeBlocks = extractCodeBlocks(currentSection.content, {
          file: filePath,
          line: sectionContentStart,
        });
        sections.push(currentSection);
      }

      // Start new section; content begins on the line after the heading
      currentSection = {
        heading: headingMatch[2],
        level: headingMatch[1].length,
        content: '',
        codeBlocks: [],
      };
      contentBuffer = [];
      sectionContentStart = lineNumber + 1;
    } else if (currentSection) {
      contentBuffer.push(line);
    }
  }

  // Save final section
  if (currentSection) {
    currentSection.content = contentBuffer.join('\n').trim();
    currentSection.codeBlocks = extractCodeBlocks(currentSection.content, {
      file: filePath,
      line: sectionContentStart,
    });
    sections.push(currentSection);
  }

  return sections;
}

/**
 * Extracts code blocks from markdown content
 */
function extractCodeBlocks(
  content: string,
  baseLocation: SourceLocation
): ExtractedExample[] {
  const examples: ExtractedExample[] = [];
  // Anchored to line start to prevent matching inline sequences like foo```.
  // Backreference \1 ensures closing fence uses the same char as opening.
  // [^\S\n] = horizontal whitespace only (prevents consuming newlines between blocks).
  // Allows up to 3 leading spaces per CommonMark.
  const codeBlockPattern =
    /(?:^|\n)[^\S\n]{0,3}(`{3,}|~{3,})(\w*)[^\S\n]*\n([\s\S]*?)\n[^\S\n]{0,3}\1[^\S\n]*(?:\n|$)/g;

  let match;
  while ((match = codeBlockPattern.exec(content)) !== null) {
    const language = match[2] || 'text';
    const code = match[3];
    const textBefore = content.slice(0, match.index);
    const relativeLine = textBefore.split('\n').length;

    examples.push({
      code: code.trim(),
      language,
      runnable: ['typescript', 'ts', 'javascript', 'js'].includes(
        language.toLowerCase()
      ),
      isDoctest: false,
      location: {
        file: baseLocation.file,
        line: baseLocation.line + relativeLine - 1,
      },
    });
  }

  return examples;
}

/**
 * Links README sections to codex entry IDs based on heading matching
 * @param sections - Parsed README sections
 * @param entryIds - List of codex entry IDs
 * @returns Sections with linked entry IDs
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"linkReadmeToEntries","stability":"stable","signature":"(sections: ReadmeSection[], entryIds: string[]) => ReadmeSection[]"}
 */
export function linkReadmeToEntries(
  sections: ReadmeSection[],
  entryIds: string[]
): ReadmeSection[] {
  return sections.map(section => {
    // Try to match section heading to an entry ID.
    // We intentionally only match by heading — content-based matching
    // is too loose for large sections (e.g. "## Examples" spanning thousands
    // of lines) and causes false-positive attribution. Explicit linking
    // should use @codex:auto markers instead.
    const normalizedHeading = section.heading
      .toLowerCase()
      .replace(/\s+/g, '-');

    for (const entryId of entryIds) {
      const entryParts = entryId.toLowerCase().split('.');
      const lastPart = entryParts[entryParts.length - 1];

      // Check if heading matches entry name
      if (
        normalizedHeading.includes(lastPart) ||
        lastPart.includes(normalizedHeading)
      ) {
        return { ...section, linkedEntryId: entryId };
      }
    }

    return section;
  });
}

/**
 * Generates source links for display (GitHub-style URLs)
 * @param location - Source location
 * @param repoUrl - Base repository URL
 * @param branch - Branch name (default: main)
 * @returns URL string for the source location
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"generateSourceLink","stability":"stable","signature":"(location: SourceLocation, repoUrl: string, branch?: string) => string"}
 */
export function generateSourceLink(
  location: SourceLocation,
  repoUrl: string,
  branch: string = 'main'
): string {
  // Normalize the file path (remove leading slashes, project root)
  const normalizedPath = location.file.replace(/^.*?(packages|apps|src)/, '$1');

  const lineFragment = location.endLine
    ? `#L${location.line}-L${location.endLine}`
    : `#L${location.line}`;

  return `${repoUrl}/blob/${branch}/${normalizedPath}${lineFragment}`;
}

/**
 * Creates a relative path from project root
 * @param absolutePath - Absolute file path
 * @param projectRoot - Project root path
 * @returns Relative path
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"toRelativePath","stability":"stable","signature":"(absolutePath: string, projectRoot: string) => string"}
 */
export function toRelativePath(
  absolutePath: string,
  projectRoot: string
): string {
  if (absolutePath.startsWith(projectRoot)) {
    return absolutePath.slice(projectRoot.length).replace(/^\//, '');
  }
  return absolutePath;
}

/**
 * Enriches source locations with additional context
 * @param location - Basic source location
 * @param content - File content
 * @returns Enriched location with context
 * @codexApi {"parent":"pithy.codex.extraction.source-linker","name":"enrichSourceLocation","stability":"stable","signature":"(location: SourceLocation, content: string) => SourceLocation & { context?: string }"}
 */
export function enrichSourceLocation(
  location: SourceLocation,
  content: string
): SourceLocation & { context?: string } {
  const lines = content.split('\n');
  const lineIndex = location.line - 1;

  if (lineIndex >= 0 && lineIndex < lines.length) {
    // Get 2 lines of context before and after
    const start = Math.max(0, lineIndex - 2);
    const end = Math.min(lines.length, lineIndex + 3);
    const context = lines.slice(start, end).join('\n');

    return {
      ...location,
      endLine: location.endLine || location.line,
      context,
    };
  }

  return location;
}
