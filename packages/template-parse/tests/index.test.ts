import { describe, it, expect } from 'vitest';
import {
  scanExpressionIdentifiers,
  paramBindings,
  arrowParamNames,
  maskStrings,
  parseForExpression,
  walkTemplateRegions,
  collectTemplateIdentifiers,
  collectExpressionIdentifiers,
  maskHtmlComments,
  matchInterpolations,
  KNOWN_DIRECTIVE_NAMES,
  extractIdentifierLiteral,
} from '../src/index';

const names = (expr: string): string[] =>
  scanExpressionIdentifiers(expr).map(i => i.name);

describe('scanExpressionIdentifiers', () => {
  it('returns real identifiers with their offsets', () => {
    const ids = scanExpressionIdentifiers('save(value)');
    expect(ids).toEqual([
      { name: 'save', index: 0 },
      { name: 'value', index: 5 },
    ]);
  });

  it('skips only the event locals the runtime injects', () => {
    expect(names('pick($event, $el)')).toEqual(['pick']);
    expect(names('$index() + $count()')).toEqual(['$index', '$count']);
  });

  it('masks string, double-quote, and plain template literals (incl. escapes)', () => {
    expect(names("label('it\\'s', value())")).toEqual(['label', 'value']);
    expect(names('label(`plain text`, value())')).toEqual(['label', 'value']);
  });

  it('scans template-literal interpolations without leaking their text', () => {
    expect(names('label(`a${x()}b`, y())')).toEqual(['label', 'x', 'y']);
    expect(names('`btn btn-${size()}`')).toEqual(['size']);
    expect(names('`${f("y")}`')).toEqual(['f']);
    expect(names('`${f("}")}`')).toEqual(['f']);
    expect(names("`${t('a}b')} ${g()}`")).toEqual(['t', 'g']);
  });

  it('handles nested template literals inside ${} without corrupting the scan', () => {
    expect(names('`a${`b`}c` + d()')).toEqual(['d']);
    expect(names('`${cond ? `x` : `y`}` + e()')).toEqual(['cond', 'e']);
  });

  it('handles a nested template whose substitution contains a backtick string', () => {
    // Deep case: inner template `x${'`'}y` holds a string containing a backtick.
    // A naive skip stops at that backtick and corrupts the scan.
    expect(names("`a${`x${'`'}y`}b` + tail()")).toEqual(['tail']);
    expect(names("f(`${`${'`'}`}`, keep())")).toEqual(['f', 'keep']);
  });

  it('skips keywords, template locals, and member-access names', () => {
    expect(names('typeof $event.target.value')).toEqual([]);
    expect(names('a.b.c(d)')).toEqual(['a', 'd']);
  });

  it('skips arrow-function parameters but keeps their bodies', () => {
    expect(names('(e) => save(e)')).toEqual(['save']);
    const typed = names('(e: Event) => handle(e)');
    expect(typed).toContain('handle');
    expect(typed).not.toContain('e');
    const destructured = names('({ x, y = 1 }) => sum(x, y)');
    expect(destructured).toContain('sum');
    expect(destructured).not.toContain('x');
    expect(destructured).not.toContain('y');
  });

  it('skips @for alias keys but keeps the alias target', () => {
    expect(names('item of rows(); #index=idx')).toEqual([
      'item',
      'rows',
      'idx',
    ]);
  });

  it('skips object-literal keys but keeps values', () => {
    expect(names('{ key: val, other: fn() }')).toEqual(['val', 'fn']);
  });
});

