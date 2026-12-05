/** @codex { "id": "pithy.codex.extraction.test-limitation-extractor", "title": "Test Limitation Extractor", "category": "compiler" } */
import ts from 'typescript';

/** @codexApi {"parent":"pithy.codex.extraction.test-limitation-extractor","name":"TestLimitation","stability":"experimental","signature":"interface TestLimitation"} */
export interface TestLimitation {
  /** `''` when the marker names no entry. */
  entryId: string;
  /** The marker's JSON, unchecked; `null` when it does not parse. */
  fields: unknown;
  error: string | null;
  file: string;
  /** The marker's line, 1-indexed. */
  line: number;
  /**
   * The statement after the marker; `null` when none follows. `problem` is
   * `null` when it is an `it.fails` / `test.fails` call.
   */
  test: {
    name: string;
    line: number;
    /** The call's source span, 1-indexed, end exclusive; Vitest locates the test inside it. */
    span: CallSpan;
    problem: string | null;
  } | null;
}

/** @codexApi {"parent":"pithy.codex.extraction.test-limitation-extractor","name":"CallSpan","stability":"experimental","signature":"interface CallSpan { start: { line: number; column: number }; end: { line: number; column: number } }"} */
export interface CallSpan {
  start: { line: number; column: number };
  end: { line: number; column: number };
}

const MARKER = /^\/\/\s*@codex:limitation\b(.*)$/;
const ENTRY_ID = /^\s*([\w-]+(?:\.[\w-]+)+)(?=\s|$)/;
const TESTS = new Set(['it', 'test']);

/**
 * @codexApi {"parent":"pithy.codex.extraction.test-limitation-extractor","name":"extractTestLimitations","stability":"experimental","signature":"(content: string, filePath: string) => TestLimitation[]"}
 *
 * Reads every `// @codex:limitation <entry id> {json}` line comment in a test
 * file, with the statement the comment leads. Text in strings or templates is
 * ignored; any other comment that mentions the marker is returned as an error.
 * Whether Vitest runs the test is checked by `scripts/verify-limitations.mjs`.
 *
 * @param content - Test file content
 * @param filePath - Path recorded on each result
 * @returns One result per marker, in file order
 */
export function extractTestLimitations(
  content: string,
  filePath: string
): TestLimitation[] {
  if (!content.includes('@codex:limitation')) return [];
  const sf = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    /\.[jt]sx$/.test(filePath) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const statements = new Map<number, ts.Statement>();
  const collect = (node: ts.Node) => {
    if (ts.isStatement(node) && !statements.has(node.getStart(sf))) {
      statements.set(node.getStart(sf), node);
    }
    ts.forEachChild(node, collect);
  };
  collect(sf);

  const out: TestLimitation[] = [];
  for (let at = content.indexOf('@codex:limitation'); at !== -1; ) {
    const place = commentAt(sf, at);
    if (place) {
      const text = content.slice(place.range.pos, place.range.end).trimEnd();
      const marker = MARKER.exec(text);
      if (
        marker &&
        place.next !== null &&
        place.range.pos + text.indexOf('@codex') === at
      ) {
        out.push(read(marker[1], place.range.pos, statements.get(place.next)));
      } else {
        out.push({
          ...read('', place.range.pos, undefined),
          error:
            'write the marker as a // line comment of its own, above the test',
        });
      }
    }
    // The rest of a comment is the marker's payload, not another marker.
    at = content.indexOf('@codex:limitation', place ? place.range.end : at + 1);
  }
  return out;

  function read(
    rest: string,
    pos: number,
    lead: ts.Statement | undefined
  ): TestLimitation {
    const id = ENTRY_ID.exec(rest);
    let fields: unknown = null;
    let error: string | null = null;
    if (!id) error = 'the marker names no entry id';
    else {
      try {
        fields = JSON.parse(rest.slice(id[0].length).trim());
      } catch (e) {
        error = `invalid JSON: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    return {
      entryId: id?.[1] ?? '',
      fields,
      error,
      file: filePath,
      line: sf.getLineAndCharacterOfPosition(pos).line + 1,
      test: lead ? describeTest(sf, lead) : null,
    };
  }
}

/**
 * The comment holding `pos`, and where the token it leads starts (`null` for
 * a trailing or block comment); `null` when `pos` is in code.
 */
function commentAt(
  sf: ts.SourceFile,
  pos: number
): { range: ts.CommentRange; next: number | null } | null {
  let node: ts.Node = sf;
  descend: for (;;) {
    for (const child of node.getChildren(sf)) {
      if (pos >= child.end) {
        const range = (
          ts.getTrailingCommentRanges(sf.text, child.end) ?? []
        ).find(r => r.pos <= pos && pos < r.end);
        if (range) return { range, next: null };
        continue;
      }
      if (pos < child.pos) continue;
      const start = child.getStart(sf);
      if (pos >= start) {
        node = child;
        continue descend;
      }
      const range = (ts.getLeadingCommentRanges(sf.text, child.pos) ?? []).find(
        r => r.pos <= pos && pos < r.end
      );
      if (!range) return null;
      const line = range.kind === ts.SyntaxKind.SingleLineCommentTrivia;
      return { range, next: line ? start : null };
    }
    return null;
  }
}

/** `it.fails.each` (called or tagged) → `{ base: 'it', mods: ['fails', 'each'] }`. */
function chain(e: ts.Expression): { base: string; mods: string[] } | null {
  const mods: string[] = [];
  for (;;) {
    if (ts.isPropertyAccessExpression(e)) {
      mods.unshift(e.name.text);
      e = e.expression;
    } else if (ts.isCallExpression(e)) {
      e = e.expression;
    } else if (ts.isTaggedTemplateExpression(e)) {
      e = e.tag;
    } else if (ts.isIdentifier(e)) {
      return { base: e.text, mods };
    } else return null;
  }
}

function describeTest(
  sf: ts.SourceFile,
  stmt: ts.Statement
): NonNullable<TestLimitation['test']> {
  const line = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
  const call =
    ts.isExpressionStatement(stmt) && ts.isCallExpression(stmt.expression)
      ? stmt.expression
      : null;
  const c = call && chain(call.expression);
  const first = call?.arguments[0];
  const name =
    first && ts.isStringLiteralLike(first)
      ? first.text
      : (first?.getText(sf) ?? stmt.getText(sf).split('\n')[0]);
  const fails = !!c && TESTS.has(c.base) && c.mods.includes('fails');
  const node = call ?? stmt;
  const at = (pos: number) => {
    const p = sf.getLineAndCharacterOfPosition(pos);
    return { line: p.line + 1, column: p.character + 1 };
  };
  return {
    name,
    line,
    span: { start: at(node.getStart(sf)), end: at(node.end) },
    problem: fails ? null : 'must sit on it.fails or test.fails',
  };
}
