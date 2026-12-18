import { describe, it, expect, vi } from 'vitest';
import type { PithyNode } from '../../compiler/src';
import {
  serializeNode,
  createSerializeContext,
} from '../../template-transform/src/aotCodegen/serializeNode';
import {
  generateBindings,
  serializeBindings,
} from '../../template-transform/src/aotCodegen/generateBindings';
import { generateDomFactory } from '../../template-transform/src/aotCodegen/generateDomFactory';
import { escapeJS } from '../../template-transform/src/aotCodegen/utils';
import {
  collectIfChain,
  stripStructuralDirective,
  isDefaultCase,
  isStructuralNode,
} from '../../template-transform/src/aotCodegen/structuralCodegen';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Deterministic auto-increment counter for default nodeIds. */
let _nextId = 0;
const nextId = () => `r${_nextId++}`;

/** Shorthand: text node */
const txt = (
  content: string,
  opts: {
    parentId?: string;
    nodeId?: string;
    interpolations?: PithyNode['interpolations'];
  } = {}
): PithyNode => ({
  type: 'text',
  textContent: content,
  parentId: opts.parentId,
  nodeId: opts.nodeId ?? nextId(),
  interpolations: opts.interpolations,
});

/** Shorthand: element node */
const el = (
  tag: string,
  opts: {
    nodeId?: string;
    parentId?: string;
    attrs?: Record<string, string>;
    originalAttrs?: Record<string, string>;
    directives?: PithyNode['directives'];
    children?: PithyNode[];
    isComponent?: boolean;
  } = {}
): PithyNode => ({
  type: 'element',
  tagName: tag.toLowerCase(),
  originalTagName: tag,
  nodeId: opts.nodeId ?? nextId(),
  parentId: opts.parentId,
  attrs: opts.attrs,
  originalAttrs: opts.originalAttrs,
  directives: opts.directives,
  children: opts.children,
  isComponent: opts.isComponent,
});

// ─── serializeNode ────────────────────────────────────────────────────────────

describe('serializeNode', () => {
  // @codex:example pithy.aot.serialize-node
  it('serializes a text node', () => {
    const ctx = createSerializeContext();
    const result = serializeNode(txt('Hello world'), ctx);

    expect(result).not.toBeNull();
    expect(result!.varName).toBe('t0');
    expect(ctx.lines).toHaveLength(1);
    expect(ctx.lines[0]).toBe(
      "const t0=document.createTextNode('Hello world');"
    );
  });

  // @codex:example pithy.aot.serialize-node
  it('serializes a simple element', () => {
    const ctx = createSerializeContext();
    const node = el('div', { nodeId: 'r0' });
    const result = serializeNode(node, ctx);

    expect(result).not.toBeNull();
    expect(result!.varName).toBe('e0');
    expect(ctx.lines).toContain("const e0=document.createElement('div');");
    expect(ctx.lines).toContain("e0.setAttribute('data-pid','r0');");
  });

  it('applies static attributes', () => {
    const ctx = createSerializeContext();
    const node = el('button', {
      nodeId: 'r0',
      attrs: { class: 'btn primary', type: 'submit' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("e0.setAttribute('class','btn primary');");
    expect(code).toContain("e0.setAttribute('type','submit');");
  });

  it('uses original attribute casing', () => {
    const ctx = createSerializeContext();
    const node = el('svg', {
      nodeId: 'r0',
      attrs: { viewbox: '0 0 100 100' },
      originalAttrs: { viewbox: 'viewBox' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("e0.setAttribute('viewBox','0 0 100 100');");
  });

  it('skips directive attributes (@ and [])', () => {
    const ctx = createSerializeContext();
    const node = el('input', {
      nodeId: 'r0',
      attrs: { '@click': 'handle()', '[disabled]': 'isOff()', type: 'text' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('@click');
    expect(code).not.toContain('[disabled]');
    expect(code).toContain("e0.setAttribute('type','text');");
  });

  it('creates SVG elements with createElementNS', () => {
    const ctx = createSerializeContext();
    const node = el('circle', { nodeId: 'r0' });
    serializeNode(node, ctx);

    expect(ctx.lines[0]).toContain(
      "document.createElementNS('http://www.w3.org/2000/svg','circle')"
    );
  });

  it('sets scope ID attribute', () => {
    const ctx = createSerializeContext('pithy-abc123');
    const node = el('div', { nodeId: 'r0' });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("e0.setAttribute('data-scope-pithy-abc123','');");
  });

  it('increments variable counters across multiple calls', () => {
    const ctx = createSerializeContext();
    serializeNode(el('div', { nodeId: 'r0' }), ctx);
    serializeNode(txt('hello'), ctx);
    serializeNode(el('span', { nodeId: 'r1' }), ctx);
    serializeNode(txt('world'), ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain('const e0=');
    expect(code).toContain('const t0=');
    expect(code).toContain('const e1=');
    expect(code).toContain('const t1=');
  });

  // @codex:example pithy.aot.serialize-node
  it('serializes children and appends them', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      children: [
        txt('Hello '),
        el('span', { nodeId: 'r1', children: [txt('World')] }),
      ],
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    // Parent div appends both children
    expect(code).toContain('e0.append(t0,e1);');
    // Span appends its text child
    expect(code).toContain('e1.appendChild(t1);');
  });

  it('does NOT emit directive data-* attributes (Phase 6: removed transitional attrs)', () => {
    const ctx = createSerializeContext();
    const node = el('button', {
      nodeId: 'r0',
      directives: { events: { click: 'increment()' } },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    // Phase 6: data-* directive attrs are no longer emitted in AOT output.
    // applyBindings reads from descriptors instead.
    expect(code).not.toContain('data-on-click');
    expect(code).toContain('data-pid'); // data-pid is still emitted
  });

  it('does NOT emit bound attribute data-* attrs', () => {
    const ctx = createSerializeContext();
    const node = el('button', {
      nodeId: 'r0',
      directives: { bound: { disabled: '!enabled()' } },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('data-bind-disabled');
  });

  it('does NOT emit class toggle data-* attrs', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { classMap: { active: 'isActive()' } },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('data-class-toggle-active');
  });

  it('does NOT emit ref data-* attr', () => {
    const ctx = createSerializeContext();
    const node = el('input', {
      nodeId: 'r0',
      directives: { ref: 'inputRef' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('data-ref');
  });

  it('does NOT emit two-way bind data-* attr', () => {
    const ctx = createSerializeContext();
    const node = el('input', {
      nodeId: 'r0',
      directives: { bind: 'nameSignal' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain("setAttribute('data-bind'");
  });

  it('returns null for slot nodes (Phase 3)', () => {
    const ctx = createSerializeContext();
    const node: PithyNode = { type: 'slot', slotName: 'default', nodeId: 'r0' };
    const result = serializeNode(node, ctx);
    expect(result).toBeNull();
  });

  it('throws on @for directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { for: { itemVar: 'item', collectionExpr: 'items()' } },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @for directive reached serializeNode'
    );
  });

  it('throws on @if directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { if: 'visible()' },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @if directive reached serializeNode'
    );
  });

  it('throws on @switch directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { switch: 'status()' },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @switch directive reached serializeNode'
    );
  });

  it('escapes special characters in text content', () => {
    const ctx = createSerializeContext();
    serializeNode(txt('it\'s a "test"\nnewline'), ctx);

    const code = ctx.lines[0];
    // Single quotes are escaped (inside single-quoted JS string)
    expect(code).toContain("it\\'s a ");
    // Newlines are escaped
    expect(code).toContain('\\n');
    // Double quotes don't need escaping inside single-quoted strings
    expect(code).toContain('"test"');
  });

  it('handles single child with appendChild', () => {
    const ctx = createSerializeContext();
    const node = el('p', {
      nodeId: 'r0',
      children: [txt('Only child')],
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain('e0.appendChild(t0);');
    expect(code).not.toContain('e0.append(');
  });

  it('handles element with no children', () => {
    const ctx = createSerializeContext();
    const node = el('br', { nodeId: 'r0' });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('appendChild');
    expect(code).not.toContain('append');
  });

  it('handles text node with undefined textContent', () => {
    const ctx = createSerializeContext();
    const node: PithyNode = { type: 'text', nodeId: 'r0' };
    const result = serializeNode(node, ctx);

    expect(result).not.toBeNull();
    expect(ctx.lines[0]).toBe("const t0=document.createTextNode('');");
  });

  it('throws on @else-if directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { elseIf: 'other()' },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @else-if directive reached serializeNode'
    );
  });

  it('throws on @else directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { else: true },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @else directive reached serializeNode'
    );
  });

  it('throws on @case directive (defense-in-depth)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { case: 'active' },
    });
    expect(() => serializeNode(node, ctx)).toThrow(
      'AOT: @case directive reached serializeNode'
    );
  });

  it('omits data-pid when nodeId is absent and no data-pid in attrs', () => {
    const ctx = createSerializeContext();
    const node: PithyNode = {
      type: 'element',
      tagName: 'div',
    };
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("document.createElement('div')");
    expect(code).not.toContain('data-pid');
  });

  it('falls back to data-pid from attrs when nodeId is absent', () => {
    const ctx = createSerializeContext();
    const node: PithyNode = {
      type: 'element',
      tagName: 'div',
      attrs: { 'data-pid': 'fallback-id', class: 'box' },
    };
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("e0.setAttribute('data-pid','fallback-id');");
  });

  it('sets data-pid even when directives are present (no directive data-* attrs)', () => {
    const ctx = createSerializeContext();
    const node = el('button', {
      nodeId: 'r0',
      directives: { events: { click: 'fn()' } },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    // data-pid is still emitted for binding resolution
    expect(code).toContain('data-pid');
    // But no directive data-* attributes
    expect(code).not.toContain('data-on-click');
  });

  it('falls back to div when both originalTagName and tagName are undefined', () => {
    const ctx = createSerializeContext();
    const node: PithyNode = {
      type: 'element',
      nodeId: 'r0',
    };
    serializeNode(node, ctx);

    expect(ctx.lines[0]).toBe("const e0=document.createElement('div');");
  });

  it('handles deeply nested tree (3+ levels)', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      children: [
        el('ul', {
          nodeId: 'r1',
          children: [
            el('li', {
              nodeId: 'r2',
              children: [
                el('a', {
                  nodeId: 'r3',
                  attrs: { href: '/link' },
                  children: [txt('Click')],
                }),
              ],
            }),
          ],
        }),
      ],
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("document.createElement('div')");
    expect(code).toContain("document.createElement('ul')");
    expect(code).toContain("document.createElement('li')");
    expect(code).toContain("document.createElement('a')");
    expect(code).toContain("document.createTextNode('Click')");
    // Verify correct parent-child relationships
    expect(code).toContain('e3.appendChild(t0);');
    expect(code).toContain('e2.appendChild(e3);');
    expect(code).toContain('e1.appendChild(e2);');
    expect(code).toContain('e0.appendChild(e1);');
  });

  it('does NOT emit any directive data-* attrs on element with multiple directives', () => {
    const ctx = createSerializeContext();
    const node = el('input', {
      nodeId: 'r0',
      directives: {
        events: { input: 'onInput()' },
        ref: 'myInput',
        bind: 'value',
        bound: { placeholder: 'hint()' },
        classMap: { focused: 'isFocused()' },
      },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    // Phase 6: NO directive data-* attrs in AOT output
    expect(code).not.toContain('data-on-input');
    expect(code).not.toContain('data-ref');
    expect(code).not.toContain("setAttribute('data-bind'");
    expect(code).not.toContain('data-bind-placeholder');
    expect(code).not.toContain('data-class-toggle-focused');
    // data-pid IS still emitted
    expect(code).toContain('data-pid');
  });

  it('carries [classes] on a descriptor, not a data attribute', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { classes: '{ active: cond }' },
    });
    serializeNode(node, ctx);

    expect(ctx.lines.join('\n')).not.toContain('data-classes');
    expect(generateBindings([node])).toEqual([
      { t: 'classes', pid: 'r0', expr: '{ active: cond }' },
    ]);
    expect(generateDomFactory([node], 'cls').code).toContain(
      "{t:'classes',pid:'r0',expr:'{ active: cond }'}"
    );
  });

  it('does NOT emit error directive data attribute', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { error: 'errorSignal' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('data-error');
  });

  // These three directives have no binding descriptor, so their consumers read
  // the attribute back off real DOM (bindErrorBoundary queries
  // `[data-fallback]`, Router.mount and bindRouterDirectives query the router
  // pair) — AOT must emit them even though it drops every other `@`-directive.
  // See directiveParity.test.ts for the completeness check that keeps the set honest.
  it('emits the fallback directive data attribute', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { fallback: true },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("setAttribute('data-fallback','')");
  });

  it('emits the routerOutlet directive data attribute', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { routerOutlet: true },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("setAttribute('data-router-outlet','')");
  });

  it('emits the routerLink directive data attribute', () => {
    const ctx = createSerializeContext();
    const node = el('a', {
      nodeId: 'r0',
      directives: { routerLink: '/about' },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).toContain("setAttribute('data-router-link','/about')");
  });

  it('does NOT emit defer/load/placeholder/when data-* attrs', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: {
        defer: 'visible',
        load: 'MyComponent',
        placeholder: 'Skeleton',
        when: 'isReady()',
        deferPriority: 'high',
        deferTimeout: 5000,
      },
    });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('data-defer');
    expect(code).not.toContain('data-load');
    expect(code).not.toContain('data-placeholder');
    expect(code).not.toContain('data-when');
    expect(code).not.toContain('data-defer-priority');
    expect(code).not.toContain('data-defer-timeout');
  });

  it('handles element with empty children array', () => {
    const ctx = createSerializeContext();
    const node = el('div', { nodeId: 'r0', children: [] });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    expect(code).not.toContain('appendChild');
    expect(code).not.toContain('.append(');
  });

  it('handles element with no attrs object', () => {
    const ctx = createSerializeContext();
    const node = el('div', { nodeId: 'r0' });
    serializeNode(node, ctx);

    const code = ctx.lines.join('\n');
    // Only createElement and data-pid, no setAttribute for regular attrs
    const setAttrCount = (code.match(/setAttribute/g) || []).length;
    expect(setAttrCount).toBe(1); // only data-pid
  });

  it('returns childVarNames in SerializedNode result', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      children: [txt('a'), el('span', { nodeId: 'r1' }), txt('b')],
    });
    const result = serializeNode(node, ctx);

    expect(result!.childVarNames).toEqual(['t0', 'e1', 't1']);
  });

  it('serializes isComponent: true nodes as regular elements (Phase 1)', () => {
    // Phase 1 treats component elements as regular elements.
    // Component-specific handling (props, slots, lifecycle) is Phase 3.
    const ctx = createSerializeContext();
    const node = el('MyWidget', {
      nodeId: 'r0',
      attrs: { title: 'Hello' },
      isComponent: true,
      children: [txt('slot content')],
    });
    const result = serializeNode(node, ctx);

    expect(result).not.toBeNull();
    const code = ctx.lines.join('\n');
    expect(code).toContain("document.createElement('MyWidget')");
    expect(code).toContain("setAttribute('title','Hello')");
    expect(code).toContain("document.createTextNode('slot content')");
  });
});