describe('paramBindings / arrowParamNames', () => {
  it('extracts destructured and typed param names', () => {
    expect(paramBindings('a, { b, c = 2 }, [d]').sort()).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(paramBindings('e: Event')).toEqual(['e']);
  });

  it('collects params across multiple arrows', () => {
    expect([...arrowParamNames('(a) => (b) => a + b')].sort()).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('parseForExpression', () => {
  it('parses the parenthesized (item, index) form with offsets', () => {
    const parsed = parseForExpression('(item, i) of items()');
    expect(parsed).not.toBeNull();
    expect(parsed!.itemVar).toEqual({ name: 'item', index: 1 });
    expect(parsed!.indexVar).toEqual({ name: 'i', index: 7 });
    expect(parsed!.collectionExpr).toBe('items()');
    // collection begins right after ') of '
    expect('(item, i) of items()'.slice(parsed!.collectionIndex)).toBe(
      'items()'
    );
  });

  it('parses the plain item form (no index)', () => {
    const parsed = parseForExpression('row of rows()');
    expect(parsed!.itemVar).toEqual({ name: 'row', index: 0 });
    expect(parsed!.indexVar).toBeUndefined();
    expect(parsed!.collectionExpr).toBe('rows()');
  });

  it('tolerates extra whitespace and keeps offsets accurate', () => {
    const value = '(  item ,  idx  ) of  data()';
    const parsed = parseForExpression(value)!;
    expect(parsed.itemVar.name).toBe('item');
    expect(parsed.indexVar!.name).toBe('idx');
    expect(value.slice(parsed.itemVar.index, parsed.itemVar.index + 4)).toBe(
      'item'
    );
    expect(
      value.slice(parsed.indexVar!.index, parsed.indexVar!.index + 3)
    ).toBe('idx');
    expect(value.slice(parsed.collectionIndex)).toBe('data()');
  });

  it('returns null when there is no ` of ` clause', () => {
    expect(parseForExpression('items()')).toBeNull();
    expect(parseForExpression('item of ')).toBeNull();
  });
});

describe('walkTemplateRegions', () => {
  it('reports PascalCase tags (open and close) with name offsets', () => {
    const text = '<Card>{{ x() }}</Card>';
    const { tags } = walkTemplateRegions(text);
    expect(tags.map(t => t.name)).toEqual(['Card', 'Card']);
    expect(text.slice(tags[0].index, tags[0].index + 4)).toBe('Card');
    expect(text.slice(tags[1].index, tags[1].index + 4)).toBe('Card');
  });

  it('reports interpolation, directive and prop expression regions with offsets', () => {
    const text = `<Btn label="title()" @click="save(x)">{{ count() }}</Btn>`;
    const { regions } = walkTemplateRegions(text);
    const byKind = (k: string) => regions.filter(r => r.kind === k);
    expect(byKind('interpolation')[0].expr).toBe(' count() ');
    expect(byKind('directive')[0].expr).toBe('save(x)');
    expect(byKind('prop')[0].expr).toBe('title()');
    for (const r of regions) {
      expect(text.slice(r.base, r.base + r.expr.length)).toBe(r.expr);
    }
  });

  it('skips literal-value directives on elements and literal component attrs', () => {
    // lowercase element: only interpolations + directives are scanned (no prop branch)
    const exprs = walkTemplateRegions(
      `<img @defer="visible" @load="onLoad()">`
    ).regions.map(r => r.expr);
    expect(exprs).toContain('onLoad()');
    expect(exprs).not.toContain('visible');

    // component: class/data-/aria- props are never scanned as expressions
    const propExprs = walkTemplateRegions(
      `<Card class="hero" data-id="7" title="heading()">`
    ).regions.map(r => r.expr);
    expect(propExprs).toContain('heading()');
    expect(propExprs).not.toContain('hero');
    expect(propExprs).not.toContain('7');
  });

  it('scans the @for track attribute as an expression, with offsets', () => {
    const text = `<li @for="(item, i) of rows()" track="rowKey(item)">{{ item.name }}</li>`;
    const { regions } = walkTemplateRegions(text);
    const track = regions.find(r => r.expr === 'rowKey(item)');
    expect(track).toBeDefined();
    expect(track!.kind).toBe('directive');
    expect(text.slice(track!.base, track!.base + track!.expr.length)).toBe(
      'rowKey(item)'
    );
  });

  it('ignores track outside @for and track-like attribute names', () => {
    const noFor = walkTemplateRegions(
      `<track src="captions.vtt" data-track="skip">`
    ).regions.map(r => r.expr);
    expect(noFor).not.toContain('captions.vtt');
    expect(noFor).not.toContain('skip');
  });
});

describe('collectTemplateIdentifiers', () => {
  it('collects tag names and expression identifiers, ignoring literals', () => {
    const ids = collectTemplateIdentifiers(
      `<Card @click="save(value)" class="c">{{ total() }}</Card>`
    );
    expect(ids.has('Card')).toBe(true);
    expect(ids.has('save')).toBe(true);
    expect(ids.has('value')).toBe(true);
    expect(ids.has('total')).toBe(true);
    expect(ids.has('c')).toBe(false);
  });

  it('ignores tags and interpolations inside HTML comments', () => {
    const ids = collectTemplateIdentifiers(
      `<Live @click="real()" />
       <!-- <Dead onClick="ghost()" /> {{ phantom() }} -->
       {{ real() }}`
    );
    expect(ids.has('Live')).toBe(true);
    expect(ids.has('real')).toBe(true);
    expect(ids.has('Dead')).toBe(false);
    expect(ids.has('ghost')).toBe(false);
    expect(ids.has('phantom')).toBe(false);
  });
});

describe('collectExpressionIdentifiers', () => {
  it('collects expression identifiers but omits component tag names', () => {
    const ids = collectExpressionIdentifiers(
      `<Card @click="save(value)">{{ total() }}</Card>`
    );
    expect(ids.has('save')).toBe(true);
    expect(ids.has('value')).toBe(true);
    expect(ids.has('total')).toBe(true);
    expect(ids.has('Card')).toBe(false);
  });
});

describe('maskHtmlComments', () => {
  it('blanks comment bodies while preserving length, newlines and offsets', () => {
    const input = 'a<!-- x\ny -->b';
    const masked = maskHtmlComments(input);
    expect(masked).toHaveLength(input.length);
    // outside-comment chars untouched at their original offsets
    expect(masked[input.indexOf('a')]).toBe('a');
    expect(masked[input.indexOf('b')]).toBe('b');
    // comment body blanked, newline preserved
    expect(masked).not.toMatch(/[xy]/);
    expect(masked.split('\n')).toHaveLength(2);
  });
});

describe('maskStrings', () => {
  it('preserves length so offsets stay aligned', () => {
    const masked = maskStrings("x + 'abc' + y");
    expect(masked).toHaveLength("x + 'abc' + y".length);
    expect(masked).toBe('x +       + y');
  });
});

describe('matchInterpolations', () => {
  // @codex:example pithy.tooling.template-parse
  it('returns each interpolation body with the offset of its opening braces', () => {
    const text = 'a {{ x() }} b {{ y }}';
    expect(matchInterpolations(text)).toEqual([
      { expr: ' x() ', index: 2 },
      { expr: ' y ', index: 14 },
    ]);
  });

  it('matches multi-line interpolation bodies', () => {
    const matches = matchInterpolations('{{\n  total()\n}}');
    expect(matches).toHaveLength(1);
    expect(matches[0].expr).toBe('\n  total()\n');
  });

  it('keeps object-literal braces inside a single interpolation', () => {
    const matches = matchInterpolations('{{ {a: b} }}');
    expect(matches).toHaveLength(1);
    expect(matches[0].expr).toBe(' {a: b} ');
  });

  it('does not share lastIndex state across calls', () => {
    const text = '{{ a }} {{ b }}';
    const first = matchInterpolations(text);
    const second = matchInterpolations(text);
    expect(second).toEqual(first);
    expect(second).toHaveLength(2);
  });
});

describe('KNOWN_DIRECTIVE_NAMES', () => {
  it('includes structural, binding, router, and lazy directive names', () => {
    for (const name of [
      'if',
      'else',
      'else-if',
      'switch',
      'case',
      'default',
      'for',
      'ref',
      'bind',
      'error',
      'fallback',
      'routerOutlet',
      'routerLink',
      'defer',
      'defer-priority',
      'defer-timeout',
      'load',
      'placeholder',
      'when',
    ]) {
      expect(KNOWN_DIRECTIVE_NAMES.has(name)).toBe(true);
    }
  });

  it('excludes DOM event names', () => {
    expect(KNOWN_DIRECTIVE_NAMES.has('click')).toBe(false);
    expect(KNOWN_DIRECTIVE_NAMES.has('input')).toBe(false);
    expect(KNOWN_DIRECTIVE_NAMES.has('submit')).toBe(false);
  });

  it('is a superset of LITERAL_VALUE_DIRECTIVES', () => {
    for (const name of [
      'defer',
      'routerLink',
      'defer-priority',
      'defer-timeout',
    ]) {
      expect(KNOWN_DIRECTIVE_NAMES.has(name)).toBe(true);
    }
  });
});

describe('extractIdentifierLiteral', () => {
  it('extracts the identifier from a quoted string literal', () => {
    expect(extractIdentifierLiteral("'item'")).toBe('item');
    expect(extractIdentifierLiteral('"thing"')).toBe('thing');
  });

  it('returns undefined for a bare (non-quoted) expression', () => {
    expect(extractIdentifierLiteral('item')).toBeUndefined();
  });

  it('returns undefined for a quoted value that is not a valid identifier', () => {
    expect(extractIdentifierLiteral("'123'")).toBeUndefined();
  });

  it('returns undefined for a quoted reserved word', () => {
    expect(extractIdentifierLiteral("'for'")).toBeUndefined();
  });

  it('returns undefined for undefined or empty input', () => {
    expect(extractIdentifierLiteral(undefined)).toBeUndefined();
    expect(extractIdentifierLiteral('')).toBeUndefined();
  });
});
