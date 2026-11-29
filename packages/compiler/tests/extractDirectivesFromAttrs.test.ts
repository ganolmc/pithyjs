/**
 * extractDirectivesFromAttrs Tests
 *
 * Tests directive extraction from HTML attributes, including
 * lowercase router directives (parse5 lowercases all attribute names)
 */

import { describe, it, expect, vi } from 'vitest';
import { extractDirectivesFromAttrs } from '../src/parse/extractDirectivesFromAttrs';
import { parseFragment } from 'parse5';
import { extractOriginalAttributeNames } from '../src/parse/extractOriginalTagNames';
import { parseTemplate } from '../src/parse/parseTemplate';
import type { PithyNode } from '../src/parse/types';

describe('extractDirectivesFromAttrs', () => {
  describe('router directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle @routerOutlet (camelCase)', () => {
      const attrs = { '@routerOutlet': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerOutlet).toBe(true);
    });

    it('should handle @routeroutlet (lowercase - as parse5 outputs)', () => {
      // parse5 lowercases all attribute names, so @routerOutlet becomes @routeroutlet
      const attrs = { '@routeroutlet': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerOutlet).toBe(true);
    });

    it('should handle @routerLink (camelCase)', () => {
      const attrs = { '@routerLink': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerLink).toBe(true);
    });

    it('should handle @routerlink (lowercase - as parse5 outputs)', () => {
      // parse5 lowercases all attribute names, so @routerLink becomes @routerlink
      const attrs = { '@routerlink': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerLink).toBe(true);
    });

    it('should handle @routerLink with value', () => {
      const attrs = { '@routerLink': 'some-option' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerLink).toBe('some-option');
    });

    it('should handle @routerlink with value (lowercase)', () => {
      const attrs = { '@routerlink': 'some-option' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.routerLink).toBe('some-option');
    });
  });

  describe('control flow directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle @if directive', () => {
      const attrs = { '@if': 'condition()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.if).toBe('condition()');
    });

    it('should handle @else directive', () => {
      const attrs = { '@else': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.else).toBe(true);
    });

    it('should handle @else-if directive', () => {
      const attrs = { '@else-if': 'otherCondition()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.elseIf).toBe('otherCondition()');
    });

    it('should handle @elseIf directive (camelCase)', () => {
      const attrs = { '@elseIf': 'condition' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.elseIf).toBe('condition');
    });

    it('should handle @elseif directive (lowercase - as parse5 outputs)', () => {
      const attrs = { '@elseif': 'condition' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.elseIf).toBe('condition');
    });

    // @codex:example pithy.compiler.directive-extractor
    it('should handle @for directive', () => {
      const attrs = { '@for': '(item, i) of items' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.for).toBeDefined();
      expect(directives.for?.itemVar).toBe('item');
      expect(directives.for?.indexVar).toBe('i');
      expect(directives.for?.collectionExpr).toBe('items');
    });

    it('should handle @switch directive', () => {
      const attrs = { '@switch': 'value()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.switch).toBe('value()');
    });

    it('should handle @case directive', () => {
      const attrs = { '@case': "'option1'" };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.case).toBe("'option1'");
    });
  });

  describe('lazy loading directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle @defer directive with visible', () => {
      const attrs = { '@defer': 'visible' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.defer).toBe('visible');
    });

    it('should handle @defer directive with when', () => {
      const attrs = { '@defer': 'when' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.defer).toBe('when');
    });

    it('should handle @load directive', () => {
      const attrs = { '@load': 'LazyComponent' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.load).toBe('LazyComponent');
    });

    it('should handle @when directive', () => {
      const attrs = { '@when': 'showComponent()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.when).toBe('showComponent()');
    });
  });

  describe('event directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should extract @click as event', () => {
      const attrs = { '@click': 'handleClick()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.events?.click).toBe('handleClick()');
    });

    it('should extract @submit as event', () => {
      const attrs = { '@submit': 'handleSubmit($event)' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.events?.submit).toBe('handleSubmit($event)');
    });

    it('should extract multiple events', () => {
      const attrs = {
        '@click': 'handleClick()',
        '@mouseover': 'handleHover()',
      };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.events?.click).toBe('handleClick()');
      expect(directives.events?.mouseover).toBe('handleHover()');
    });
  });

  describe('bound attributes', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle [attr] syntax', () => {
      const attrs = { '[disabled]': '!enabled()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.bound?.disabled).toBe('!enabled()');
    });

    it('should handle [class.name] syntax', () => {
      const attrs = { '[class.active]': 'isActive()' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.classMap?.active).toBe('isActive()');
    });
  });

  describe('ref and bind directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle @ref directive', () => {
      const attrs = { '@ref': 'inputRef' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.ref).toBe('inputRef');
    });

    it('should handle @bind directive', () => {
      const attrs = { '@bind': 'formValue' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.bind).toBe('formValue');
    });
  });

  describe('error boundary directives', () => {
    // @codex:example pithy.compiler.directive-extractor
    it('should handle @error directive', () => {
      const attrs = { '@error': 'errorSignal' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.error).toBe('errorSignal');
    });

    it('should handle @fallback directive', () => {
      const attrs = { '@fallback': '' };
      const directives = extractDirectivesFromAttrs(attrs);
      expect(directives.fallback).toBe(true);
    });
  });

  describe('[style.prop]', () => {
    const style = (name: string) =>
      extractDirectivesFromAttrs(
        { [name.toLowerCase()]: 'v()' },
        { [name.toLowerCase()]: name }
      );

    it.each([
      ['[style.width]', 'width'],
      ['[style.background-color]', 'background-color'],
      ['[style.fontSize]', 'font-size'],
      ['[style.WebkitTransform]', '-webkit-transform'],
      ['[style.--myVar]', '--myVar'],
    ])('maps %s to the %s property', (name, prop) => {
      const directives = style(name);
      expect(directives.styleMap).toEqual({ [prop]: 'v()' });
      expect(directives.bound).toBeUndefined();
    });

    it('falls back to the lowercased name without the original spelling', () => {
      expect(
        extractDirectivesFromAttrs({ '[style.fontsize]': 'v()' }).styleMap
      ).toEqual({ fontsize: 'v()' });
    });

    it.each(["[style.a'b]", '[style.]', '[style.1x]'])(
      'warns about and ignores %s',
      name => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const directives = style(name);
        expect(directives.styleMap).toBeUndefined();
        expect(directives.bound).toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
      }
    );
  });
});

