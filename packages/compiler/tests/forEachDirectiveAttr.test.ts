import { describe, it, expect } from 'vitest';
import {
  DIRECTIVE_ATTR_PREFIXES,
  DIRECTIVE_ATTRS,
  forEachDirectiveAttr,
  forEachDomDirectiveAttr,
  isDirectiveAttr,
} from '../src/directives';
import { KNOWN_DIRECTIVE_NAMES } from '@pithyjs/template-parse';
import type { ParsedDirectives } from '../src/parse/types';

/** Collect all (attr, value) pairs from forEachDirectiveAttr into a Map. */
function collect(d: ParsedDirectives): Map<string, string> {
  const map = new Map<string, string>();
  forEachDirectiveAttr(d, (attr, value) => map.set(attr, value));
  return map;
}

describe('forEachDirectiveAttr', () => {
  it('produces no callbacks for empty directives', () => {
    const map = collect({});
    expect(map.size).toBe(0);
  });

  // ─── Event handlers ──────────────────────────────────────────────────────

  // @codex:example pithy.compiler.directives
  it('maps event handlers to data-on-{event}', () => {
    const map = collect({ events: { click: 'onClick()' } });
    expect(map.get('data-on-click')).toBe('onClick()');
  });

  it('maps multiple events', () => {
    const map = collect({
      events: { click: 'a()', mouseenter: 'b()', keydown: 'c()' },
    });
    expect(map.get('data-on-click')).toBe('a()');
    expect(map.get('data-on-mouseenter')).toBe('b()');
    expect(map.get('data-on-keydown')).toBe('c()');
    expect(map.size).toBe(3);
  });

  it('preserves event modifier syntax in event name', () => {
    const map = collect({ events: { 'click.prevent': 'fn()' } });
    expect(map.get('data-on-click.prevent')).toBe('fn()');
  });

  // ─── Bound attributes ────────────────────────────────────────────────────

  it('maps bound attributes to data-bind-{attr}', () => {
    const map = collect({ bound: { disabled: '!ok()' } });
    expect(map.get('data-bind-disabled')).toBe('!ok()');
  });

  it('maps multiple bound attributes', () => {
    const map = collect({ bound: { disabled: 'a()', value: 'b()' } });
    expect(map.get('data-bind-disabled')).toBe('a()');
    expect(map.get('data-bind-value')).toBe('b()');
  });

  // ─── Class toggles ───────────────────────────────────────────────────────

  // @codex:example pithy.compiler.directives
  it('maps classMap to data-class-toggle-{name}', () => {
    const map = collect({ classMap: { active: 'isActive()' } });
    expect(map.get('data-class-toggle-active')).toBe('isActive()');
  });

  it('maps multiple class toggles', () => {
    const map = collect({ classMap: { active: 'a()', error: 'b()' } });
    expect(map.get('data-class-toggle-active')).toBe('a()');
    expect(map.get('data-class-toggle-error')).toBe('b()');
  });

  // ─── Style bindings ─────────────────────────────────────────────────────

  it('maps styleMap to data-style-{property}', () => {
    const map = collect({ styleMap: { color: 'getColor()' } });
    expect(map.get('data-style-color')).toBe('getColor()');
  });

  it('maps multiple style bindings', () => {
    const map = collect({ styleMap: { color: 'c()', fontSize: 'fs()' } });
    expect(map.get('data-style-color')).toBe('c()');
    expect(map.get('data-style-fontSize')).toBe('fs()');
  });

  // ─── Dynamic classes ─────────────────────────────────────────────────────

  it('maps classes to data-classes', () => {
    const map = collect({ classes: '{ active: cond }' });
    expect(map.get('data-classes')).toBe('{ active: cond }');
  });

  // ─── Ref ──────────────────────────────────────────────────────────────────

  it('maps ref to data-ref', () => {
    const map = collect({ ref: 'myRef' });
    expect(map.get('data-ref')).toBe('myRef');
  });

  // ─── Two-way bind ─────────────────────────────────────────────────────────

  it('maps bind to data-bind', () => {
    const map = collect({ bind: 'model' });
    expect(map.get('data-bind')).toBe('model');
  });

  // ─── Error boundary ──────────────────────────────────────────────────────

  it('maps error to data-error', () => {
    const map = collect({ error: 'errSignal' });
    expect(map.get('data-error')).toBe('errSignal');
  });

  // ─── Fallback ─────────────────────────────────────────────────────────────

  it('maps fallback to data-fallback with empty value', () => {
    const map = collect({ fallback: true });
    expect(map.get('data-fallback')).toBe('');
  });

  // ─── Router directives ───────────────────────────────────────────────────

  it('maps routerOutlet to data-router-outlet with empty value', () => {
    const map = collect({ routerOutlet: true });
    expect(map.get('data-router-outlet')).toBe('');
  });

  it('maps routerLink string to data-router-link', () => {
    const map = collect({ routerLink: '/about' });
    expect(map.get('data-router-link')).toBe('/about');
  });

  it('maps routerLink boolean to data-router-link with empty value', () => {
    const map = collect({ routerLink: true });
    expect(map.get('data-router-link')).toBe('');
  });

  // ─── Lazy loading directives ──────────────────────────────────────────────

  // @codex:example pithy.compiler.directives
  it('maps defer to data-defer', () => {
    const map = collect({ defer: 'visible' });
    expect(map.get('data-defer')).toBe('visible');
  });

  it('maps load to data-load', () => {
    const map = collect({ load: 'MyComponent' });
    expect(map.get('data-load')).toBe('MyComponent');
  });

  it('maps placeholder to data-placeholder', () => {
    const map = collect({ placeholder: 'Skeleton' });
    expect(map.get('data-placeholder')).toBe('Skeleton');
  });

  it('maps when to data-when', () => {
    const map = collect({ when: 'isReady()' });
    expect(map.get('data-when')).toBe('isReady()');
  });

  it('maps deferPriority to data-defer-priority', () => {
    const map = collect({ deferPriority: 'high' });
    expect(map.get('data-defer-priority')).toBe('high');
  });

  it('maps deferTimeout to data-defer-timeout as string', () => {
    const map = collect({ deferTimeout: 5000 });
    expect(map.get('data-defer-timeout')).toBe('5000');
  });

  it('maps deferTimeout 0 correctly', () => {
    const map = collect({ deferTimeout: 0 });
    expect(map.get('data-defer-timeout')).toBe('0');
  });

  // ─── Combined directives ─────────────────────────────────────────────────

  // @codex:example pithy.compiler.directives
  it('maps all directive types simultaneously', () => {
    const map = collect({
      events: { click: 'fn()' },
      bound: { disabled: 'off()' },
      classMap: { active: 'on()' },
      styleMap: { color: 'c()' },
      classes: 'cls',
      ref: 'r',
      bind: 'v',
      error: 'e',
      fallback: true,
      routerOutlet: true,
      routerLink: '/x',
      defer: 'when',
      load: 'C',
      placeholder: 'P',
      when: 'w()',
      deferPriority: 'low',
      deferTimeout: 100,
    });

    expect(map.get('data-on-click')).toBe('fn()');
    expect(map.get('data-bind-disabled')).toBe('off()');
    expect(map.get('data-class-toggle-active')).toBe('on()');
    expect(map.get('data-style-color')).toBe('c()');
    expect(map.get('data-classes')).toBe('cls');
    expect(map.get('data-ref')).toBe('r');
    expect(map.get('data-bind')).toBe('v');
    expect(map.get('data-error')).toBe('e');
    expect(map.get('data-fallback')).toBe('');
    expect(map.get('data-router-outlet')).toBe('');
    expect(map.get('data-router-link')).toBe('/x');
    expect(map.get('data-defer')).toBe('when');
    expect(map.get('data-load')).toBe('C');
    expect(map.get('data-placeholder')).toBe('P');
    expect(map.get('data-when')).toBe('w()');
    expect(map.get('data-defer-priority')).toBe('low');
    expect(map.get('data-defer-timeout')).toBe('100');
    expect(map.size).toBe(17);
  });

  // ─── Falsy-but-defined values ─────────────────────────────────────────────

  it('does not emit fallback when undefined', () => {
    const map = collect({});
    expect(map.has('data-fallback')).toBe(false);
  });

  it('does not emit routerOutlet when undefined', () => {
    const map = collect({});
    expect(map.has('data-router-outlet')).toBe(false);
  });

  it('does not emit deferTimeout when undefined', () => {
    const map = collect({});
    expect(map.has('data-defer-timeout')).toBe(false);
  });
});