// ─── generateBindings ─────────────────────────────────────────────────────────

describe('generateBindings', () => {
  // @codex:example pithy.aot.generate-bindings
  it('extracts event handler descriptors', () => {
    const nodes = [
      el('button', {
        nodeId: 'r1',
        directives: { events: { click: 'increment()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'increment()',
    });
  });

  it('emits no event for an @-attribute with no handler, as dev binds none', () => {
    const nodes = [
      el('div', {
        nodeId: 'r1',
        directives: { events: { 'error-boundary': '', click: ' ' } },
      }),
    ];

    expect(generateBindings(nodes)).toEqual([]);
  });

  it('extracts event modifiers', () => {
    const nodes = [
      el('form', {
        nodeId: 'r1',
        directives: { events: { 'submit.prevent': 'handleSubmit()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'submit',
      expr: 'handleSubmit()',
      mods: ['prevent'],
    });
  });

  // @codex:example pithy.aot.generate-bindings
  it('extracts text interpolation descriptors', () => {
    const nodes = [
      el('p', {
        nodeId: 'r1',
        children: [
          txt('Count: {{ count() }}', {
            parentId: 'r1',
            interpolations: [
              { target: 'text', raw: '{{ count() }}', expression: 'count()' },
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);

    const interp = result.find(d => d.t === 'interp');
    expect(interp).toBeDefined();
    expect(interp).toEqual({
      t: 'interp',
      pid: 'r1',
      parts: [{ s: 'Count: ' }, { e: 'count()' }],
    });
  });

  it('handles multiple interpolations in one text node', () => {
    const nodes = [
      el('p', {
        nodeId: 'r2',
        children: [
          txt('{{ first() }} and {{ last() }}', {
            parentId: 'r2',
            interpolations: [
              { target: 'text', raw: '{{ first() }}', expression: 'first()' },
              { target: 'text', raw: '{{ last() }}', expression: 'last()' },
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);

    const interp = result.find(d => d.t === 'interp');
    expect(interp).toEqual({
      t: 'interp',
      pid: 'r2',
      parts: [{ e: 'first()' }, { s: ' and ' }, { e: 'last()' }],
    });
  });

  it('extracts class directive descriptors', () => {
    const nodes = [
      el('span', {
        nodeId: 'r3',
        directives: { classMap: { active: 'isActive()', error: 'hasError()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(2);
    expect(result).toContainEqual({
      t: 'class',
      pid: 'r3',
      name: 'active',
      expr: 'isActive()',
    });
    expect(result).toContainEqual({
      t: 'class',
      pid: 'r3',
      name: 'error',
      expr: 'hasError()',
    });
  });

  it('extracts style binding descriptors', () => {
    const nodes = [
      el('div', {
        nodeId: 'r3b',
        directives: { styleMap: { color: 'getColor()', fontSize: 'size()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(2);
    expect(result).toContainEqual({
      t: 'style',
      pid: 'r3b',
      prop: 'color',
      expr: 'getColor()',
    });
    expect(result).toContainEqual({
      t: 'style',
      pid: 'r3b',
      prop: 'fontSize',
      expr: 'size()',
    });
  });

  it('extracts bound attribute descriptors', () => {
    const nodes = [
      el('button', {
        nodeId: 'r4',
        directives: { bound: { disabled: '!enabled()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toEqual([
      { t: 'bound', pid: 'r4', attr: 'disabled', expr: '!enabled()' },
    ]);
  });

  // @codex:example pithy.aot.generate-bindings
  it('extracts ref descriptors', () => {
    const nodes = [
      el('input', { nodeId: 'r5', directives: { ref: 'inputRef' } }),
    ];
    const result = generateBindings(nodes);

    expect(result).toEqual([{ t: 'ref', pid: 'r5', name: 'inputRef' }]);
  });

  it('extracts two-way bind descriptors', () => {
    const nodes = [
      el('input', { nodeId: 'r6', directives: { bind: 'nameSignal' } }),
    ];
    const result = generateBindings(nodes);

    expect(result).toEqual([{ t: 'bind', pid: 'r6', expr: 'nameSignal' }]);
  });

  it('returns empty array for static-only templates', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        attrs: { class: 'container' },
        children: [txt('Static text')],
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toEqual([]);
  });

  it('collects bindings from nested children', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        children: [
          el('section', {
            nodeId: 'r1',
            children: [
              el('button', {
                nodeId: 'r2',
                directives: { events: { click: 'handle()' } },
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r2',
      event: 'click',
      expr: 'handle()',
    });
  });

  it('skips directives on nodes without nodeId', () => {
    const node: PithyNode = {
      type: 'element',
      tagName: 'div',
      directives: { events: { click: 'oops()' } },
    };
    const result = generateBindings([node]);
    expect(result).toEqual([]);
  });

  it('continues walking children when parent has no nodeId', () => {
    // Build parent manually without nodeId (el() helper auto-generates one)
    const wrapper: PithyNode = {
      type: 'element',
      tagName: 'div',
      directives: { events: { click: 'ignored()' } },
      children: [
        el('button', {
          nodeId: 'r1',
          directives: { events: { click: 'found()' } },
        }),
      ],
    };
    const result = generateBindings([wrapper]);

    // Parent's event is skipped (no pid), but child's event is collected
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'found()',
    });
  });

  it('returns empty array for empty nodes array', () => {
    expect(generateBindings([])).toEqual([]);
  });

  it('skips text nodes without interpolations', () => {
    const nodes = [
      el('p', {
        nodeId: 'r0',
        children: [txt('Plain text', { parentId: 'r0' })],
      }),
    ];
    expect(generateBindings(nodes)).toEqual([]);
  });

  it('skips slot nodes', () => {
    const node: PithyNode = { type: 'slot', slotName: 'default', nodeId: 'r0' };
    expect(generateBindings([node])).toEqual([]);
  });

  it('extracts multiple events on the same element', () => {
    const nodes = [
      el('button', {
        nodeId: 'r1',
        directives: {
          events: {
            click: 'onClick()',
            mouseenter: 'onHover()',
            keydown: 'onKey($event)',
          },
        },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(3);
    expect(result).toContainEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'onClick()',
    });
    expect(result).toContainEqual({
      t: 'event',
      pid: 'r1',
      event: 'mouseenter',
      expr: 'onHover()',
    });
    expect(result).toContainEqual({
      t: 'event',
      pid: 'r1',
      event: 'keydown',
      expr: 'onKey($event)',
    });
  });

  it('extracts mixed directives from same element', () => {
    const nodes = [
      el('input', {
        nodeId: 'r1',
        directives: {
          events: { focus: 'onFocus()' },
          classMap: { active: 'isActive()' },
          styleMap: { color: 'c()' },
          bound: { value: 'text()' },
          ref: 'myInput',
          bind: 'model',
        },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(6);
    expect(result).toContainEqual({
      t: 'event',
      pid: 'r1',
      event: 'focus',
      expr: 'onFocus()',
    });
    expect(result).toContainEqual({
      t: 'class',
      pid: 'r1',
      name: 'active',
      expr: 'isActive()',
    });
    expect(result).toContainEqual({
      t: 'style',
      pid: 'r1',
      prop: 'color',
      expr: 'c()',
    });
    expect(result).toContainEqual({
      t: 'bound',
      pid: 'r1',
      attr: 'value',
      expr: 'text()',
    });
    expect(result).toContainEqual({ t: 'ref', pid: 'r1', name: 'myInput' });
    expect(result).toContainEqual({ t: 'bind', pid: 'r1', expr: 'model' });
  });

  it('handles interpolation-only text (no surrounding static text)', () => {
    const nodes = [
      el('span', {
        nodeId: 'r1',
        children: [
          txt('{{ name() }}', {
            parentId: 'r1',
            interpolations: [
              { target: 'text', raw: '{{ name() }}', expression: 'name()' },
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    const interp = result.find(d => d.t === 'interp');

    expect(interp).toEqual({
      t: 'interp',
      pid: 'r1',
      parts: [{ e: 'name()' }],
    });
  });

  it('handles trailing static text after interpolation', () => {
    const nodes = [
      el('span', {
        nodeId: 'r1',
        children: [
          txt('{{ count() }} items', {
            parentId: 'r1',
            interpolations: [
              { target: 'text', raw: '{{ count() }}', expression: 'count()' },
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    const interp = result.find(d => d.t === 'interp');

    expect(interp).toEqual({
      t: 'interp',
      pid: 'r1',
      parts: [{ e: 'count()' }, { s: ' items' }],
    });
  });

  it('uses empty string as pid when text node has no parentId', () => {
    const nodes: PithyNode[] = [
      {
        type: 'text',
        textContent: '{{ val() }}',
        interpolations: [
          { target: 'text', raw: '{{ val() }}', expression: 'val()' },
        ],
      },
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'interp',
      pid: '',
      parts: [{ e: 'val()' }],
    });
  });

  it('collects bindings from multiple top-level nodes', () => {
    const nodes = [
      el('button', {
        nodeId: 'r0',
        directives: { events: { click: 'a()' } },
      }),
      el('button', {
        nodeId: 'r1',
        directives: { events: { click: 'b()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r0',
      event: 'click',
      expr: 'a()',
    });
    expect(result[1]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'b()',
    });
  });

  it('omits mods property when event has no modifiers', () => {
    const nodes = [
      el('div', {
        nodeId: 'r1',
        directives: { events: { click: 'fn()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'fn()',
    });
    expect(result[0]).not.toHaveProperty('mods');
  });

  it('handles malformed input where raw text is not found in textContent', () => {
    // indexOf returns -1 when raw doesn't match — should not corrupt output
    const nodes: PithyNode[] = [
      {
        type: 'text',
        textContent: 'mismatched content',
        parentId: 'r1',
        interpolations: [
          { target: 'text', raw: '{{ gone() }}', expression: 'gone()' },
        ],
      },
    ];
    const result = generateBindings(nodes);

    expect(result).toHaveLength(1);
    // Expression is extracted; trailing text is kept as static part
    // (lastIndex stays at 0 since raw wasn't found, so full text becomes trailing)
    expect(result[0]).toEqual({
      t: 'interp',
      pid: 'r1',
      parts: [{ e: 'gone()' }, { s: 'mismatched content' }],
    });
  });

  it('extracts multiple modifiers on an event', () => {
    const nodes = [
      el('a', {
        nodeId: 'r1',
        directives: { events: { 'click.prevent.stop': 'nav()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'nav()',
      mods: ['prevent', 'stop'],
    });
  });
});

// ─── serializeBindings ────────────────────────────────────────────────────────

describe('serializeBindings', () => {
  it('returns "[]" for empty descriptors', () => {
    expect(serializeBindings([])).toBe('[]');
  });

  it('serializes event descriptor', () => {
    const code = serializeBindings([
      { t: 'event', pid: 'r1', event: 'click', expr: 'inc()' },
    ]);
    expect(code).toBe("[{t:'event',pid:'r1',event:'click',expr:'inc()'}]");
  });

  it('serializes event descriptor with modifiers', () => {
    const code = serializeBindings([
      {
        t: 'event',
        pid: 'r1',
        event: 'submit',
        expr: 'handle()',
        mods: ['prevent', 'once'],
      },
    ]);
    expect(code).toContain("mods:['prevent','once']");
  });

  it('serializes interpolation descriptor', () => {
    const code = serializeBindings([
      { t: 'interp', pid: 'r2', parts: [{ s: 'Hi ' }, { e: 'name()' }] },
    ]);
    expect(code).toContain("t:'interp'");
    expect(code).toContain("{s:'Hi '}");
    expect(code).toContain("{e:'name()'}");
  });

  it('serializes class descriptor', () => {
    const code = serializeBindings([
      { t: 'class', pid: 'r3', name: 'active', expr: 'isActive()' },
    ]);
    expect(code).toBe("[{t:'class',pid:'r3',name:'active',expr:'isActive()'}]");
  });

  it('serializes style descriptor', () => {
    const code = serializeBindings([
      { t: 'style', pid: 'r3', prop: 'color', expr: 'getColor()' },
    ]);
    expect(code).toBe("[{t:'style',pid:'r3',prop:'color',expr:'getColor()'}]");
  });

  it('serializes bound descriptor', () => {
    const code = serializeBindings([
      { t: 'bound', pid: 'r4', attr: 'disabled', expr: '!ok()' },
    ]);
    expect(code).toBe("[{t:'bound',pid:'r4',attr:'disabled',expr:'!ok()'}]");
  });

  it('serializes ref descriptor', () => {
    const code = serializeBindings([{ t: 'ref', pid: 'r5', name: 'myRef' }]);
    expect(code).toBe("[{t:'ref',pid:'r5',name:'myRef'}]");
  });

  it('serializes bind descriptor', () => {
    const code = serializeBindings([{ t: 'bind', pid: 'r6', expr: 'val' }]);
    expect(code).toBe("[{t:'bind',pid:'r6',expr:'val'}]");
  });

  it('escapes special characters in serialized output', () => {
    const code = serializeBindings([
      { t: 'event', pid: 'r1', event: 'click', expr: "it's a test" },
    ]);
    expect(code).toContain("it\\'s a test");
  });

  it('serializes multiple mixed descriptors', () => {
    const code = serializeBindings([
      { t: 'event', pid: 'r1', event: 'click', expr: 'inc()' },
      { t: 'class', pid: 'r2', name: 'active', expr: 'on()' },
      { t: 'ref', pid: 'r3', name: 'el' },
    ]);
    // Should be a valid JS array with all three descriptors
    expect(code).toMatch(/^\[.*\]$/);
    expect(code).toContain("t:'event'");
    expect(code).toContain("t:'class'");
    expect(code).toContain("t:'ref'");
    // Descriptors separated by commas
    expect((code.match(/\{t:/g) || []).length).toBe(3);
  });

  it('escapes special characters in all descriptor types', () => {
    const code = serializeBindings([
      { t: 'class', pid: 'r1', name: "it's", expr: 'x\ny' },
      { t: 'bound', pid: 'r2', attr: "a'b", expr: 'c\\d' },
      { t: 'ref', pid: 'r3', name: "ref's" },
      { t: 'bind', pid: 'r4', expr: "a'b" },
      { t: 'interp', pid: 'r5', parts: [{ s: "it's" }, { e: "a'b" }] },
    ]);
    // Single quotes within values should be escaped
    expect(code).toContain("name:'it\\'s'");
    expect(code).toContain("expr:'x\\ny'");
    expect(code).toContain("attr:'a\\'b'");
    expect(code).toContain("expr:'c\\\\d'");
    expect(code).toContain("name:'ref\\'s'");
    expect(code).toContain("{s:'it\\'s'}");
    expect(code).toContain("{e:'a\\'b'}");
  });

  it('serializes event without mods key', () => {
    const code = serializeBindings([
      { t: 'event', pid: 'r1', event: 'click', expr: 'fn()' },
    ]);
    expect(code).not.toContain('mods');
  });
});

// ─── generateDomFactory ───────────────────────────────────────────────────────

describe('generateDomFactory', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('generates a factory for a simple static template', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        attrs: { class: 'container' },
        children: [txt('Hello')],
      }),
    ];
    const result = generateDomFactory(nodes, 'test1');

    expect(result.factoryName).toBe('__f_test1');
    expect(result.bindingsName).toBe('__b_test1');
    expect(result.code).toContain('function __f_test1(__ctx)');
    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("document.createTextNode('Hello')");
    expect(result.code).toContain('document.createDocumentFragment()');
    expect(result.code).toContain('return __applyBindings(f,[],__ctx);');
    expect(result.code).not.toContain('const __b_test1');
  });

  // @codex:example pithy.aot.generate-dom-factory
  it('generates a factory with bindings', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        children: [
          el('button', {
            nodeId: 'r1',
            directives: { events: { click: 'inc()' } },
            children: [txt('+1')],
          }),
          el('p', {
            nodeId: 'r2',
            children: [
              txt('Count: {{ count() }}', {
                parentId: 'r2',
                interpolations: [
                  {
                    target: 'text',
                    raw: '{{ count() }}',
                    expression: 'count()',
                  },
                ],
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'x7k2');

    expect(result.factoryName).toBe('__f_x7k2');
    expect(result.code).toContain('const __b_x7k2=');
    expect(result.code).toContain("t:'event'");
    expect(result.code).toContain("t:'interp'");
    expect(result.code).toContain('return __applyBindings(f,__b_x7k2,__ctx);');
  });

  it('includes scope ID in generated code', () => {
    const nodes: PithyNode[] = [el('div', { nodeId: 'r0' })];
    const result = generateDomFactory(nodes, 'abc', 'pithy-xyz');

    expect(result.code).toContain('data-scope-pithy-xyz');
  });

  it('handles multiple top-level nodes', () => {
    const nodes: PithyNode[] = [
      el('h1', { nodeId: 'r0', children: [txt('Title')] }),
      el('p', { nodeId: 'r1', children: [txt('Body')] }),
    ];
    const result = generateDomFactory(nodes, 'multi');

    expect(result.code).toContain('f.append(e0,e1);');
  });

  it('handles single top-level node', () => {
    const nodes: PithyNode[] = [el('div', { nodeId: 'r0' })];
    const result = generateDomFactory(nodes, 'single');

    expect(result.code).toContain('f.appendChild(e0);');
  });

  it('sanitizes non-identifier characters in hash', () => {
    const nodes: PithyNode[] = [el('div', { nodeId: 'r0' })];
    const result = generateDomFactory(nodes, 'a-b.c/d');

    expect(result.factoryName).toBe('__f_a_b_c_d');
    expect(result.bindingsName).toBe('__b_a_b_c_d');
    expect(result.code).toContain('function __f_a_b_c_d(__ctx)');
  });

  // @codex:example pithy.aot.generate-dom-factory
  it('generates the counter example from the implementation plan', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        attrs: { class: 'counter' },
        children: [
          el('button', {
            nodeId: 'r1',
            directives: { events: { click: 'increment()' } },
            children: [txt('+1')],
          }),
          el('p', {
            nodeId: 'r2',
            children: [
              txt('Count: {{ count() }}', {
                parentId: 'r2',
                interpolations: [
                  {
                    target: 'text',
                    raw: '{{ count() }}',
                    expression: 'count()',
                  },
                ],
              }),
            ],
          }),
          el('span', {
            nodeId: 'r3',
            directives: { classMap: { high: 'count() > 10' } },
            children: [txt('Status')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'x7k2');

    // Verify structure
    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("document.createElement('button')");
    expect(result.code).toContain("document.createElement('p')");
    expect(result.code).toContain("document.createElement('span')");
    expect(result.code).toContain("e0.setAttribute('class','counter')");

    // Verify bindings
    expect(result.code).toContain("t:'event'");
    expect(result.code).toContain("event:'click'");
    expect(result.code).toContain("expr:'increment()'");
    expect(result.code).toContain("t:'interp'");
    expect(result.code).toContain("t:'class'");
    expect(result.code).toContain("name:'high'");
    expect(result.code).toContain("expr:'count() > 10'");
  });

  it('handles empty nodes array', () => {
    const result = generateDomFactory([], 'empty');

    expect(result.factoryName).toBe('__f_empty');
    expect(result.code).toContain('function __f_empty(__ctx)');
    expect(result.code).toContain('document.createDocumentFragment()');
    expect(result.code).toContain('return __applyBindings(f,[],__ctx);');
    expect(result.code).not.toContain('appendChild');
    expect(result.code).not.toContain('.append(');
    expect(result.code).not.toContain('__b_empty');
  });

  it('omits bindings constant for static-only templates', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', children: [txt('Static')] }),
    ];
    const result = generateDomFactory(nodes, 'stat');

    expect(result.code).not.toContain('const __b_stat');
    expect(result.code).toContain('return __applyBindings(f,[],__ctx);');
  });

  it('handles text-only top-level node', () => {
    const nodes: PithyNode[] = [txt('Just text')];
    const result = generateDomFactory(nodes, 'txt');

    expect(result.code).toContain("document.createTextNode('Just text')");
    expect(result.code).toContain('f.appendChild(t0);');
  });

  it('handles mixed top-level text and element nodes', () => {
    const nodes: PithyNode[] = [
      txt('Before '),
      el('strong', { nodeId: 'r0', children: [txt('bold')] }),
      txt(' after'),
    ];
    const result = generateDomFactory(nodes, 'mix');

    // t0 = "Before ", t1 = "bold" (child of strong), t2 = " after"
    expect(result.code).toContain('f.append(t0,e0,t2);');
  });

  it('passes scopeId through to all elements', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        children: [el('span', { nodeId: 'r1' })],
      }),
    ];
    const result = generateDomFactory(nodes, 's1', 'pithy-scoped');

    // Both elements should get the scope attribute
    expect(result.code).toContain(
      "e0.setAttribute('data-scope-pithy-scoped','');"
    );
    expect(result.code).toContain(
      "e1.setAttribute('data-scope-pithy-scoped','');"
    );
  });

  it('produces valid code when slot nodes are mixed with elements', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0' }),
      { type: 'slot', slotName: 'default', nodeId: 'r1' } as PithyNode,
      el('p', { nodeId: 'r2', children: [txt('text')] }),
    ];
    const result = generateDomFactory(nodes, 'slotmix');

    // Slot becomes a comment anchor, div and p are regular elements
    expect(result.code).toContain("document.createComment('slot:default')");
    expect(result.code).toContain('f.append(e0,c0,e1);');
    expect(result.code).toContain("t:'proj'");
    // Verify it's syntactically valid JS
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('generates syntactically valid JS for a dynamic template', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          events: { 'click.prevent': "handle('it\\'s')" },
          classMap: { active: 'isActive()' },
          styleMap: { color: 'c()' },
          bound: { disabled: '!ok()' },
          ref: 'myRef',
          bind: 'model',
        },
        children: [
          txt("Hello {{ name() }} it's {{ count() }}", {
            parentId: 'r0',
            interpolations: [
              { target: 'text', raw: '{{ name() }}', expression: 'name()' },
              { target: 'text', raw: '{{ count() }}', expression: 'count()' },
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'valid');

    // Must parse as valid JS (catches broken string escaping, unclosed quotes, etc.)
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('throws on invalid scopeId characters', () => {
    const nodes: PithyNode[] = [el('div', { nodeId: 'r0' })];
    expect(() => generateDomFactory(nodes, 'h', 'scope with spaces')).toThrow(
      'invalid scopeId'
    );
    expect(() => generateDomFactory(nodes, 'h', 'scope>xss')).toThrow(
      'invalid scopeId'
    );
    expect(() => generateDomFactory(nodes, 'h', "scope'break")).toThrow(
      'invalid scopeId'
    );
  });
});

// ─── escapeJS ────────────────────────────────────────────────────────────────

describe('escapeJS', () => {
  it('returns empty string unchanged', () => {
    expect(escapeJS('')).toBe('');
  });

  it('returns plain text unchanged', () => {
    expect(escapeJS('hello world')).toBe('hello world');
  });

  it('escapes backslashes', () => {
    expect(escapeJS('a\\b')).toBe('a\\\\b');
  });

  // @codex:example pithy.aot.utils
  it('escapes single quotes', () => {
    expect(escapeJS("it's")).toBe("it\\'s");
  });

  // @codex:example pithy.aot.utils
  it('escapes newlines', () => {
    expect(escapeJS('line1\nline2')).toBe('line1\\nline2');
  });

  it('escapes carriage returns', () => {
    expect(escapeJS('line1\rline2')).toBe('line1\\rline2');
  });

  it('escapes tabs', () => {
    expect(escapeJS('col1\tcol2')).toBe('col1\\tcol2');
  });

  it('escapes null bytes', () => {
    expect(escapeJS('a\0b')).toBe('a\\x00b');
  });

  it('escapes U+2028 line separator', () => {
    expect(escapeJS('a\u2028b')).toBe('a\\u2028b');
  });

  it('escapes U+2029 paragraph separator', () => {
    expect(escapeJS('a\u2029b')).toBe('a\\u2029b');
  });

  it('does not escape double quotes', () => {
    expect(escapeJS('"hello"')).toBe('"hello"');
  });

  // @codex:example pithy.aot.utils
  it('handles combined special characters', () => {
    expect(escapeJS("it's a\n\ttab\\slash")).toBe("it\\'s a\\n\\ttab\\\\slash");
  });

  it('handles backslash before single quote', () => {
    expect(escapeJS("\\'")).toBe("\\\\\\'");
  });
});

// ─── Phase 2: Structural Codegen Helpers ─────────────────────────────────────

describe('collectIfChain', () => {
  // @codex:example pithy.aot.structural-codegen
  it('collects a single @if node', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { if: 'show()' } }),
      el('p', { nodeId: 'r1' }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(1);
    expect(chain[0].directives?.if).toBe('show()');
  });

  it('collects @if + @else chain', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { if: 'show()' } }),
      el('div', { nodeId: 'r1', directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(2);
  });

  // @codex:example pithy.aot.structural-codegen
  it('collects @if + @else-if + @else chain', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { if: 'a()' } }),
      el('div', { nodeId: 'r1', directives: { elseIf: 'b()' } }),
      el('div', { nodeId: 'r2', directives: { elseIf: 'c()' } }),
      el('div', { nodeId: 'r3', directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(4);
  });

  it('stops at non-conditional sibling', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { if: 'a()' } }),
      el('div', { nodeId: 'r1', directives: { elseIf: 'b()' } }),
      el('p', { nodeId: 'r2' }), // breaks the chain
      el('div', { nodeId: 'r3', directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(2); // only @if + @else-if
  });

  it('stops at @else (last in chain)', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { if: 'a()' } }),
      el('div', { nodeId: 'r1', directives: { else: true } }),
      el('div', { nodeId: 'r2', directives: { elseIf: 'b()' } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(2); // @else ends the chain
  });

  it('returns empty for non-@if start', () => {
    const nodes = [el('div', { nodeId: 'r0' })];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(0);
  });

  it('stops at text node siblings', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', directives: { if: 'a()' } }),
      txt('break'),
      el('div', { nodeId: 'r1', directives: { else: true } }),
    ];
    const chain = collectIfChain(nodes, 0);
    expect(chain).toHaveLength(1);
  });
});

describe('stripStructuralDirective', () => {
  // @codex:example pithy.aot.structural-codegen
  it('removes @if directive', () => {
    const node = el('div', {
      nodeId: 'r0',
      directives: { if: 'show()', events: { click: 'fn()' } },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives?.if).toBeUndefined();
    expect(stripped.directives?.events).toEqual({ click: 'fn()' });
  });

  it('removes @for directive', () => {
    const node = el('div', {
      nodeId: 'r0',
      directives: {
        for: { itemVar: 'item', collectionExpr: 'items()' },
        classMap: { active: 'x()' },
      },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives?.for).toBeUndefined();
    expect(stripped.directives?.classMap).toEqual({ active: 'x()' });
  });

  it('removes @switch directive', () => {
    const node = el('div', { nodeId: 'r0', directives: { switch: 'mode()' } });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives).toBeUndefined();
  });

  it('removes @case directive', () => {
    const node = el('div', { nodeId: 'r0', directives: { case: "'edit'" } });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives).toBeUndefined();
  });

  it('removes @else directive', () => {
    const node = el('div', {
      nodeId: 'r0',
      directives: { else: true, ref: 'myRef' },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives?.else).toBeUndefined();
    expect(stripped.directives?.ref).toBe('myRef');
  });

  it('removes @else-if directive', () => {
    const node = el('div', {
      nodeId: 'r0',
      directives: { elseIf: 'b()', classMap: { active: 'x()' } },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.directives?.elseIf).toBeUndefined();
    expect(stripped.directives?.classMap).toEqual({ active: 'x()' });
  });

  // @codex:example pithy.aot.structural-codegen
  it('removes @default from attrs', () => {
    const node = el('div', {
      nodeId: 'r0',
      attrs: { '@default': '', class: 'fallback' },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.attrs?.['@default']).toBeUndefined();
    expect(stripped.attrs?.class).toBe('fallback');
  });

  it('sets attrs to undefined when @default is the only attr', () => {
    const node = el('div', {
      nodeId: 'r0',
      attrs: { '@default': '' },
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.attrs).toBeUndefined();
  });

  // @codex:example pithy.aot.structural-codegen
  it('preserves node identity (tagName, nodeId, children)', () => {
    const child = txt('Hello');
    const node = el('div', {
      nodeId: 'r0',
      attrs: { class: 'box' },
      directives: { if: 'cond()' },
      children: [child],
    });
    const stripped = stripStructuralDirective(node);
    expect(stripped.tagName).toBe('div');
    expect(stripped.nodeId).toBe('r0');
    expect(stripped.attrs?.class).toBe('box');
    expect(stripped.children).toEqual([child]);
  });

  it('returns same node when no directives', () => {
    const node = el('div', { nodeId: 'r0' });
    expect(stripStructuralDirective(node)).toBe(node);
  });
});

describe('isDefaultCase', () => {
  // @codex:example pithy.aot.structural-codegen
  it('returns true when @default is in attrs', () => {
    const node = el('div', { nodeId: 'r0', attrs: { '@default': '' } });
    expect(isDefaultCase(node)).toBe(true);
  });

  it('returns false for regular elements', () => {
    const node = el('div', { nodeId: 'r0', attrs: { class: 'box' } });
    expect(isDefaultCase(node)).toBe(false);
  });

  it('returns false when no attrs', () => {
    const node = el('div', { nodeId: 'r0' });
    expect(isDefaultCase(node)).toBe(false);
  });
});

describe('isStructuralNode', () => {
  // @codex:example pithy.aot.structural-codegen
  it('detects @if', () => {
    expect(isStructuralNode(el('div', { directives: { if: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @else-if', () => {
    expect(isStructuralNode(el('div', { directives: { elseIf: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @else', () => {
    expect(isStructuralNode(el('div', { directives: { else: true } }))).toBe(
      true
    );
  });

  it('detects @for', () => {
    expect(
      isStructuralNode(
        el('div', {
          directives: { for: { itemVar: 'i', collectionExpr: 'arr' } },
        })
      )
    ).toBe(true);
  });

  it('detects @switch', () => {
    expect(isStructuralNode(el('div', { directives: { switch: 'x()' } }))).toBe(
      true
    );
  });

  it('detects @case', () => {
    expect(isStructuralNode(el('div', { directives: { case: "'a'" } }))).toBe(
      true
    );
  });

  it('detects @default', () => {
    expect(isStructuralNode(el('div', { attrs: { '@default': '' } }))).toBe(
      true
    );
  });

  it('returns false for non-structural elements', () => {
    expect(
      isStructuralNode(el('div', { directives: { events: { click: 'fn()' } } }))
    ).toBe(false);
  });

  it('returns false for text nodes', () => {
    expect(isStructuralNode(txt('hello'))).toBe(false);
  });
});

// ─── Phase 2: generateBindings with structural nodes ─────────────────────────

describe('generateBindings (structural skipping)', () => {
  it('skips @if nodes entirely', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        directives: {
          if: 'show()',
          events: { click: 'fn()' },
        },
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { events: { click: 'inner()' } },
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    expect(result).toEqual([]); // all skipped
  });

  it('skips @else-if and @else nodes', () => {
    const nodes = [
      el('div', { nodeId: 'r0', directives: { elseIf: 'b()' } }),
      el('div', { nodeId: 'r1', directives: { else: true } }),
    ];
    const result = generateBindings(nodes);
    expect(result).toEqual([]);
  });

  it('skips @for nodes entirely', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
          events: { click: 'fn()' },
        },
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { classMap: { active: 'x()' } },
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    expect(result).toEqual([]);
  });

  it('extracts bindings from @switch element but skips @case children', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        directives: {
          switch: 'mode()',
          events: { click: 'switchClick()' },
        },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: {
              case: "'edit'",
              events: { click: 'editClick()' },
            },
          }),
          el('div', {
            nodeId: 'r2',
            attrs: { '@default': '' },
            directives: { events: { click: 'defaultClick()' } },
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    // Only the switch element's own event is extracted
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      t: 'event',
      pid: 'r0',
      event: 'click',
      expr: 'switchClick()',
    });
  });

  it('skips standalone @default nodes', () => {
    const nodes = [
      el('div', {
        nodeId: 'r0',
        attrs: { '@default': '' },
        directives: { events: { click: 'fn()' } },
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { events: { click: 'inner()' } },
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    expect(result).toEqual([]); // @default is structural, entire subtree skipped
  });

  it('collects bindings from non-structural siblings of @if', () => {
    const nodes = [
      el('button', {
        nodeId: 'r0',
        directives: { events: { click: 'toggle()' } },
      }),
      el('div', { nodeId: 'r1', directives: { if: 'show()' } }),
      el('p', {
        nodeId: 'r2',
        children: [
          txt('{{ msg() }}', {
            parentId: 'r2',
            interpolations: [
              {
                target: 'text' as const,
                raw: '{{ msg() }}',
                expression: 'msg()',
              },
            ],
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);
    // Button event + interpolation from p — @if skipped
    expect(result).toHaveLength(2);
    expect(result.find(d => d.t === 'event')).toBeDefined();
    expect(result.find(d => d.t === 'interp')).toBeDefined();
  });
});

// ─── Phase 2: serializeBindings for structural descriptors ────────────────────

describe('serializeBindings (structural)', () => {
  it('serializes @if descriptor with branches', () => {
    const code = serializeBindings([
      {
        t: 'if',
        pid: 'r0',
        branches: [
          { expr: 'showA()', factory: '__f_hash_if_r0_0' },
          { expr: 'showB()', factory: '__f_hash_if_r0_1' },
          { factory: '__f_hash_if_r0_2' }, // @else
        ],
      },
    ]);
    expect(code).toContain("t:'if'");
    expect(code).toContain("pid:'r0'");
    expect(code).toContain("expr:'showA()'");
    expect(code).toContain('factory:__f_hash_if_r0_0'); // bare reference, no quotes
    expect(code).toContain('factory:__f_hash_if_r0_1');
    expect(code).toContain('factory:__f_hash_if_r0_2');
    // @else branch has no expr
    expect(code).toMatch(/\{factory:__f_hash_if_r0_2\}/);
  });

  it('serializes @for descriptor', () => {
    const code = serializeBindings([
      {
        t: 'for',
        pid: 'r1',
        item: 'item',
        expr: 'items()',
        factory: '__f_hash_for_r1',
      },
    ]);
    expect(code).toContain("t:'for'");
    expect(code).toContain("item:'item'");
    expect(code).toContain("expr:'items()'");
    expect(code).toContain('factory:__f_hash_for_r1'); // bare reference
    expect(code).not.toContain('index:');
    expect(code).not.toContain('trackBy:');
  });

  it('serializes @for descriptor with index and trackBy', () => {
    const code = serializeBindings([
      {
        t: 'for',
        pid: 'r1',
        item: 'user',
        index: 'i',
        expr: 'users()',
        trackBy: 'user.id',
        factory: '__f_hash_for_r1',
      },
    ]);
    expect(code).toContain("index:'i'");
    expect(code).toContain("trackBy:'user.id'");
  });

  it('serializes @switch descriptor with cases', () => {
    const code = serializeBindings([
      {
        t: 'switch',
        pid: 'r2',
        expr: 'mode()',
        cases: [
          { val: "'edit'", factory: '__f_hash_sw_r2_0' },
          { val: "'view'", factory: '__f_hash_sw_r2_1' },
          { factory: '__f_hash_sw_r2_2' }, // @default
        ],
      },
    ]);
    expect(code).toContain("t:'switch'");
    expect(code).toContain("expr:'mode()'");
    expect(code).toContain("val:'\\'edit\\''");
    expect(code).toContain('factory:__f_hash_sw_r2_0'); // bare reference
    // @default has no val
    expect(code).toMatch(/\{factory:__f_hash_sw_r2_2\}/);
  });

  it('escapes special characters in structural descriptor fields', () => {
    const code = serializeBindings([
      {
        t: 'if',
        pid: 'r0',
        branches: [{ expr: "it's > 0", factory: '__f_test' }],
      },
    ]);
    expect(code).toContain("expr:'it\\'s > 0'");
  });
});

// ─── Phase 2: generateDomFactory with structural directives ──────────────────

describe('generateDomFactory (@if/@else-if/@else)', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('generates sub-factory and comment placeholder for @if', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'show()' },
        children: [txt('Visible')],
      }),
    ];
    const result = generateDomFactory(nodes, 'h1');

    // Comment placeholder in main factory
    expect(result.code).toContain("document.createComment('if:r0')");
    // Sub-factory should exist
    expect(result.code).toContain('function __f_h1_if_r0_0(__ctx)');
    // Sub-factory creates the element
    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("document.createTextNode('Visible')");
    // Main factory has structural descriptor
    expect(result.code).toContain("t:'if'");
    expect(result.code).toContain("expr:'show()'");
    expect(result.code).toContain('factory:__f_h1_if_r0_0');
    // Main factory uses comment placeholder
    expect(result.code).toContain('f.appendChild(c0);');
  });

  it('leaves pending onDestroy() callbacks to the top-level factory', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'show()' },
        children: [txt('Visible')],
      }),
    ];
    const { code } = generateDomFactory(nodes, 'h1');

    expect(code).toContain('return __applyBindings(f,[],__ctx,false);');
    expect(code).toContain('return __applyBindings(f,__b_h1,__ctx);');
  });

  it('generates sub-factories for @if/@else chain', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'showA()' },
        children: [txt('A')],
      }),
      el('span', {
        nodeId: 'r1',
        directives: { else: true },
        children: [txt('B')],
      }),
    ];
    const result = generateDomFactory(nodes, 'h2');

    // Two sub-factories
    expect(result.code).toContain('function __f_h2_if_r0_0(__ctx)');
    expect(result.code).toContain('function __f_h2_if_r0_1(__ctx)');
    // One comment placeholder (chains share a placeholder)
    expect(result.code).toContain("document.createComment('if:r0')");
    // Descriptor has two branches
    expect(result.code).toContain("expr:'showA()'");
    expect(result.code).toContain('factory:__f_h2_if_r0_0');
    expect(result.code).toContain('factory:__f_h2_if_r0_1');
  });

  it('generates sub-factories for full @if/@else-if/@else chain', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'a()' },
        children: [txt('A')],
      }),
      el('div', {
        nodeId: 'r1',
        directives: { elseIf: 'b()' },
        children: [txt('B')],
      }),
      el('div', {
        nodeId: 'r2',
        directives: { elseIf: 'c()' },
        children: [txt('C')],
      }),
      el('div', {
        nodeId: 'r3',
        directives: { else: true },
        children: [txt('D')],
      }),
    ];
    const result = generateDomFactory(nodes, 'h3');

    // Four sub-factories
    expect(result.code).toContain('function __f_h3_if_r0_0');
    expect(result.code).toContain('function __f_h3_if_r0_1');
    expect(result.code).toContain('function __f_h3_if_r0_2');
    expect(result.code).toContain('function __f_h3_if_r0_3');
    // Descriptor branches
    expect(result.code).toContain("expr:'a()'");
    expect(result.code).toContain("expr:'b()'");
    expect(result.code).toContain("expr:'c()'");
    // @else branch has no expr, just factory
    expect(result.code).toMatch(/\{factory:__f_h3_if_r0_3\}/);
  });

  it('preserves non-structural bindings in @if branch sub-factories', () => {
    const nodes: PithyNode[] = [
      el('button', {
        nodeId: 'r0',
        directives: {
          if: 'show()',
          events: { click: 'handle()' },
        },
        children: [txt('Click me')],
      }),
    ];
    const result = generateDomFactory(nodes, 'h4');

    // The sub-factory should have its own bindings
    const subFactorySection = result.code.split('function __f_h4(__ctx)')[0];
    expect(subFactorySection).toContain("t:'event'");
    expect(subFactorySection).toContain("event:'click'");
    expect(subFactorySection).toContain("expr:'handle()'");
    expect(subFactorySection).toContain('__applyBindings');
  });

  it('handles @if mixed with regular siblings', () => {
    const nodes: PithyNode[] = [
      el('h1', { nodeId: 'r0', children: [txt('Title')] }),
      el('div', {
        nodeId: 'r1',
        directives: { if: 'show()' },
        children: [txt('Cond')],
      }),
      el('div', {
        nodeId: 'r2',
        directives: { else: true },
        children: [txt('Else')],
      }),
      el('footer', { nodeId: 'r3', children: [txt('Bottom')] }),
    ];
    const result = generateDomFactory(nodes, 'mix');

    // Main factory has: h1, comment placeholder, footer
    expect(result.code).toContain('f.append(e0,c0,e1);');
  });

  it('skips orphaned @else-if and @else gracefully', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', directives: { elseIf: 'x()' } }),
      el('div', { nodeId: 'r1', directives: { else: true } }),
      el('p', { nodeId: 'r2', children: [txt('Normal')] }),
    ];
    const result = generateDomFactory(nodes, 'orphan');

    // Orphaned nodes are skipped, only <p> remains
    expect(result.code).toContain('f.appendChild(e0);');
    expect(result.code).not.toContain('createComment');
  });

  it('produces syntactically valid JS for @if template', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'x > 0' },
        children: [txt('Pos')],
      }),
      el('div', {
        nodeId: 'r1',
        directives: { else: true },
        children: [txt('Non-pos')],
      }),
    ];
    const result = generateDomFactory(nodes, 'valid_if');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

describe('generateDomFactory (@for)', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('generates body sub-factory and comment anchor for @for', () => {
    const nodes: PithyNode[] = [
      el('li', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
        },
        children: [
          txt('{{ item.name }}', {
            parentId: 'r0',
            interpolations: [
              {
                target: 'text' as const,
                raw: '{{ item.name }}',
                expression: 'item.name',
              },
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'f1');

    // Comment anchor
    expect(result.code).toContain("document.createComment('for:r0')");
    expect(result.code).toContain('f.appendChild(c0);');
    // Body sub-factory
    expect(result.code).toContain('function __f_f1_for_r0(__ctx)');
    // For descriptor
    expect(result.code).toContain("t:'for'");
    expect(result.code).toContain("item:'item'");
    expect(result.code).toContain("expr:'items()'");
    expect(result.code).toContain('factory:__f_f1_for_r0');
  });

  it('includes index and trackBy in @for descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: {
            itemVar: 'user',
            indexVar: 'idx',
            collectionExpr: 'users()',
            trackBy: 'user.id',
          },
        },
      }),
    ];
    const result = generateDomFactory(nodes, 'f2');

    expect(result.code).toContain("item:'user'");
    expect(result.code).toContain("index:'idx'");
    expect(result.code).toContain("expr:'users()'");
    expect(result.code).toContain("trackBy:'user.id'");
  });

  it('omits index and trackBy when absent', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'list()' },
        },
      }),
    ];
    const result = generateDomFactory(nodes, 'f3');

    expect(result.code).not.toContain("index:'");
    expect(result.code).not.toContain("trackBy:'");
  });

  it('preserves non-structural bindings in @for body sub-factory', () => {
    const nodes: PithyNode[] = [
      el('button', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
          events: { click: 'select(item)' },
          classMap: { active: 'item.selected()' },
        },
      }),
    ];
    const result = generateDomFactory(nodes, 'f4');

    // Sub-factory has its own bindings
    const subSection = result.code.split('function __f_f4(__ctx)')[0];
    expect(subSection).toContain("t:'event'");
    expect(subSection).toContain("expr:'select(item)'");
    expect(subSection).toContain("t:'class'");
  });

  it('produces syntactically valid JS for @for template', () => {
    const nodes: PithyNode[] = [
      el('li', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
        },
        children: [txt('item')],
      }),
    ];
    const result = generateDomFactory(nodes, 'valid_for');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

describe('generateDomFactory (@switch/@case/@default)', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('generates case sub-factories for @switch block', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { switch: 'mode()' },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { case: "'edit'" },
            children: [txt('Edit')],
          }),
          el('div', {
            nodeId: 'r2',
            directives: { case: "'view'" },
            children: [txt('View')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 's1');

    // Switch container element serialized
    expect(result.code).toContain("document.createElement('div')");
    // Case sub-factories
    expect(result.code).toContain('function __f_s1_sw_r0_0(__ctx)');
    expect(result.code).toContain('function __f_s1_sw_r0_1(__ctx)');
    // Switch descriptor
    expect(result.code).toContain("t:'switch'");
    expect(result.code).toContain("expr:'mode()'");
    expect(result.code).toContain("val:'\\'edit\\''");
    expect(result.code).toContain("val:'\\'view\\''");
  });

  it('handles @default case', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { switch: 'status()' },
        children: [
          el('p', {
            nodeId: 'r1',
            directives: { case: "'active'" },
            children: [txt('Active')],
          }),
          el('p', {
            nodeId: 'r2',
            attrs: { '@default': '' },
            children: [txt('Unknown')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 's2');

    // @default sub-factory
    expect(result.code).toContain('function __f_s2_sw_r0_1(__ctx)');
    // @default case in descriptor has no val
    expect(result.code).toMatch(/\{factory:__f_s2_sw_r0_1\}/);
  });

  it('skips non-case children of @switch', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { switch: 'x()' },
        children: [
          txt('ignored text'),
          el('div', {
            nodeId: 'r1',
            directives: { case: "'a'" },
            children: [txt('A')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 's3');

    // Only one case sub-factory (text node ignored)
    expect(result.code).toContain('function __f_s3_sw_r0_1(__ctx)');
    expect(result.code).not.toContain('function __f_s3_sw_r0_0');
  });

  it('serializes switch container without children', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        attrs: { class: 'switch-box' },
        directives: { switch: 'mode()' },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { case: "'a'" },
            children: [txt('A')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 's4');

    // Switch element is created but has no appendChild/append calls
    // (children are handled by sub-factories)
    const mainFactory = result.code.split('function __f_s4(__ctx)')[1];
    expect(mainFactory).toContain("document.createElement('div')");
    expect(mainFactory).toContain("setAttribute('class','switch-box')");
    expect(mainFactory).toContain('f.appendChild(e0)');
  });

  it('preserves non-structural bindings on @switch element', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          switch: 'mode()',
          classMap: { highlighted: 'isHighlighted()' },
        },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { case: "'a'" },
            children: [txt('A')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 's5');

    // Class binding from switch element is in main factory bindings
    expect(result.code).toContain("t:'class'");
    expect(result.code).toContain("name:'highlighted'");
  });

  it('produces syntactically valid JS for @switch template', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { switch: 'status()' },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { case: "'active'" },
            children: [txt('Active')],
          }),
          el('div', {
            nodeId: 'r2',
            attrs: { '@default': '' },
            children: [txt('Other')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'valid_sw');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

// ─── Phase 2: Nested structural directives ───────────────────────────────────

describe('generateDomFactory (nested structural)', () => {
  it('handles @if inside @for', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
        },
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { if: 'item.visible()' },
            children: [txt('Visible')],
          }),
          el('span', {
            nodeId: 'r2',
            directives: { else: true },
            children: [txt('Hidden')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'nest1');

    // Outer: @for body sub-factory
    expect(result.code).toContain('function __f_nest1_for_r0(__ctx)');
    // Inner: @if sub-factories within the @for body
    expect(result.code).toContain('function __f_nest1_for_r0_if_r1_0(__ctx)');
    expect(result.code).toContain('function __f_nest1_for_r0_if_r1_1(__ctx)');
    // Nested if descriptor in for body bindings
    expect(result.code).toContain("t:'if'");
    expect(result.code).toContain("expr:'item.visible()'");
  });

  it('handles @for inside @if', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'hasItems()' },
        children: [
          el('li', {
            nodeId: 'r1',
            directives: {
              for: { itemVar: 'item', collectionExpr: 'items()' },
            },
            children: [txt('item')],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'nest2');

    // Outer: @if branch sub-factory
    expect(result.code).toContain('function __f_nest2_if_r0_0(__ctx)');
    // Inner: @for body sub-factory within @if branch
    expect(result.code).toContain('function __f_nest2_if_r0_0_for_r1(__ctx)');
  });

  it('handles @switch inside @if', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'showSwitch()' },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { switch: 'mode()' },
            children: [
              el('p', {
                nodeId: 'r2',
                directives: { case: "'a'" },
                children: [txt('A')],
              }),
              el('p', {
                nodeId: 'r3',
                directives: { case: "'b'" },
                children: [txt('B')],
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'nest3');

    // @if branch sub-factory
    expect(result.code).toContain('function __f_nest3_if_r0_0(__ctx)');
    // @switch case sub-factories inside the @if branch
    expect(result.code).toContain('function __f_nest3_if_r0_0_sw_r1_0(__ctx)');
    expect(result.code).toContain('function __f_nest3_if_r0_0_sw_r1_1(__ctx)');
  });

  it('handles deeply nested @for > @if > @for', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'group', collectionExpr: 'groups()' },
        },
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { if: 'group.visible()' },
            children: [
              el('span', {
                nodeId: 'r2',
                directives: {
                  for: { itemVar: 'item', collectionExpr: 'group.items()' },
                },
                children: [txt('nested')],
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'deep');

    // Level 1: @for body
    expect(result.code).toContain('function __f_deep_for_r0(__ctx)');
    // Level 2: @if branch inside @for
    expect(result.code).toContain('function __f_deep_for_r0_if_r1_0(__ctx)');
    // Level 3: @for body inside @if inside @for
    expect(result.code).toContain(
      'function __f_deep_for_r0_if_r1_0_for_r2(__ctx)'
    );
  });

  it('produces syntactically valid JS for nested template', () => {
    const nodes: PithyNode[] = [
      el('ul', {
        nodeId: 'r0',
        children: [
          el('li', {
            nodeId: 'r1',
            directives: {
              for: { itemVar: 'item', collectionExpr: 'items()' },
            },
            children: [
              el('span', {
                nodeId: 'r2',
                directives: { if: 'item.active()' },
                children: [txt('active')],
              }),
              el('span', {
                nodeId: 'r3',
                directives: { else: true },
                children: [txt('inactive')],
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'valid_nest');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

// ─── Phase 2: Edge cases ─────────────────────────────────────────────────────

describe('generateDomFactory (structural edge cases)', () => {
  it('handles @if with empty children', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', directives: { if: 'show()' }, children: [] }),
    ];
    const result = generateDomFactory(nodes, 'edge1');

    expect(result.code).toContain('function __f_edge1_if_r0_0(__ctx)');
    expect(result.code).toContain("document.createComment('if:r0')");
  });

  it('handles @for with no children in body', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
        },
        children: [],
      }),
    ];
    const result = generateDomFactory(nodes, 'edge2');

    expect(result.code).toContain('function __f_edge2_for_r0(__ctx)');
    expect(result.code).toContain("document.createComment('for:r0')");
  });

  it('handles @switch with no case children', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { switch: 'mode()' },
        children: [],
      }),
    ];
    const result = generateDomFactory(nodes, 'edge3');

    expect(result.code).toContain("t:'switch'");
    expect(result.code).toContain('cases:[]');
  });

  it('handles multiple @if chains in same template', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'a()' },
        children: [txt('A')],
      }),
      el('div', {
        nodeId: 'r1',
        directives: { else: true },
        children: [txt('B')],
      }),
      el('p', { nodeId: 'r2', children: [txt('separator')] }),
      el('div', {
        nodeId: 'r3',
        directives: { if: 'c()' },
        children: [txt('C')],
      }),
      el('div', {
        nodeId: 'r4',
        directives: { else: true },
        children: [txt('D')],
      }),
    ];
    const result = generateDomFactory(nodes, 'multi_if');

    // Two separate @if chains
    expect(result.code).toContain('function __f_multi_if_if_r0_0');
    expect(result.code).toContain('function __f_multi_if_if_r0_1');
    expect(result.code).toContain('function __f_multi_if_if_r3_0');
    expect(result.code).toContain('function __f_multi_if_if_r3_1');
    // Two comment placeholders
    expect(result.code).toContain("createComment('if:r0')");
    expect(result.code).toContain("createComment('if:r3')");
    // Main factory appends: comment, p, comment
    expect(result.code).toContain('f.append(c0,e0,c1);');
  });

  it('handles @for without nodeId gracefully', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        directives: {
          for: { itemVar: 'item', collectionExpr: 'items()' },
        },
        children: [txt('body')],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'noid');

    // Uses sibling index as fallback pid
    expect(result.code).toContain("document.createComment('for:_0')");
  });

  it('uses unique fallback rids for multiple structural nodes without nodeId', () => {
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        directives: { if: 'a()' },
        children: [txt('A')],
      } as PithyNode,
      {
        type: 'element',
        tagName: 'div',
        directives: { if: 'b()' },
        children: [txt('B')],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'uniq');

    // Each @if block gets a unique fallback pid based on sibling index
    expect(result.code).toContain('__f_uniq_if__0_0');
    expect(result.code).toContain('__f_uniq_if__1_0');
  });

  it('skips orphaned @case and @default nodes', () => {
    const nodes: PithyNode[] = [
      el('p', { nodeId: 'r0' }),
      el('div', { nodeId: 'r1', directives: { case: "'x'" } }),
      el('div', { nodeId: 'r2', attrs: { '@default': '' } }),
    ];
    const result = generateDomFactory(nodes, 'orph');

    // Only the <p> should be in the output — orphans are silently skipped
    expect(result.code).toContain("document.createElement('p')");
    expect(result.code).not.toContain("'r1'");
    expect(result.code).not.toContain("'r2'");
  });

  it('handles @if with scopeId propagation to sub-factories', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'show()' },
        children: [el('span', { nodeId: 'r1' })],
      }),
    ];
    const result = generateDomFactory(nodes, 'scope_if', 'pithy-abc');

    // Sub-factory elements get scope attribute
    expect(result.code).toContain('data-scope-pithy-abc');
  });

  it('sub-factory code appears before main factory', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'x()' },
        children: [txt('A')],
      }),
    ];
    const result = generateDomFactory(nodes, 'order');

    const subIdx = result.code.indexOf('function __f_order_if_r0_0');
    const mainIdx = result.code.indexOf('function __f_order(__ctx)');
    expect(subIdx).toBeLessThan(mainIdx);
  });
});

// ─── Phase 3: Components & Projection ─────────────────────────────────────────

describe('Phase 3: generateBindings – component descriptors', () => {
  // @codex:example pithy.aot.generate-bindings
  it('extracts a component descriptor for isComponent nodes', () => {
    const nodes: PithyNode[] = [
      el('MyComponent', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { title: 'Hello', count: 'count()' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'comp',
      pid: 'r0',
      tag: 'MyComponent',
      props: { title: 'Hello', count: 'count()' },
    });
  });

  it('extracts component descriptor with empty props when no attributes', () => {
    const nodes: PithyNode[] = [
      el('EmptyComp', { nodeId: 'r0', isComponent: true }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'comp',
      pid: 'r0',
      tag: 'EmptyComp',
      props: {},
    });
  });

  it('excludes directive attributes from component props', () => {
    const nodes: PithyNode[] = [
      el('MyComp', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { label: 'test', '@click': 'fn()', '[disabled]': 'x()' },
        directives: { events: { click: 'fn()' }, bound: { disabled: 'x()' } },
      }),
    ];
    const result = generateBindings(nodes);
    const comp = result.find(d => d.t === 'comp');
    expect(comp).toBeDefined();
    expect((comp as any).props).toEqual({ label: 'test' });
  });

  it('excludes data-pid from component props', () => {
    const nodes: PithyNode[] = [
      el('Comp', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { 'data-pid': 'r0', name: 'test' },
      }),
    ];
    const result = generateBindings(nodes);
    const comp = result.find(d => d.t === 'comp');
    expect((comp as any).props).toEqual({ name: 'test' });
  });

  it('excludes slot attribute from component props', () => {
    const nodes: PithyNode[] = [
      el('Card', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { slot: 'main', title: 'Hello' },
        directives: { slot: 'main' },
      }),
    ];
    const result = generateBindings(nodes);
    const comp = result.find(d => d.t === 'comp');
    expect((comp as any).props).toEqual({ title: 'Hello' });
  });

  it('uses originalTagName for the tag field', () => {
    const node: PithyNode = {
      type: 'element',
      tagName: 'mycomponent',
      originalTagName: 'MyComponent',
      nodeId: 'r0',
      isComponent: true,
    };
    const result = generateBindings([node]);
    const comp = result.find(d => d.t === 'comp');
    expect((comp as any).tag).toBe('MyComponent');
  });

  it('does not emit component descriptor for non-component elements', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', attrs: { class: 'box' } }),
    ];
    const result = generateBindings(nodes);
    expect(result.find(d => d.t === 'comp')).toBeUndefined();
  });

  it('emits both component and event descriptors for component with events', () => {
    const nodes: PithyNode[] = [
      el('Button', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { label: 'Click' },
        directives: { events: { click: 'handle()' } },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'comp')).toBeDefined();
    expect(result.find(d => d.t === 'event')).toBeDefined();
  });

  it('recurses into component children for nested bindings', () => {
    const nodes: PithyNode[] = [
      el('Card', {
        nodeId: 'r0',
        isComponent: true,
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { events: { click: 'inner()' } },
          }),
        ],
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'comp')).toBeDefined();
    expect(result).toContainEqual({
      t: 'event',
      pid: 'r1',
      event: 'click',
      expr: 'inner()',
    });
  });

  it('handles component with @bind directive', () => {
    const nodes: PithyNode[] = [
      el('Input', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { placeholder: 'Type...' },
        directives: { bind: 'value' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'comp')).toBeDefined();
    expect(result.find(d => d.t === 'bind')).toBeDefined();
  });
});

describe('Phase 3: generateBindings – defer descriptors', () => {
  // @codex:example pithy.aot.generate-bindings
  it('extracts a defer descriptor for @defer="visible"', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { defer: 'visible', load: 'lazyComp()' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'defer',
      pid: 'r0',
      trigger: 'visible',
      load: 'lazyComp()',
    });
  });

  it('extracts a defer descriptor for @defer="when" with condition', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { defer: 'when', load: 'lazyComp()', when: 'isReady()' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'defer',
      pid: 'r0',
      trigger: 'when',
      load: 'lazyComp()',
      when: 'isReady()',
    });
  });

  it('includes placeholder in defer descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          defer: 'visible',
          load: 'lazyComp()',
          placeholder: 'Skeleton',
        },
      }),
    ];
    const result = generateBindings(nodes);
    const desc = result.find(d => d.t === 'defer') as any;

    expect(desc).toBeDefined();
    expect(desc.placeholder).toBe('Skeleton');
  });

  it('includes priority in defer descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          defer: 'visible',
          load: 'lazyComp()',
          deferPriority: 'high',
        },
      }),
    ];
    const result = generateBindings(nodes);
    const desc = result.find(d => d.t === 'defer') as any;

    expect(desc).toBeDefined();
    expect(desc.priority).toBe('high');
  });

  it('includes timeout in defer descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          defer: 'visible',
          load: 'lazyComp()',
          deferTimeout: 10000,
        },
      }),
    ];
    const result = generateBindings(nodes);
    const desc = result.find(d => d.t === 'defer') as any;

    expect(desc).toBeDefined();
    expect(desc.timeout).toBe(10000);
  });

  it('extracts complete defer descriptor with all options', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          defer: 'when',
          load: 'lazy()',
          when: 'cond()',
          placeholder: 'Loading',
          deferPriority: 'low',
          deferTimeout: 5000,
        },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'defer',
      pid: 'r0',
      trigger: 'when',
      load: 'lazy()',
      when: 'cond()',
      placeholder: 'Loading',
      priority: 'low',
      timeout: 5000,
    });
  });

  it('does not emit defer descriptor when @load is missing', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { defer: 'visible' },
      }),
    ];
    const result = generateBindings(nodes);
    expect(result.find(d => d.t === 'defer')).toBeUndefined();
  });

  it('emits both defer and other directives on same element', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          defer: 'visible',
          load: 'lazy()',
          events: { click: 'fn()' },
          ref: 'myRef',
        },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'defer')).toBeDefined();
    expect(result.find(d => d.t === 'event')).toBeDefined();
    expect(result.find(d => d.t === 'ref')).toBeDefined();
  });
});