describe('extractOriginalAttributeNames', () => {
  it('stays linear on a long run of whitespace', () => {
    const start = performance.now();
    extractOriginalAttributeNames('<a' + ' '.repeat(50000));
    expect(performance.now() - start).toBeLessThan(200);
  });
});

describe('[class.…] spelling', () => {
  const classMaps = (
    template: string,
    options: Parameters<typeof parseTemplate>[2] = {}
  ) => {
    const maps: Record<string, string>[] = [];
    const visit = (n: PithyNode) => {
      if (n.type === 'element') maps.push(n.directives?.classMap ?? {});
      n.children?.forEach(visit);
    };
    parseTemplate(template, parseFragment, options).nodes.forEach(visit);
    return maps;
  };

  it('reads each element its own spelling', () => {
    expect(
      classMaps('<p [class.isActive]="a()"></p><p [class.isactive]="b()"></p>')
    ).toEqual([{ isActive: 'a()' }, { isactive: 'b()' }]);
  });

  it('reads the spelling on a component tag and without source spans', () => {
    expect(
      classMaps('<Card [class.isHot]="h()"></Card>', {
        importedIdentifiers: new Set(['Card']),
        withSource: false,
      })
    ).toEqual([{ isHot: 'h()' }]);
  });
});

describe('[style.…] spelling', () => {
  const styleMaps = (
    template: string,
    options: Parameters<typeof parseTemplate>[2] = {}
  ) => {
    const maps: Record<string, string>[] = [];
    const visit = (n: PithyNode) => {
      if (n.type === 'element') maps.push(n.directives?.styleMap ?? {});
      n.children?.forEach(visit);
    };
    parseTemplate(template, parseFragment, options).nodes.forEach(visit);
    return maps;
  };

  it('reads each element its own spelling', () => {
    expect(
      styleMaps(
        '<p [style.--Accent]="a()"></p><p [style.--accent]="b()"></p>' +
          '<p [style.fontsize]="c()"></p><p [style.fontSize]="d()"></p>'
      )
    ).toEqual([
      { '--Accent': 'a()' },
      { '--accent': 'b()' },
      { fontsize: 'c()' },
      { 'font-size': 'd()' },
    ]);
  });

  it.each([
    `<p [title]="a > b ? 'x' : 'y'" [style.fontSize]="s()">x</p>`,
    '<p title="a [style.FontSize]=b" [style.fontSize]="s()">x</p>',
    `<p data-x=a='c [style.fontSize]="s()">x</p>`,
    '<p id="a"[style.fontSize]="s()">x</p>',
    '<br/ [style.fontSize]="s()">',
  ])('takes the spelling the tokenizer saw: %s', template => {
    expect(styleMaps(template).at(-1)).toEqual({ 'font-size': 's()' });
  });

  it('reads the spelling on a component tag and without source spans', () => {
    expect(
      styleMaps('<Card [style.fontSize]="s()"></Card>', {
        importedIdentifiers: new Set(['Card']),
        withSource: false,
      })
    ).toEqual([{ 'font-size': 's()' }]);
  });

  it('keeps the case of a non-ASCII custom property', () => {
    expect(
      styleMaps('<p [style.--myCafé]="v()" [style.--Ünï]="w()">x</p>')
    ).toEqual([{ '--myCafé': 'v()', '--Ünï': 'w()' }]);
  });
});