describe('isDirectiveAttr', () => {
  /** Canonical ParsedDirectives key for the parse5-lowercased and hyphenated aliases. */
  const ALIASES: Record<string, string> = {
    elseif: 'elseIf',
    'else-if': 'elseIf',
    routeroutlet: 'routerOutlet',
    routerlink: 'routerLink',
    'defer-priority': 'deferPriority',
    'defer-timeout': 'deferTimeout',
  };

  // Structural directives reach the runtime as anchors and expanded subtrees,
  // never as a data-* attribute, so they have nothing for these emitters to emit.
  const NO_DATA_ATTR = new Set([
    'if',
    'else',
    'elseIf',
    'switch',
    'case',
    'default',
    'for',
  ]);

  // Every directive field populated, so both emitters cover their whole surface.
  const ALL_DIRECTIVES: ParsedDirectives = {
    events: { click: 'fn()' },
    bound: { disabled: 'off()' },
    classMap: { active: 'on()' },
    styleMap: { color: 'c()' },
    classes: 'cls',
    ref: 'r',
    bind: 'v',
    error: 'e',
    fallback: true,
    routerOutlet: true,
    routerLink: '/x',
    defer: 'when',
    load: 'C',
    placeholder: 'P',
    when: 'w()',
    deferPriority: 'low',
    deferTimeout: 100,
  };

  function emittedAttrs(): Set<string> {
    const attrs = new Set<string>();
    forEachDirectiveAttr(ALL_DIRECTIVES, attr => attrs.add(attr));
    forEachDomDirectiveAttr(ALL_DIRECTIVES, attr => attrs.add(attr));
    return attrs;
  }

  it('populates every directive KNOWN_DIRECTIVE_NAMES declares', () => {
    const populated = new Set(Object.keys(ALL_DIRECTIVES));
    for (const name of KNOWN_DIRECTIVE_NAMES) {
      const key = ALIASES[name] ?? name;
      if (NO_DATA_ATTR.has(key)) continue;
      expect(populated.has(key), key).toBe(true);
    }
  });

  it('matches every attribute the emitters produce', () => {
    for (const attr of emittedAttrs()) {
      expect(isDirectiveAttr(attr), attr).toBe(true);
    }
  });

  it('declares no exact name the emitters never produce', () => {
    const emitted = emittedAttrs();
    for (const attr of DIRECTIVE_ATTRS) {
      expect(emitted.has(attr), attr).toBe(true);
    }
  });

  it('declares no prefix the emitters never produce', () => {
    const emitted = Array.from(emittedAttrs());
    for (const prefix of DIRECTIVE_ATTR_PREFIXES) {
      expect(
        emitted.some(attr => attr.startsWith(prefix) && attr !== prefix),
        prefix
      ).toBe(true);
    }
  });

  it('rejects author-written data attributes', () => {
    expect(isDirectiveAttr('data-testid')).toBe(false);
    expect(isDirectiveAttr('data-state')).toBe(false);
    expect(isDirectiveAttr('data-binding')).toBe(false);
    expect(isDirectiveAttr('data-router')).toBe(false);
  });
});