describe('Phase 3: generateBindings – error boundary descriptors', () => {
  // @codex:example pithy.aot.generate-bindings
  it('extracts an error boundary descriptor for @error', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { error: 'errSig' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result).toContainEqual({
      t: 'error',
      pid: 'r0',
      expr: 'errSig',
    });
  });

  it('emits error and other descriptors on same element', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: {
          error: 'errorState',
          events: { click: 'retry()' },
          classMap: { errored: 'hasErr()' },
        },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'error')).toBeDefined();
    expect(result.find(d => d.t === 'event')).toBeDefined();
    expect(result.find(d => d.t === 'class')).toBeDefined();
  });

  it('does not emit error descriptor when no @error directive', () => {
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0', directives: { ref: 'x' } }),
    ];
    const result = generateBindings(nodes);
    expect(result.find(d => d.t === 'error')).toBeUndefined();
  });
});

describe('Phase 3: serializeBindings – new descriptor types', () => {
  // @codex:example pithy.aot.generate-bindings
  it('serializes a component descriptor', () => {
    const code = serializeBindings([
      {
        t: 'comp',
        pid: 'r0',
        tag: 'MyComp',
        props: { title: 'Hello', count: 'count()' },
      },
    ]);

    expect(code).toContain("t:'comp'");
    expect(code).toContain("pid:'r0'");
    expect(code).toContain("tag:'MyComp'");
    expect(code).toContain("'title':'Hello'");
    expect(code).toContain("'count':'count()'");
  });

  it('serializes component descriptor with empty props', () => {
    const code = serializeBindings([
      { t: 'comp', pid: 'r0', tag: 'Empty', props: {} },
    ]);

    expect(code).toContain('props:{}');
  });

  it('serializes a defer descriptor with all fields', () => {
    const code = serializeBindings([
      {
        t: 'defer',
        pid: 'r0',
        trigger: 'when',
        load: 'lazy()',
        when: 'cond()',
        placeholder: 'Skel',
        priority: 'high',
        timeout: 5000,
      },
    ]);

    expect(code).toContain("t:'defer'");
    expect(code).toContain("trigger:'when'");
    expect(code).toContain("load:'lazy()'");
    expect(code).toContain("when:'cond()'");
    expect(code).toContain("placeholder:'Skel'");
    expect(code).toContain("priority:'high'");
    expect(code).toContain('timeout:5000');
  });

  it('serializes defer descriptor with only required fields', () => {
    const code = serializeBindings([
      { t: 'defer', pid: 'r0', trigger: 'visible', load: 'lazyComp()' },
    ]);

    expect(code).toContain("t:'defer'");
    expect(code).toContain("trigger:'visible'");
    expect(code).toContain("load:'lazyComp()'");
    expect(code).not.toContain('when:');
    expect(code).not.toContain('placeholder:');
    expect(code).not.toContain('priority:');
    expect(code).not.toContain('timeout:');
  });

  it('serializes an error boundary descriptor', () => {
    const code = serializeBindings([
      { t: 'error', pid: 'r0', expr: 'errorSignal' },
    ]);

    expect(code).toContain("t:'error'");
    expect(code).toContain("pid:'r0'");
    expect(code).toContain("expr:'errorSignal'");
  });

  it('serializes a projection descriptor without fallback', () => {
    const code = serializeBindings([{ t: 'proj', pid: 'r0', name: 'header' }]);

    expect(code).toContain("t:'proj'");
    expect(code).toContain("pid:'r0'");
    expect(code).toContain("name:'header'");
    expect(code).not.toContain('fallback:');
  });

  it('serializes a projection descriptor with fallback factory', () => {
    const code = serializeBindings([
      { t: 'proj', pid: 'r0', name: 'default', fallback: '__f_fb_r0' },
    ]);

    expect(code).toContain("t:'proj'");
    expect(code).toContain("name:'default'");
    // Factory reference is a bare identifier (not quoted)
    expect(code).toContain('fallback:__f_fb_r0');
    expect(code).not.toContain("fallback:'__f_fb_r0'");
  });

  it('escapes special characters in component prop values', () => {
    const code = serializeBindings([
      { t: 'comp', pid: 'r0', tag: 'Comp', props: { msg: 'it\'s a "test"' } },
    ]);

    expect(code).toContain("'msg':'it\\'s a \"test\"'");
  });

  it('escapes special characters in defer load expression', () => {
    const code = serializeBindings([
      { t: 'defer', pid: 'r0', trigger: 'visible', load: "lazy('path')" },
    ]);

    expect(code).toContain("load:'lazy(\\'path\\')'");
  });
});

describe('Phase 3: generateDomFactory – component codegen', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('serializes component element as a regular createElement', () => {
    const nodes: PithyNode[] = [
      el('MyComponent', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { title: 'Hello' },
      }),
    ];
    const result = generateDomFactory(nodes, 'comp1');

    expect(result.code).toContain("document.createElement('MyComponent')");
    expect(result.code).toContain("t:'comp'");
  });

  it('includes component descriptor in bindings', () => {
    const nodes: PithyNode[] = [
      el('Card', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { size: 'large' },
      }),
    ];
    const result = generateDomFactory(nodes, 'comp2');

    expect(result.code).toContain("tag:'Card'");
    expect(result.code).toContain("'size':'large'");
  });

  it('component with children — children are serialized in DOM', () => {
    const nodes: PithyNode[] = [
      el('Layout', {
        nodeId: 'r0',
        isComponent: true,
        children: [el('div', { nodeId: 'r1', children: [txt('child')] })],
      }),
    ];
    const result = generateDomFactory(nodes, 'compchild');

    expect(result.code).toContain("document.createElement('Layout')");
    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("createTextNode('child')");
  });

  it('component with slot-assigned children preserves slot attribute', () => {
    const nodes: PithyNode[] = [
      el('Modal', {
        nodeId: 'r0',
        isComponent: true,
        children: [
          el('h2', { nodeId: 'r1', directives: { slot: 'header' } }),
          el('p', { nodeId: 'r2', directives: { slot: 'body' } }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'compslot');

    expect(result.code).toContain("setAttribute('slot','header')");
    expect(result.code).toContain("setAttribute('slot','body')");
  });

  it('component inside @for loop generates correct code', () => {
    const nodes: PithyNode[] = [
      el('li', {
        nodeId: 'r0',
        directives: { for: { itemVar: 'item', collectionExpr: 'items()' } },
        children: [
          el('ItemCard', {
            nodeId: 'r1',
            isComponent: true,
            attrs: { name: 'item.name' },
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'compfor');

    // Sub-factory has the component
    expect(result.code).toContain("document.createElement('ItemCard')");
    expect(result.code).toContain("t:'comp'");
    expect(result.code).toContain("tag:'ItemCard'");
  });

  it('generates valid JS for component templates', () => {
    const nodes: PithyNode[] = [
      el('App', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { theme: 'dark' },
        children: [
          el('Header', { nodeId: 'r1', isComponent: true }),
          el('Main', { nodeId: 'r2', isComponent: true }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'compvalid');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

describe('Phase 3: generateDomFactory – slot/projection codegen', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('generates comment anchor for default slot', () => {
    const nodes: PithyNode[] = [
      { type: 'slot', slotName: '', nodeId: 'r0' } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotdef');

    expect(result.code).toContain("document.createComment('slot:')");
    expect(result.code).toContain("t:'proj'");
    expect(result.code).toContain("name:''");
  });

  it('generates comment anchor for named slot', () => {
    const nodes: PithyNode[] = [
      { type: 'slot', slotName: 'header', nodeId: 'r0' } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotnamed');

    expect(result.code).toContain("document.createComment('slot:header')");
    expect(result.code).toContain("name:'header'");
  });

  it('generates fallback sub-factory for slot with fallback content', () => {
    const nodes: PithyNode[] = [
      {
        type: 'slot',
        slotName: 'footer',
        nodeId: 'r0',
        fallbackChildren: [
          {
            type: 'element',
            tagName: 'p',
            nodeId: 'r1',
            children: [
              { type: 'text', textContent: 'Default footer' } as PithyNode,
            ],
          } as PithyNode,
        ],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotfb');

    // Sub-factory for fallback content
    expect(result.code).toContain('__f_slotfb_slot_r0');
    expect(result.code).toContain("document.createElement('p')");
    expect(result.code).toContain("createTextNode('Default footer')");
    // Projection descriptor references fallback factory
    expect(result.code).toContain("t:'proj'");
    expect(result.code).toContain('fallback:__f_slotfb_slot_r0');
  });

  it('does not emit fallback factory when fallbackChildren is empty', () => {
    const nodes: PithyNode[] = [
      {
        type: 'slot',
        slotName: 'empty',
        nodeId: 'r0',
        fallbackChildren: [],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotnofb');

    expect(result.code).not.toContain('fallback:');
    expect(result.code).toContain("t:'proj'");
  });

  it('does not emit fallback factory when fallbackChildren is absent', () => {
    const nodes: PithyNode[] = [
      { type: 'slot', slotName: 'bare', nodeId: 'r0' } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotbare');

    expect(result.code).not.toContain('fallback:');
  });

  it('multiple slots in one template produce correct anchors', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        children: [
          { type: 'slot', slotName: 'header', nodeId: 'r1' } as PithyNode,
          { type: 'slot', slotName: '', nodeId: 'r2' } as PithyNode,
          { type: 'slot', slotName: 'footer', nodeId: 'r3' } as PithyNode,
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'multislot');

    expect(result.code).toContain('slot:header');
    expect(result.code).toContain("'slot:'");
    expect(result.code).toContain('slot:footer');
    // Three projection descriptors
    const projMatches = result.code.match(/t:'proj'/g);
    expect(projMatches).toHaveLength(3);
  });

  it('slot with fallback sub-factory has valid JS', () => {
    const nodes: PithyNode[] = [
      {
        type: 'slot',
        slotName: 'content',
        nodeId: 'r0',
        fallbackChildren: [
          { type: 'text', textContent: 'Fallback text' } as PithyNode,
        ],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotvalid');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('slot fallback sub-factory propagates scopeId', () => {
    const nodes: PithyNode[] = [
      {
        type: 'slot',
        slotName: '',
        nodeId: 'r0',
        fallbackChildren: [
          { type: 'element', tagName: 'span', nodeId: 'r1' } as PithyNode,
        ],
      } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'slotscope', 'pithy-xyz');

    expect(result.code).toContain('data-scope-pithy-xyz');
  });
});

describe('Phase 3: generateDomFactory – defer codegen', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('serializes defer element as normal element with descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { defer: 'visible', load: 'lazyWidget()' },
      }),
    ];
    const result = generateDomFactory(nodes, 'defer1');

    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("t:'defer'");
    expect(result.code).toContain("trigger:'visible'");
    expect(result.code).toContain("load:'lazyWidget()'");
  });

  it('defer with all options produces complete descriptor', () => {
    const nodes: PithyNode[] = [
      el('section', {
        nodeId: 'r0',
        directives: {
          defer: 'when',
          load: 'lazy()',
          when: 'ready()',
          placeholder: 'Skel',
          deferPriority: 'low',
          deferTimeout: 8000,
        },
      }),
    ];
    const result = generateDomFactory(nodes, 'deferall');

    expect(result.code).toContain("trigger:'when'");
    expect(result.code).toContain("when:'ready()'");
    expect(result.code).toContain("placeholder:'Skel'");
    expect(result.code).toContain("priority:'low'");
    expect(result.code).toContain('timeout:8000');
  });

  it('generates valid JS for defer templates', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { defer: 'visible', load: 'lazy()' },
        children: [txt('placeholder content')],
      }),
    ];
    const result = generateDomFactory(nodes, 'defervalid');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

describe('Phase 3: generateDomFactory – error boundary codegen', () => {
  // @codex:example pithy.aot.generate-dom-factory
  it('serializes error boundary element with descriptor', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { error: 'errState' },
        children: [el('p', { nodeId: 'r1' })],
      }),
    ];
    const result = generateDomFactory(nodes, 'err1');

    expect(result.code).toContain("document.createElement('div')");
    expect(result.code).toContain("t:'error'");
    expect(result.code).toContain("expr:'errState'");
  });

  it('error boundary with nested components', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { error: 'errorSig' },
        children: [
          el('DangerousComp', {
            nodeId: 'r1',
            isComponent: true,
            attrs: { data: 'getData()' },
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'errnest');

    expect(result.code).toContain("t:'error'");
    expect(result.code).toContain("t:'comp'");
  });

  it('generates valid JS for error boundary templates', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { error: 'e' },
        children: [txt('Safe content')],
      }),
    ];
    const result = generateDomFactory(nodes, 'errvalid');
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });
});

describe('Phase 3: serializeNode – slot attribute', () => {
  // @codex:example pithy.aot.serialize-node
  it('sets slot attribute on elements with directives.slot', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { slot: 'header' },
    });
    serializeNode(node, ctx);

    expect(ctx.lines).toContain("e0.setAttribute('slot','header');");
  });

  it('sets empty slot attribute for default slot assignment', () => {
    const ctx = createSerializeContext();
    const node = el('p', {
      nodeId: 'r0',
      directives: { slot: '' },
    });
    serializeNode(node, ctx);

    expect(ctx.lines).toContain("e0.setAttribute('slot','');");
  });

  it('does not set slot attribute when no slot directive', () => {
    const ctx = createSerializeContext();
    const node = el('div', {
      nodeId: 'r0',
      directives: { events: { click: 'fn()' } },
    });
    serializeNode(node, ctx);

    const slotLine = ctx.lines.find(l => l.includes("'slot'"));
    expect(slotLine).toBeUndefined();
  });
});

describe('Phase 3: edge cases and integration', () => {
  it('component + defer on same element emits both descriptors', () => {
    const nodes: PithyNode[] = [
      el('LazyComp', {
        nodeId: 'r0',
        isComponent: true,
        attrs: { mode: 'lazy' },
        directives: { defer: 'visible', load: 'lazyHandle()' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'comp')).toBeDefined();
    expect(result.find(d => d.t === 'defer')).toBeDefined();
  });

  it('component + error boundary on same element emits both', () => {
    const nodes: PithyNode[] = [
      el('SafeComp', {
        nodeId: 'r0',
        isComponent: true,
        directives: { error: 'errSig' },
      }),
    ];
    const result = generateBindings(nodes);

    expect(result.find(d => d.t === 'comp')).toBeDefined();
    expect(result.find(d => d.t === 'error')).toBeDefined();
  });

  it('slot inside component template works correctly', () => {
    const nodes: PithyNode[] = [
      el('Wrapper', {
        nodeId: 'r0',
        isComponent: true,
        children: [{ type: 'slot', slotName: '', nodeId: 'r1' } as PithyNode],
      }),
    ];
    const result = generateDomFactory(nodes, 'slotincomp');

    expect(result.code).toContain("document.createElement('Wrapper')");
    expect(result.code).toContain("document.createComment('slot:')");
    expect(result.code).toContain("t:'proj'");
    expect(result.code).toContain("t:'comp'");
  });

  it('@if branch containing component generates correct sub-factory', () => {
    const nodes: PithyNode[] = [
      el('div', {
        nodeId: 'r0',
        directives: { if: 'show()' },
        children: [
          el('Alert', {
            nodeId: 'r1',
            isComponent: true,
            attrs: { level: 'warn' },
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'ifc');

    expect(result.code).toContain("t:'if'");
    expect(result.code).toContain("t:'comp'");
    expect(result.code).toContain("tag:'Alert'");
  });

  it('slot inside @for loop generates correct code', () => {
    const nodes: PithyNode[] = [
      el('li', {
        nodeId: 'r0',
        directives: { for: { itemVar: 'item', collectionExpr: 'items()' } },
        children: [
          { type: 'slot', slotName: 'item-content', nodeId: 'r1' } as PithyNode,
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'forslot');

    expect(result.code).toContain("t:'for'");
    expect(result.code).toContain("t:'proj'");
    expect(result.code).toContain("name:'item-content'");
  });

  it('deeply nested: component > error > defer produces valid JS', () => {
    const nodes: PithyNode[] = [
      el('App', {
        nodeId: 'r0',
        isComponent: true,
        children: [
          el('div', {
            nodeId: 'r1',
            directives: { error: 'appErr' },
            children: [
              el('section', {
                nodeId: 'r2',
                directives: { defer: 'visible', load: 'lazySec()' },
                children: [txt('Loaded')],
              }),
            ],
          }),
        ],
      }),
    ];
    const result = generateDomFactory(nodes, 'deep3');

    expect(result.code).toContain("t:'comp'");
    expect(result.code).toContain("t:'error'");
    expect(result.code).toContain("t:'defer'");
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('component with multiple prop types — expressions, strings, booleans', () => {
    const nodes: PithyNode[] = [
      el('DataGrid', {
        nodeId: 'r0',
        isComponent: true,
        attrs: {
          rows: 'getData()',
          title: 'My Grid',
          striped: 'true',
          'page-size': '20',
        },
      }),
    ];
    const result = generateBindings(nodes);
    const comp = result.find(d => d.t === 'comp') as any;

    expect(comp.props).toEqual({
      rows: 'getData()',
      title: 'My Grid',
      striped: 'true',
      'page-size': '20',
    });
  });

  it('empty template with only slot produces valid code', () => {
    const nodes: PithyNode[] = [
      { type: 'slot', slotName: '', nodeId: 'r0' } as PithyNode,
    ];
    const result = generateDomFactory(nodes, 'onlyslot');

    expect(result.code).toContain("document.createComment('slot:')");
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('component without nodeId skips comp descriptor but recurses into children', () => {
    // When isComponent is true but nodeId is missing, the `if (pid)` guard
    // in collectBindings skips all descriptor extraction for that node.
    // Children with nodeIds should still produce their own descriptors.
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'mycomp',
        originalTagName: 'MyComp',
        isComponent: true,
        attrs: { title: 'Hello' },
        children: [
          el('span', { nodeId: 'r1', directives: { ref: 'childRef' } }),
        ],
      } as PithyNode,
    ];
    const result = generateBindings(nodes);

    // No comp descriptor for the parent (no nodeId)
    expect(result.find(d => d.t === 'comp')).toBeUndefined();
    // Child's ref descriptor is still extracted
    expect(result.find(d => d.t === 'ref')).toBeDefined();
    expect(
      result.find(d => d.t === 'ref' && (d as any).name === 'childRef')
    ).toBeDefined();
  });

  it('slot node without nodeId uses synthetic pid from comment counter', () => {
    // When a slot node has no nodeId, processNodes falls back to `_slot_${ctx.commentCount}`
    // using the factory-unique comment counter to avoid collisions across nesting levels.
    const nodes: PithyNode[] = [
      el('div', { nodeId: 'r0' }),
      { type: 'slot', slotName: 'mid' } as PithyNode, // no nodeId
      el('p', { nodeId: 'r2' }),
    ];
    const result = generateDomFactory(nodes, 'synthslot');

    // Comment anchor is still created
    expect(result.code).toContain("document.createComment('slot:mid')");
    // Projection descriptor uses synthetic pid based on comment counter (first comment = 0)
    expect(result.code).toContain("pid:'_slot_0'");
    expect(result.code).toContain("t:'proj'");
    // eslint-disable-next-line no-new-func -- validates generated codegen output is syntactically valid JS
    expect(() => new Function(result.code)).not.toThrow();
  });

  it('defer element without nodeId skips defer descriptor but recurses children', () => {
    // When @defer is on an element without nodeId, the `if (pid)` guard
    // in collectBindings skips the defer descriptor. Children are still walked.
    const nodes: PithyNode[] = [
      {
        type: 'element',
        tagName: 'div',
        directives: { defer: 'visible', load: 'lazyComp()' },
        children: [
          el('span', {
            nodeId: 'r1',
            directives: { events: { click: 'fn()' } },
          }),
        ],
      } as PithyNode,
    ];
    const result = generateBindings(nodes);

    // No defer descriptor for the parent (no nodeId)
    expect(result.find(d => d.t === 'defer')).toBeUndefined();
    // Child's event descriptor is still extracted
    expect(result.find(d => d.t === 'event')).toBeDefined();
  });
});

describe('generateDomFactory (template components)', () => {
  const templateComponents = new Set(['For']);

  const forNode = (children: PithyNode[]) =>
    el('For', {
      nodeId: 'r1',
      isComponent: true,
      attrs: { list: 'items' },
      children,
    });

  const item = () =>
    el('li', {
      nodeId: 'r2',
      parentId: 'r1',
      children: [
        txt('{{ item() }}', {
          parentId: 'r2',
          interpolations: [
            { target: 'text', raw: '{{ item() }}', expression: 'item()' },
          ],
        }),
      ],
    });

  it('emits the children of a listed component as a wrappable sub-factory', () => {
    const { code } = generateDomFactory([forNode([item()])], 'h', undefined, {
      templateComponents,
    });

    expect(code).toContain('function __f_h_tpl_r1(__ctx,__wrap){');
    expect(code).toContain(
      'return __applyBindings((__wrap?__wrap(f):f),__b_h_tpl_r1,__ctx);'
    );
    expect(code).toContain(
      "{t:'comp',pid:'r1',tag:'For',props:{'list':'items'},children:__f_h_tpl_r1}"
    );
  });

  it('keeps the children and their bindings out of the parent factory', () => {
    const { code } = generateDomFactory([forNode([item()])], 'h', undefined, {
      templateComponents,
    });
    const parent = code.slice(code.indexOf('const __b_h='));

    expect(parent).not.toContain("createElement('li')");
    expect(parent).not.toContain("t:'interp'");
    expect(code.slice(0, code.indexOf('const __b_h='))).toContain(
      "{t:'interp',pid:'r2',parts:[{e:'item()'}]}"
    );
  });

  it('binds a direct text child against the child factory fragment', () => {
    const text = txt('{{ item() }}', {
      parentId: 'r1',
      interpolations: [
        { target: 'text', raw: '{{ item() }}', expression: 'item()' },
      ],
    });
    const { code } = generateDomFactory([forNode([text])], 'h', undefined, {
      templateComponents,
    });

    expect(code).toContain("{t:'interp',pid:'',parts:[{e:'item()'}]}");
    expect(code).not.toContain("{t:'interp',pid:'r1'");
  });

  it('marks the anchor of a structural child with the slot it was assigned', () => {
    const fallback = el('em', {
      nodeId: 'r2',
      parentId: 'r1',
      directives: { if: 'show()', slot: 'fallback' },
    });
    const { code } = generateDomFactory(
      [forNode([el('p', { nodeId: 'r3', parentId: 'r1' }), fallback])],
      'h',
      undefined,
      { templateComponents }
    );

    expect(code).toContain("c0.__pithyAnchorSlot='fallback';");
    expect(code).not.toContain("setAttribute('slot','fallback')");
  });

  it.each([
    ['slot on @else only', undefined, 'fallback'],
    ['slot on @if only', 'fallback', undefined],
    ['different slots', 'fallback', 'other'],
  ])(
    'places a chain by its first branch and warns: %s',
    (_label, headSlot, elseSlot) => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const head = el('em', {
          nodeId: 'r2',
          parentId: 'r1',
          directives: { if: 'show()', slot: headSlot },
        });
        const other = el('i', {
          nodeId: 'r3',
          parentId: 'r1',
          directives: { else: true, slot: elseSlot },
        });
        const { code } = generateDomFactory(
          [forNode([head, other])],
          'h',
          undefined,
          { templateComponents }
        );

        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining('carry different slots')
        );
        expect(code.includes("__pithyAnchorSlot='fallback'")).toBe(
          headSlot === 'fallback'
        );
        expect(code).not.toContain("setAttribute('slot'");
      } finally {
        warnSpy.mockRestore();
      }
    }
  );

  it('does not count a stray @else after a finished chain as one of its branches', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const branch = (nodeId: string, directives: PithyNode['directives']) =>
        el('em', { nodeId, parentId: 'r1', directives });
      generateDomFactory(
        [
          forNode([
            branch('r2', { if: 'a()', slot: 'fallback' }),
            branch('r3', { else: true, slot: 'fallback' }),
            branch('r4', { else: true }),
          ]),
        ],
        'h',
        undefined,
        { templateComponents }
      );

      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy).toHaveBeenCalledWith(
        '[pithy:aot] @else has no @if directly before it; <em> is dropped'
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('warns for an @else-if that carries a different slot', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const branch = (nodeId: string, directives: PithyNode['directives']) =>
        el('em', { nodeId, parentId: 'r1', directives });
      generateDomFactory(
        [
          forNode([
            branch('r2', { if: 'a()', slot: 'fallback' }),
            branch('r3', { elseIf: 'b()' }),
            branch('r4', { else: true, slot: 'fallback' }),
          ]),
        ],
        'h',
        undefined,
        { templateComponents }
      );

      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('does not warn when every branch of a chain carries the same slot', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const branch = (nodeId: string, directives: PithyNode['directives']) =>
        el('em', { nodeId, parentId: 'r1', directives });
      generateDomFactory(
        [
          forNode([
            branch('r2', { if: 'a()', slot: 'fallback' }),
            branch('r3', { elseIf: 'b()', slot: 'fallback' }),
            branch('r4', { else: true, slot: 'fallback' }),
          ]),
        ],
        'h',
        undefined,
        { templateComponents }
      );

      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('keeps the slot attribute on a child with no structural directive', () => {
    const fallback = el('em', {
      nodeId: 'r2',
      parentId: 'r1',
      directives: { slot: 'fallback' },
    });
    const { code } = generateDomFactory([forNode([fallback])], 'h', undefined, {
      templateComponents,
    });

    expect(code).toContain("setAttribute('slot','fallback')");
    expect(code).not.toContain('__pithyAnchorSlot');
  });

  it('wraps a child factory that has no bindings too', () => {
    const { code } = generateDomFactory(
      [forNode([el('hr', { nodeId: 'r2' })])],
      'h',
      undefined,
      { templateComponents }
    );

    expect(code).toContain(
      'return __applyBindings((__wrap?__wrap(f):f),[],__ctx);'
    );
  });

  it('nests: an inner listed component gets its own factory', () => {
    const inner = el('For', {
      nodeId: 'r2',
      parentId: 'r1',
      isComponent: true,
      attrs: { list: 'item().members' },
      children: [el('i', { nodeId: 'r3', parentId: 'r2' })],
    });
    const { code } = generateDomFactory([forNode([inner])], 'h', undefined, {
      templateComponents,
    });

    expect(code).toContain('function __f_h_tpl_r1_tpl_r2(__ctx,__wrap){');
    expect(code).toContain('children:__f_h_tpl_r1_tpl_r2}');
  });

  it('reaches a listed component inside a structural branch', () => {
    const branch = el('div', {
      nodeId: 'r0',
      directives: { if: 'show()' },
      children: [forNode([item()])],
    });
    const { code } = generateDomFactory([branch], 'h', undefined, {
      templateComponents,
    });

    expect(code).toContain('children:__f_h_if_r0_0_tpl_r1}');
  });

  it('leaves a listed component with no children alone', () => {
    const { code } = generateDomFactory([forNode([])], 'h', undefined, {
      templateComponents,
    });

    expect(code).not.toContain('_tpl_');
    expect(code).not.toContain('children:');
  });

  it('gives components that are not listed slot factories instead', () => {
    const card = el('Card', {
      nodeId: 'r1',
      isComponent: true,
      children: [item()],
    });
    const { code } = generateDomFactory([card], 'h', undefined, {
      templateComponents,
    });

    expect(code).not.toContain('_tpl_');
    expect(code).toContain("slots:{['']:__f_h_cs_r1_0}");
  });

  it('is off without the option', () => {
    const { code } = generateDomFactory([forNode([item()])], 'h');

    expect(code).not.toContain('_tpl_');
  });
});

describe('generateDomFactory (slot content)', () => {
  const card = (children: PithyNode[]) =>
    el('Card', { nodeId: 'r1', isComponent: true, children });
  const interp = (parentId: string) =>
    txt('{{ n() }}', {
      parentId,
      interpolations: [{ target: 'text', raw: '{{ n() }}', expression: 'n()' }],
    });

  // @codex:example pithy.aot.generate-dom-factory
  it('emits one factory per slot, rendered per mount instead of inline', () => {
    const body = el('b', { nodeId: 'r2', parentId: 'r1' });
    const foot = el('i', {
      nodeId: 'r3',
      parentId: 'r1',
      directives: { slot: 'footer' },
    });
    const { code } = generateDomFactory([card([body, foot])], 'h');
    const parent = code.slice(code.indexOf('const __b_h='));

    expect(code).toContain('function __f_h_cs_r1_0(__ctx){');
    expect(code).toContain('function __f_h_cs_r1_1(__ctx){');
    expect(code).toContain(
      "{t:'comp',pid:'r1',tag:'Card',props:{},slots:{['']:__f_h_cs_r1_0,['footer']:__f_h_cs_r1_1}}"
    );
    expect(parent).not.toContain("createElement('b')");
    expect(parent).not.toContain("createElement('i')");
  });

  it('leaves draining onDestroy() to whoever mounts the slot', () => {
    const { code } = generateDomFactory(
      [card([el('b', { nodeId: 'r2', parentId: 'r1' })])],
      'h'
    );

    expect(code).toContain('return __applyBindings(f,[],__ctx,false);');
  });

  it("binds a direct text child against the slot's own fragment", () => {
    const { code } = generateDomFactory([card([interp('r1')])], 'h');

    expect(code).toContain("{t:'interp',pid:'',parts:[{e:'n()'}]}");
    expect(code).not.toContain("{t:'interp',pid:'r1'");
  });

  it('trims blank text off the edges of the default slot', () => {
    const { code } = generateDomFactory(
      [card([txt('  '), interp('r1'), txt('\n')])],
      'h'
    );
    const slot = code.slice(0, code.indexOf('const __b_h='));

    expect(code).toContain("slots:{['']:__f_h_cs_r1_0}");
    expect(slot.match(/createTextNode/g)).toHaveLength(1);
  });

  it('keeps `__proto__` as an ordinary slot name', () => {
    const b = el('b', {
      nodeId: 'r2',
      parentId: 'r1',
      directives: { slot: '__proto__' },
    });
    const { code } = generateDomFactory([card([b])], 'h');

    // Computed, so the literal gets an own property rather than a prototype.
    expect(code).toContain("slots:{['__proto__']:__f_h_cs_r1_0}");
  });

  it('declares no slots for whitespace-only content', () => {
    const { code } = generateDomFactory([card([txt('\n  ')])], 'h');

    expect(code).toContain("tag:'Card',props:{},slots:{}}");
    expect(code).not.toContain('_cs_');
  });

  it('warns when the branches of an @if chain name different slots', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const head = el('em', {
        nodeId: 'r2',
        parentId: 'r1',
        directives: { if: 'show()' },
      });
      const other = el('i', {
        nodeId: 'r3',
        parentId: 'r1',
        directives: { else: true, slot: 'fallback' },
      });
      generateDomFactory([card([head, other])], 'h');

      expect(warn).toHaveBeenCalledWith(
        expect.stringMatching(/^\[pithy:aot\] <Card>: .*carry different slots/)
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('binds slot content in the slot factory, not the parent', () => {
    const { code } = generateDomFactory(
      [
        card([
          el('b', {
            nodeId: 'r2',
            parentId: 'r1',
            directives: { events: { click: 'go()' } },
          }),
        ]),
      ],
      'h'
    );
    const [slot, parent] = code.split('const __b_h=');

    expect(slot).toContain("{t:'event',pid:'r2',event:'click',expr:'go()'}");
    expect(parent).not.toContain("t:'event'");
  });
});
