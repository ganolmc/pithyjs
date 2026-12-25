import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from 'vitest';
import { renderChildren, captureChildren } from '@pithyjs/core';
import { computed, signal } from '@pithyjs/signals';
import {
  registerComponent,
  getComponent,
  getComponentsByLevel,
  getComponentsByDomain,
  getAllComponents,
  clearRegistry,
  COMPONENT_LEVELS,
  COMPONENT_DOMAINS,
  type ComponentMeta,
  type ComponentHandle,
  type ComponentFactory,
} from '../src/registry/index';
import { registerAll } from '../src/registry/components';
import {
  renderBlock,
  renderPage,
  type PageDef,
} from '../src/registry/renderer';
import { captureSlot, extractSlot } from '../src/shared/slots';
import { REGISTRY_META } from '../src/registry/registry-meta';
import { Prose } from '../src/atoms/content/prose/Prose';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

type PidlLike = ComponentMeta['pidl'];

function makePidl(overrides: Partial<PidlLike> = {}): PidlLike {
  return {
    id: 'ui.test',
    name: 'Test',
    level: 'atom',
    domain: 'content',
    props: [],
    slots: [],
    ...overrides,
  };
}

function makeMeta(overrides: Partial<ComponentMeta> = {}): ComponentMeta {
  const { pidl: pidlOverride, ...restOverrides } = overrides;
  const pidl = makePidl({
    ...(pidlOverride as Partial<PidlLike>),
    // Keep pidl.id/name in sync with top-level overrides
    ...(overrides.id ? { id: overrides.id } : {}),
    ...(overrides.name ? { name: overrides.name } : {}),
  });
  return {
    id: pidl.id,
    name: pidl.name,
    level: 'atom',
    domain: 'content',
    load: () =>
      Promise.resolve({
        [pidl.name]: () => ({
          el: document.createElement('div'),
          destroy: () => {},
        }),
      }),
    ...restOverrides,
    pidl,
  };
}

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

describe('COMPONENT_LEVELS', () => {
  // @codex:example pithy.ui-kit.registry-levels
  it('contains all expected levels', () => {
    expect(COMPONENT_LEVELS).toEqual([
      'atom',
      'molecule',
      'organism',
      'section',
    ]);
  });
});

describe('COMPONENT_DOMAINS', () => {
  // @codex:example pithy.ui-kit.registry-categories
  it('contains all expected domains', () => {
    expect(COMPONENT_DOMAINS).toEqual([
      'actions',
      'content',
      'layout',
      'navigation',
      'forms',
      'data',
      'feedback',
      'sections',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/*  Registry API                                                       */
/* ------------------------------------------------------------------ */

describe('registry API', () => {
  beforeEach(() => {
    clearRegistry();
  });

  // @codex:example pithy.ui-kit.registry
  it('registers and retrieves a component by id', () => {
    const meta = makeMeta({ id: 'ui.button', name: 'Button' });
    registerComponent(meta);
    expect(getComponent('ui.button')).toBe(meta);
  });

  it('returns undefined for unregistered id', () => {
    expect(getComponent('ui.nonexistent')).toBeUndefined();
  });

  it('overwrites duplicate registration', () => {
    const first = makeMeta({ id: 'ui.button', name: 'Button' });
    const second = makeMeta({ id: 'ui.button', name: 'ButtonV2' });
    registerComponent(first);
    registerComponent(second);
    expect(getComponent('ui.button')).toBe(second);
    expect(getAllComponents()).toHaveLength(1);
  });

  // @codex:example pithy.ui-kit.registry
  it('filters by level', () => {
    registerComponent(
      makeMeta({ id: 'ui.button', level: 'atom', domain: 'actions' })
    );
    registerComponent(
      makeMeta({ id: 'ui.hero', level: 'section', domain: 'content' })
    );
    registerComponent(
      makeMeta({ id: 'ui.stack', level: 'atom', domain: 'layout' })
    );

    const atoms = getComponentsByLevel('atom');
    expect(atoms).toHaveLength(2);
    expect(atoms.map(m => m.id).sort()).toEqual(['ui.button', 'ui.stack']);

    const sections = getComponentsByLevel('section');
    expect(sections).toHaveLength(1);
    expect(sections[0].id).toBe('ui.hero');
  });

  // @codex:example pithy.ui-kit.registry
  it('filters by domain', () => {
    registerComponent(
      makeMeta({ id: 'ui.button', level: 'atom', domain: 'actions' })
    );
    registerComponent(
      makeMeta({ id: 'ui.text', level: 'atom', domain: 'content' })
    );
    registerComponent(
      makeMeta({ id: 'ui.heading', level: 'atom', domain: 'content' })
    );

    const content = getComponentsByDomain('content');
    expect(content).toHaveLength(2);
    expect(content.map(m => m.id).sort()).toEqual(['ui.heading', 'ui.text']);

    const actions = getComponentsByDomain('actions');
    expect(actions).toHaveLength(1);
    expect(actions[0].id).toBe('ui.button');
  });

  it('returns empty array for level/domain with no components', () => {
    expect(getComponentsByLevel('organism')).toEqual([]);
    expect(getComponentsByDomain('forms')).toEqual([]);
  });

  it('getAllComponents returns all registered entries', () => {
    registerComponent(makeMeta({ id: 'ui.a' }));
    registerComponent(makeMeta({ id: 'ui.b' }));
    registerComponent(makeMeta({ id: 'ui.c' }));
    expect(getAllComponents()).toHaveLength(3);
  });

  it('clearRegistry empties the store', () => {
    registerComponent(makeMeta({ id: 'ui.a' }));
    registerComponent(makeMeta({ id: 'ui.b' }));
    clearRegistry();
    expect(getAllComponents()).toHaveLength(0);
    expect(getComponent('ui.a')).toBeUndefined();
  });

  it('load() returns the component factory', async () => {
    const factory = () => ({
      el: document.createElement('span'),
      destroy: () => {},
    });
    const meta = makeMeta({
      id: 'ui.test',
      load: () => Promise.resolve({ Test: factory }),
    });
    registerComponent(meta);

    const mod = await getComponent('ui.test')!.load();
    expect(mod.Test).toBe(factory);
  });
});

/* ------------------------------------------------------------------ */
/*  V0.1 component registrations                                       */
/* ------------------------------------------------------------------ */

const expectedIds = [
  'ui.button',
  'ui.icon-group',
  'ui.segmented-control',
  'ui.text',
  'ui.heading',
  'ui.image',
  'ui.icon',
  'ui.badge',
  'ui.stat',
  'ui.callout',
  'ui.prose',
  'ui.tile',
  'ui.action-tile',
  'ui.code-block',
  'ui.tabs',
  'ui.donut',
  'ui.gauge',
  'ui.bars',
  'ui.stacked-bar',
  'ui.line-area',
  'ui.line',
  'ui.metric-frame',
  'ui.stat-tile',
  'ui.source-status-list',
  'ui.input',
  'ui.select',
  'ui.textarea',
  'ui.checkbox',
  'ui.checkbox-group',
  'ui.radio',
  'ui.radio-group',
  'ui.toggle',
  'ui.slider',
  'ui.file-picker',
  'ui.form-field',
  'ui.search-input',
  'ui.form',
  'ui.dynamic-form',
  'ui.subscribe-form',
  'ui.stack',
  'ui.grid',
  'ui.grid-item',
  'ui.smart-container',
  'ui.page-section',
  'ui.hero-section',
  'ui.features-section',
  'ui.cta-section',
  'ui.contact-section',
  'ui.faq-section',
  'ui.footer-section',
  'ui.navbar',
  'ui.card',
  'ui.accordion',
  'ui.modal',
  'ui.alert-dialog',
  'ui.toast',
  'ui.table-of-contents',
  'ui.command-palette',
  'ui.docs-sidebar',
  'ui.side-nav',
];

describe('V0.1 registrations', () => {
  // Re-populate registry before V0.1 assertions. registerAll() is safe to
  // call repeatedly and does not depend on module-cache side-effects, so
  // this works reliably regardless of import order across test files.
  beforeAll(() => {
    clearRegistry();
    registerAll();
  });

  it(`registers all ${expectedIds.length} V0.1 components`, () => {
    expect(getAllComponents()).toHaveLength(expectedIds.length);
  });

  it('has correct atom count', () => {
    expect(getComponentsByLevel('atom')).toHaveLength(36);
  });

  it('has correct molecule count', () => {
    expect(getComponentsByLevel('molecule')).toHaveLength(5);
  });

  it('has correct organism count', () => {
    expect(getComponentsByLevel('organism')).toHaveLength(13);
  });

  it('has correct section count', () => {
    expect(getComponentsByLevel('section')).toHaveLength(6);
  });

  it('has correct domain distribution', () => {
    expect(getComponentsByDomain('actions')).toHaveLength(3);
    expect(getComponentsByDomain('content')).toHaveLength(14);
    expect(getComponentsByDomain('forms')).toHaveLength(15);
    expect(getComponentsByDomain('layout')).toHaveLength(5);
    expect(getComponentsByDomain('sections')).toHaveLength(6);
    expect(getComponentsByDomain('navigation')).toHaveLength(5);
    expect(getComponentsByDomain('feedback')).toHaveLength(3);
    expect(getComponentsByDomain('data')).toHaveLength(9);
  });

  it('every entry has a PIDL with matching id', () => {
    for (const meta of getAllComponents()) {
      expect(meta.pidl).toBeDefined();
      expect(meta.pidl.id).toBe(meta.id);
      expect(meta.pidl.name).toBe(meta.name);
    }
  });

  it('every entry has a load function', () => {
    for (const meta of getAllComponents()) {
      expect(typeof meta.load).toBe('function');
    }
  });

  it.each(expectedIds)('registers %s', id => {
    const meta = getComponent(id);
    expect(meta).toBeDefined();
    expect(meta!.id).toBe(id);
  });

  // @codex:example pithy.ui-kit.registry
  it('load() resolves Button factory and renders', async () => {
    const meta = getComponent('ui.button')!;
    const mod = await meta.load();
    const factory = mod[meta.name];
    expect(factory).toBeTypeOf('function');

    const { el, destroy } = (factory as ComponentFactory)();
    expect(el).toBeInstanceOf(HTMLElement);
    expect(typeof destroy).toBe('function');
    destroy();
  });

  it('load() resolves Stack factory and renders', async () => {
    const meta = getComponent('ui.stack')!;
    const mod = await meta.load();
    const factory = mod[meta.name];
    expect(factory).toBeTypeOf('function');

    const { el, destroy } = (factory as ComponentFactory)();
    expect(el).toBeInstanceOf(HTMLElement);
    destroy();
  });

  it("every component's load() resolves a module with the named export", async () => {
    for (const meta of getAllComponents()) {
      const mod = await meta.load();
      expect(
        mod[meta.name],
        `${meta.id} should export ${meta.name}`
      ).toBeTypeOf('function');
    }
  });
});

/* ------------------------------------------------------------------ */
/*  registerAll() idempotency                                          */
/* ------------------------------------------------------------------ */

describe('registerAll()', () => {
  beforeEach(() => clearRegistry());

  // @codex:example pithy.ui-kit.registry-components
  it('populates the registry', () => {
    expect(getAllComponents()).toHaveLength(0);
    registerAll();
    expect(getAllComponents()).toHaveLength(expectedIds.length);
  });

  it('is idempotent — calling twice does not duplicate entries', () => {
    registerAll();
    registerAll();
    expect(getAllComponents()).toHaveLength(expectedIds.length);
  });
});

/* ------------------------------------------------------------------ */
/*  Validation warnings                                                */
/* ------------------------------------------------------------------ */

describe('registerComponent validation', () => {
  beforeEach(() => clearRegistry());

  it('warns on invalid level in DEV', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerComponent(makeMeta({ id: 'ui.bad-level', level: 'bogus' as any }));
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('invalid level "bogus"')
    );
    spy.mockRestore();
  });

  it('warns on invalid domain in DEV', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerComponent(makeMeta({ id: 'ui.bad-domain', domain: 'nope' as any }));
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('invalid domain "nope"')
    );
    spy.mockRestore();
  });

  it('still registers components with invalid level/domain', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerComponent(
      makeMeta({ id: 'ui.bad', level: 'x' as any, domain: 'y' as any })
    );
    expect(getComponent('ui.bad')).toBeDefined();
    vi.restoreAllMocks();
  });

  it('warns in DEV when overwriting an existing registration', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    registerComponent(makeMeta({ id: 'ui.dup' }));
    registerComponent(makeMeta({ id: 'ui.dup' }));
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('already registered')
    );
    spy.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  fromPidl malformed PIDL                                            */
/* ------------------------------------------------------------------ */

describe('fromPidl malformed PIDL', () => {
  beforeEach(() => clearRegistry());

  it(`registers all ${expectedIds.length} V0.1 components from well-formed PIDLs`, () => {
    registerAll();
    expect(getAllComponents()).toHaveLength(expectedIds.length);
  });

  it('does not log errors when all PIDLs have valid required fields', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mod = await import('../src/registry/components');
    clearRegistry();
    mod.registerAll();
    expect(getAllComponents()).toHaveLength(expectedIds.length);
    // No error should have been logged (all PIDLs are valid)
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Renderer — renderBlock                                             */
/* ------------------------------------------------------------------ */

// Factory helper that creates a simple <div> with optional inner structure
function makeFactory(name: string, innerHTML = ''): () => ComponentHandle {
  return () => {
    const el = document.createElement('div');
    el.setAttribute('data-component', name);
    if (innerHTML) el.innerHTML = innerHTML;
    const destroy = vi.fn();
    return { el, destroy };
  };
}

function registerFake(id: string, name: string, innerHTML = ''): void {
  const factory = makeFactory(name, innerHTML);
  registerComponent({
    id,
    name,
    level: 'atom',
    domain: 'content',
    pidl: makePidl({ id, name }),
    load: () => Promise.resolve({ [name]: factory }),
  });
}

function minimalPageDef(
  blocks: Record<string, any>,
  rootBlockIds: string[]
): PageDef {
  return {
    schema: 'test/0.1',
    blocks,
    pages: [{ id: 'main', title: 'Test', blocks: rootBlockIds }],
  };
}

describe('renderBlock', () => {
  beforeEach(() => clearRegistry());

  it('returns null for missing block ID', async () => {
    const pageDef = minimalPageDef({}, []);
    const result = await renderBlock('nope', pageDef, []);
    expect(result).toBeNull();
  });

  it('reports status when block ID is missing', async () => {
    const pageDef = minimalPageDef({}, []);
    const status = vi.fn();
    await renderBlock('nope', pageDef, [], status);
    expect(status).toHaveBeenCalledWith(expect.stringContaining('not found'));
  });

  it('returns null for unregistered component type', async () => {
    const pageDef = minimalPageDef({ b1: { type: 'ui.unknown', props: {} } }, [
      'b1',
    ]);
    const result = await renderBlock('b1', pageDef, []);
    expect(result).toBeNull();
  });

  it('reports status when component type is not in registry', async () => {
    const pageDef = minimalPageDef({ b1: { type: 'ui.unknown', props: {} } }, [
      'b1',
    ]);
    const status = vi.fn();
    await renderBlock('b1', pageDef, [], status);
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('not in registry')
    );
  });

  it('names the block in onFailure when it produces no element', async () => {
    const pageDef = minimalPageDef({ b1: { type: 'ui.unknown', props: {} } }, [
      'b1',
    ]);
    const onFailure = vi.fn();
    await renderBlock('b1', pageDef, [], undefined, undefined, onFailure);
    expect(onFailure).toHaveBeenCalledWith({
      blockId: 'b1',
      message: 'Component "ui.unknown" not in registry',
    });
  });

  // The parent renders and returns an element, so its own result says nothing
  // about the child — onFailure is the only place the child is named.
  it('names a slot child that produced no element, while the parent renders', async () => {
    registerFake(
      'ui.slotted',
      'Slotted',
      '<div class="inner"><div data-slot></div></div>'
    );
    const pageDef = minimalPageDef(
      {
        s: { type: 'ui.slotted', props: {}, slots: { default: ['broken'] } },
        broken: { type: 'ui.unknown', props: {} },
      },
      ['s']
    );
    const onFailure = vi.fn();

    const el = await renderBlock(
      's',
      pageDef,
      [],
      undefined,
      undefined,
      onFailure
    );

    expect(el).not.toBeNull();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith({
      blockId: 'broken',
      message: 'Component "ui.unknown" not in registry',
    });
  });

  it('returns null when module export name does not match', async () => {
    registerComponent({
      id: 'ui.broken',
      name: 'Broken',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.broken', name: 'Broken' }),
      load: () => Promise.resolve({ WrongName: makeFactory('wrong') }),
    });
    const pageDef = minimalPageDef({ b1: { type: 'ui.broken', props: {} } }, [
      'b1',
    ]);
    const status = vi.fn();
    const result = await renderBlock('b1', pageDef, [], status);
    expect(result).toBeNull();
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('export not found')
    );
  });

  it('returns null when module export is not a function', async () => {
    registerComponent({
      id: 'ui.not-fn',
      name: 'NotFn',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.not-fn', name: 'NotFn' }),
      load: () => Promise.resolve({ NotFn: 'i-am-a-string' }),
    });
    const pageDef = minimalPageDef({ b1: { type: 'ui.not-fn', props: {} } }, [
      'b1',
    ]);
    const status = vi.fn();
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await renderBlock('b1', pageDef, [], status);
    expect(result).toBeNull();
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('not a component factory')
    );
    spy.mockRestore();
  });

  // @codex:example pithy.ui-kit.registry-renderer
  it('renders a simple block and collects its destroyer', async () => {
    registerFake('ui.box', 'Box');
    const pageDef = minimalPageDef({ b1: { type: 'ui.box', props: {} } }, [
      'b1',
    ]);
    const destroyers: Array<() => void> = [];
    const el = await renderBlock('b1', pageDef, destroyers);

    expect(el).toBeInstanceOf(HTMLElement);
    expect((el as HTMLElement).getAttribute('data-component')).toBe('Box');
    expect(destroyers).toHaveLength(1);
  });

  it('owns what a block component creates during setup', async () => {
    const source = signal(0);
    let recomputes = 0;
    registerComponent({
      id: 'ui.probe',
      name: 'Probe',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.probe', name: 'Probe' }),
      load: () =>
        Promise.resolve({
          Probe: () => {
            computed(() => {
              recomputes += 1;
              return source();
            }).subscribe(() => {});
            const node = document.createElement('div');
            node.setAttribute('data-component', 'Probe');
            return { el: node, destroy: () => {} };
          },
        }),
    });

    const pageDef = minimalPageDef({ b1: { type: 'ui.probe', props: {} } }, [
      'b1',
    ]);
    const destroyers: Array<() => void> = [];
    await renderBlock('b1', pageDef, destroyers);

    source.set(1);
    const afterMount = recomputes;
    expect(afterMount, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    expect(destroyers).toHaveLength(1);
    for (let i = destroyers.length - 1; i >= 0; i--) destroyers[i]();

    source.set(2);
    expect(recomputes, 'the setup computed outlived the block').toBe(
      afterMount
    );
  });

  it('applies extra CSS classes from block props', async () => {
    registerFake('ui.box', 'Box');
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.box', props: { class: 'u-p-md u-mt-lg' } } },
      ['b1']
    );
    const el = (await renderBlock('b1', pageDef, [])) as HTMLElement;
    expect(el.classList.contains('u-p-md')).toBe(true);
    expect(el.classList.contains('u-mt-lg')).toBe(true);
  });

  it('warns in DEV when a block prop is not declared in PIDL', async () => {
    registerFake('ui.box', 'Box');
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.box', props: { headig: 'typo' } } },
      ['b1']
    );
    await renderBlock('b1', pageDef, []);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('unknown prop "headig"')
    );
    spy.mockRestore();
  });

  it('does not warn for class prop (handled separately)', async () => {
    registerFake('ui.box', 'Box');
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.box', props: { class: 'u-p-md' } } },
      ['b1']
    );
    await renderBlock('b1', pageDef, []);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('appends text content to leaf blocks', async () => {
    registerFake('ui.leaf', 'Leaf');
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.leaf', props: {}, text: 'Hello' } },
      ['b1']
    );
    const el = (await renderBlock('b1', pageDef, [])) as HTMLElement;
    expect(el.textContent).toBe('Hello');
  });

  it('does NOT append text when block has children', async () => {
    registerFake('ui.parent', 'Parent', '<div data-slot></div>');
    registerFake('ui.child', 'Child');
    const pageDef = minimalPageDef(
      {
        p: {
          type: 'ui.parent',
          props: {},
          text: 'Ignored',
          slots: { default: ['c'] },
        },
        c: { type: 'ui.child', props: {} },
      },
      ['p']
    );
    const el = (await renderBlock('p', pageDef, [])) as HTMLElement;
    // Text "Ignored" should NOT be in the root
    expect(el.childNodes[0].textContent).not.toBe('Ignored');
  });

  it('projects children into [data-slot] element', async () => {
    registerFake(
      'ui.slotted',
      'Slotted',
      '<div class="inner"><div data-slot></div></div>'
    );
    registerFake('ui.child', 'Child');
    const pageDef = minimalPageDef(
      {
        s: { type: 'ui.slotted', props: {}, slots: { default: ['c1', 'c2'] } },
        c1: { type: 'ui.child', props: {} },
        c2: { type: 'ui.child', props: {} },
      },
      ['s']
    );
    const el = (await renderBlock('s', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot]')!;
    expect(slot.children).toHaveLength(2);
    expect(slot.children[0].getAttribute('data-component')).toBe('Child');
    expect(slot.children[1].getAttribute('data-component')).toBe('Child');
  });

  it('stamps data-media-fit on slotted children from the slot media field', async () => {
    registerComponent({
      id: 'ui.media-host',
      name: 'MediaHost',
      level: 'organism',
      domain: 'content',
      pidl: makePidl({
        id: 'ui.media-host',
        name: 'MediaHost',
        slots: [{ name: 'media', media: 'logo' }],
      }),
      load: () =>
        Promise.resolve({
          MediaHost: makeFactory('MediaHost', '<div data-slot="media"></div>'),
        }),
    });
    registerFake('ui.child', 'Child');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.media-host', props: {}, slots: { media: ['c'] } },
        c: { type: 'ui.child', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const child = el.querySelector('[data-component="Child"]')!;
    expect(child.getAttribute('data-media-fit')).toBe('logo');
  });

  describe('construction-time injection for content-conditional anchors', () => {
    // Mirrors Card: builds the `media` wrapper only when media content exists,
    // consuming projected children via captureChildren()/extractSlot at
    // construction. Pre-2.7.7, the renderer projected post-construction into a
    // pre-existing [data-slot] anchor that this component never emitted → drop.
    function registerConditionalCard(id = 'ui.cond-card', name = 'CondCard') {
      const factory = () => {
        const { el: childFragment, destroy } = captureChildren();
        const root = document.createElement('article');
        root.setAttribute('data-component', name);
        const layout = document.createElement('div');
        captureSlot(layout, 'default');
        root.appendChild(layout);

        const media = extractSlot(childFragment, 'media');
        if (media) {
          const wrap = document.createElement('div');
          wrap.className = 'cond-media';
          captureSlot(wrap, 'media');
          wrap.appendChild(media);
          layout.appendChild(wrap);
        }

        if (childFragment.childNodes.length > 0) {
          const body = document.createElement('div');
          body.className = 'cond-body';
          body.appendChild(childFragment);
          layout.appendChild(body);
        }
        return { el: root, destroy };
      };
      registerComponent({
        id,
        name,
        level: 'organism',
        domain: 'content',
        pidl: makePidl({ id, name }),
        load: () => Promise.resolve({ [name]: factory }),
      });
    }

    it('injects a named-slot child into a conditionally-built wrapper', async () => {
      registerConditionalCard();
      registerFake('ui.child', 'Child');
      const pageDef = minimalPageDef(
        {
          c: { type: 'ui.cond-card', props: {}, slots: { media: ['m'] } },
          m: { type: 'ui.child', props: {} },
        },
        ['c']
      );
      const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
      const media = el.querySelector('.cond-media');
      expect(media).not.toBeNull();
      expect(media!.querySelector("[data-component='Child']")).not.toBeNull();
    });

    it('routes default-slot children to the body, not the named wrapper', async () => {
      registerConditionalCard();
      registerFake('ui.body-child', 'BodyChild');
      registerFake('ui.media-child', 'MediaChild');
      const pageDef = minimalPageDef(
        {
          c: {
            type: 'ui.cond-card',
            props: {},
            slots: { default: ['b'], media: ['m'] },
          },
          b: { type: 'ui.body-child', props: {} },
          m: { type: 'ui.media-child', props: {} },
        },
        ['c']
      );
      const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
      expect(
        el.querySelector(".cond-body [data-component='BodyChild']")
      ).not.toBeNull();
      expect(
        el.querySelector(".cond-media [data-component='MediaChild']")
      ).not.toBeNull();
      expect(
        el.querySelector(".cond-body [data-component='MediaChild']")
      ).toBeNull();
      expect(
        el.querySelector(".cond-media [data-component='BodyChild']")
      ).toBeNull();
    });

    it('keeps an unextracted named slot inert instead of leaking it as content', async () => {
      const factory = () => {
        const { el: childFragment, destroy } = captureChildren();
        const root = document.createElement('article');
        root.setAttribute('data-component', 'LeakCard');
        const body = document.createElement('div');
        body.className = 'leak-body';
        body.appendChild(childFragment);
        root.appendChild(body);
        return { el: root, destroy };
      };
      registerComponent({
        id: 'ui.leak-card',
        name: 'LeakCard',
        level: 'organism',
        domain: 'content',
        pidl: makePidl({ id: 'ui.leak-card', name: 'LeakCard' }),
        load: () => Promise.resolve({ LeakCard: factory }),
      });
      registerFake('ui.body-child', 'BodyChild');
      registerFake('ui.media-child', 'MediaChild');
      const pageDef = minimalPageDef(
        {
          c: {
            type: 'ui.leak-card',
            props: {},
            slots: { default: ['b'], media: ['m'] },
          },
          b: { type: 'ui.body-child', props: {} },
          m: { type: 'ui.media-child', props: {} },
        },
        ['c']
      );
      const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
      expect(
        el.querySelector(".leak-body [data-component='BodyChild']")
      ).not.toBeNull();
      expect(el.querySelector("[data-component='MediaChild']")).toBeNull();
    });

    it('projects a fragment-root child through the fallback path', async () => {
      registerFake('ui.anchor', 'Anchor', '<div data-slot></div>');
      const fragChild = () => {
        const frag = document.createDocumentFragment();
        const span = document.createElement('span');
        span.setAttribute('data-component', 'FragChild');
        frag.appendChild(span);
        return { el: frag, destroy: vi.fn() };
      };
      registerComponent({
        id: 'ui.frag-child',
        name: 'FragChild',
        level: 'atom',
        domain: 'content',
        pidl: makePidl({ id: 'ui.frag-child', name: 'FragChild' }),
        load: () => Promise.resolve({ FragChild: fragChild }),
      });
      const pageDef = minimalPageDef(
        {
          c: { type: 'ui.anchor', props: {}, slots: { default: ['f'] } },
          f: { type: 'ui.frag-child', props: {} },
        },
        ['c']
      );
      const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
      expect(
        el.querySelector("[data-slot] [data-component='FragChild']")
      ).not.toBeNull();
    });

    it('disposes already-rendered child destroyers when the factory throws', async () => {
      const childDestroy = vi.fn();
      registerComponent({
        id: 'ui.spy-child',
        name: 'SpyChild',
        level: 'atom',
        domain: 'content',
        pidl: makePidl({ id: 'ui.spy-child', name: 'SpyChild' }),
        load: () =>
          Promise.resolve({
            SpyChild: () => {
              const el = document.createElement('div');
              el.setAttribute('data-component', 'SpyChild');
              return { el, destroy: childDestroy };
            },
          }),
      });
      registerComponent({
        id: 'ui.throwing',
        name: 'Throwing',
        level: 'organism',
        domain: 'content',
        pidl: makePidl({ id: 'ui.throwing', name: 'Throwing' }),
        load: () =>
          Promise.resolve({
            Throwing: () => {
              throw new Error('boom');
            },
          }),
      });
      const pageDef = minimalPageDef(
        {
          c: { type: 'ui.throwing', props: {}, slots: { default: ['s'] } },
          s: { type: 'ui.spy-child', props: {} },
        },
        ['c']
      );
      const result = await renderBlock('c', pageDef, []);
      expect(result).toBeNull();
      expect(childDestroy).toHaveBeenCalledTimes(1);
    });

    it('disposes slot children a fragment-root host cannot mount', async () => {
      const childDestroy = vi.fn();
      registerComponent({
        id: 'ui.spy-child',
        name: 'SpyChild',
        level: 'atom',
        domain: 'content',
        pidl: makePidl({ id: 'ui.spy-child', name: 'SpyChild' }),
        load: () =>
          Promise.resolve({
            SpyChild: () => {
              const el = document.createElement('div');
              el.setAttribute('data-component', 'SpyChild');
              return { el, destroy: childDestroy };
            },
          }),
      });
      registerComponent({
        id: 'ui.frag-host',
        name: 'FragHost',
        level: 'organism',
        domain: 'content',
        pidl: makePidl({ id: 'ui.frag-host', name: 'FragHost' }),
        load: () =>
          Promise.resolve({
            FragHost: () => ({
              el: document.createDocumentFragment(),
              destroy: vi.fn(),
            }),
          }),
      });
      const pageDef = minimalPageDef(
        {
          c: { type: 'ui.frag-host', props: {}, slots: { default: ['s'] } },
          s: { type: 'ui.spy-child', props: {} },
        },
        ['c']
      );
      const destroyers: Array<() => void> = [];
      await renderBlock('c', pageDef, destroyers);
      expect(childDestroy).toHaveBeenCalledTimes(1);
      expect(destroyers).not.toContain(childDestroy);
    });

    it('omits the conditional wrapper when its slot is empty', async () => {
      registerConditionalCard();
      registerFake('ui.child', 'Child');
      const pageDef = minimalPageDef(
        {
          c: { type: 'ui.cond-card', props: {}, slots: { default: ['b'] } },
          b: { type: 'ui.child', props: {} },
        },
        ['c']
      );
      const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
      expect(el.querySelector('.cond-media')).toBeNull();
      expect(
        el.querySelector(".cond-body [data-component='Child']")
      ).not.toBeNull();
    });
  });

  it('falls back to component root when [data-slot] is absent', async () => {
    // No data-slot — children should project into the root element itself
    // (not an arbitrary inner container that could be a <style> or wrong element).
    registerFake(
      'ui.wrap',
      'Wrap',
      '<div class="container"><div class="text"></div><div class="actions"></div></div>'
    );
    registerFake('ui.item', 'Item');
    const pageDef = minimalPageDef(
      {
        w: { type: 'ui.wrap', props: {}, slots: { default: ['i1'] } },
        i1: { type: 'ui.item', props: {} },
      },
      ['w']
    );
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = (await renderBlock('w', pageDef, [])) as HTMLElement;
    // Fallback projects into root, so child is a direct child of root
    expect(el.lastElementChild!.getAttribute('data-component')).toBe('Item');
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('projecting into component root')
    );
    spy.mockRestore();
  });

  it('projects children into root-level [data-slot] (Stack/PageSection pattern)', async () => {
    // Stack and PageSection set data-slot on the root wrapper element itself.
    // The renderer must check root.matches("[data-slot]") before querySelector.
    registerComponent({
      id: 'ui.root-slot',
      name: 'RootSlot',
      level: 'atom',
      domain: 'layout',
      pidl: makePidl({ id: 'ui.root-slot', name: 'RootSlot' }),
      load: () => {
        const factory = () => {
          const el = document.createElement('div');
          el.setAttribute('data-component', 'RootSlot');
          el.setAttribute('data-slot', 'default');
          // Simulate Stack with minChildWidth: <style> is first child
          const style = document.createElement('style');
          style.textContent = '[data-stack] > :not(style) { flex: 1 0 200px; }';
          el.appendChild(style);
          return { el, destroy: vi.fn() };
        };
        return Promise.resolve({ RootSlot: factory });
      },
    });
    registerFake('ui.child', 'Child');
    const pageDef = minimalPageDef(
      {
        s: { type: 'ui.root-slot', props: {}, slots: { default: ['c1'] } },
        c1: { type: 'ui.child', props: {} },
      },
      ['s']
    );
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = (await renderBlock('s', pageDef, [])) as HTMLElement;
    // Should project into root (the slot), NOT into the <style> element
    expect(el.getAttribute('data-slot')).toBe('default');
    expect(el.lastElementChild!.getAttribute('data-component')).toBe('Child');
    // No fallback warning — slot was found on root
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('projects children into [data-slot] in hero-centered layout', async () => {
    // Hero centered: section > .ui-hero-content > [.ui-hero-text-block, .ui-hero-actions[data-slot]]
    registerFake(
      'ui.hero-centered',
      'HeroCentered',
      '<div class="ui-hero-content"><div class="ui-hero-text-block"></div><div class="ui-hero-actions" data-slot="actions"></div></div>'
    );
    registerFake('ui.cta', 'Cta');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.hero-centered', props: {}, slots: { actions: ['c1'] } },
        c1: { type: 'ui.cta', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const actions = el.querySelector("[data-slot='actions']")!;
    expect(actions.lastElementChild!.getAttribute('data-component')).toBe(
      'Cta'
    );
  });

  it('projects children into [data-slot] in hero-split layout', async () => {
    // Hero split: section > .ui-hero-content > [.ui-hero-text-side > [text-block, actions[data-slot]], .ui-hero-image-side]
    // With data-slot on .ui-hero-actions, children land in the correct actions area
    // even with the split layout.
    registerFake(
      'ui.hero-split',
      'HeroSplit',
      '<div class="ui-hero-content" data-variant="split"><div class="ui-hero-text-side"><div class="ui-hero-text-block"></div><div class="ui-hero-actions" data-slot="actions"></div></div><div class="ui-hero-image-side"></div></div>'
    );
    registerFake('ui.cta', 'Cta');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.hero-split', props: {}, slots: { actions: ['c1'] } },
        c1: { type: 'ui.cta', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const actions = el.querySelector("[data-slot='actions']")!;
    expect(actions.lastElementChild!.getAttribute('data-component')).toBe(
      'Cta'
    );
  });

  it('projects children into [data-slot] in footer layout', async () => {
    // Footer: footer > .ui-footer-layout > [nav, slot[data-slot], hr, p.copyright]
    // With data-slot on the extras area, children land between nav and divider.
    registerFake(
      'ui.footer',
      'Footer',
      '<div class="ui-footer-layout"><nav aria-label="Footer"><div class="ui-footer-nav-grid"></div></nav><div data-slot="extras"></div><hr class="ui-footer-divider"><p class="ui-footer-copyright"><small>© 2026</small></p></div>'
    );
    registerFake('ui.social', 'Social');
    const pageDef = minimalPageDef(
      {
        f: { type: 'ui.footer', props: {}, slots: { extras: ['s1'] } },
        s1: { type: 'ui.social', props: {} },
      },
      ['f']
    );
    const el = (await renderBlock('f', pageDef, [])) as HTMLElement;
    const slot = el.querySelector("[data-slot='extras']")!;
    expect(slot.lastElementChild!.getAttribute('data-component')).toBe(
      'Social'
    );
  });

  it('returns null and reports status when load() throws', async () => {
    registerComponent({
      id: 'ui.broken-load',
      name: 'BrokenLoad',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.broken-load', name: 'BrokenLoad' }),
      load: () => Promise.reject(new Error('chunk failed')),
    });
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.broken-load', props: {} } },
      ['b1']
    );
    const status = vi.fn();
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await renderBlock('b1', pageDef, [], status);
    expect(result).toBeNull();
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('failed to load')
    );
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('chunk failed')
    );
    spy.mockRestore();
  });

  it('returns null and reports status when factory throws', async () => {
    registerComponent({
      id: 'ui.broken-factory',
      name: 'BrokenFactory',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.broken-factory', name: 'BrokenFactory' }),
      load: () =>
        Promise.resolve({
          BrokenFactory: () => {
            throw new Error('render exploded');
          },
        }),
    });
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.broken-factory', props: {} } },
      ['b1']
    );
    const status = vi.fn();
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await renderBlock('b1', pageDef, [], status);
    expect(result).toBeNull();
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('threw during render')
    );
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('render exploded')
    );
    spy.mockRestore();
  });

  it('a broken sibling does not crash the whole page render', async () => {
    registerComponent({
      id: 'ui.boom',
      name: 'Boom',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.boom', name: 'Boom' }),
      load: () => Promise.reject(new Error('network error')),
    });
    registerFake('ui.ok', 'Ok');
    const pageDef = minimalPageDef(
      {
        bad: { type: 'ui.boom', props: {} },
        good: { type: 'ui.ok', props: {} },
      },
      ['bad', 'good']
    );
    const container = document.createElement('div');
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const destroyers = await renderPage(pageDef, 'main', container);
    // The good block still renders despite the bad one failing
    expect(container.children).toHaveLength(1);
    expect(container.children[0].getAttribute('data-component')).toBe('Ok');
    expect(destroyers).toHaveLength(1);
    spy.mockRestore();
  });

  it('collects destroyers from parent and children', async () => {
    registerFake('ui.a', 'A', '<div data-slot></div>');
    registerFake('ui.b', 'B');
    registerFake('ui.c', 'C');
    const pageDef = minimalPageDef(
      {
        a: { type: 'ui.a', props: {}, slots: { default: ['b', 'c'] } },
        b: { type: 'ui.b', props: {} },
        c: { type: 'ui.c', props: {} },
      },
      ['a']
    );
    const destroyers: Array<() => void> = [];
    await renderBlock('a', pageDef, destroyers);
    expect(destroyers).toHaveLength(3);
  });

  it('returns null for circular block references instead of infinite-looping', async () => {
    registerFake('ui.a', 'A', '<div data-slot></div>');
    registerFake('ui.b', 'B', '<div data-slot></div>');
    const pageDef = minimalPageDef(
      {
        a: { type: 'ui.a', props: {}, slots: { default: ['b'] } },
        b: { type: 'ui.b', props: {}, slots: { default: ['a'] } },
      },
      ['a']
    );
    const status = vi.fn();
    const destroyers: Array<() => void> = [];
    const el = await renderBlock('a', pageDef, destroyers, status);
    // Parent "a" renders, child "b" renders, but "a" again is a cycle → null
    expect(el).toBeInstanceOf(HTMLElement);
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('Circular reference')
    );
  });

  it('allows the same block ID in sibling subtrees (not a cycle)', async () => {
    registerFake('ui.root', 'Root', '<div data-slot></div>');
    registerFake('ui.branch', 'Branch', '<div data-slot></div>');
    registerFake('ui.shared', 'Shared');
    const pageDef = minimalPageDef(
      {
        root: { type: 'ui.root', props: {}, slots: { default: ['b1', 'b2'] } },
        b1: { type: 'ui.branch', props: {}, slots: { default: ['leaf'] } },
        b2: { type: 'ui.branch', props: {}, slots: { default: ['leaf'] } },
        leaf: { type: 'ui.shared', props: {} },
      },
      ['root']
    );
    const destroyers: Array<() => void> = [];
    const status = vi.fn();
    const el = await renderBlock('root', pageDef, destroyers, status);
    expect(el).toBeInstanceOf(HTMLElement);
    // "leaf" appears in both branches — should NOT trigger circular reference
    expect(status).not.toHaveBeenCalledWith(
      expect.stringContaining('Circular reference')
    );
    // root + b1 + b2 + 2× leaf = 5 destroyers
    expect(destroyers).toHaveLength(5);
  });

  it('skips unresolvable children without crashing', async () => {
    registerFake('ui.p', 'P', '<div data-slot></div>');
    const pageDef = minimalPageDef(
      {
        p: { type: 'ui.p', props: {}, slots: { default: ['missing'] } },
      },
      ['p']
    );
    const destroyers: Array<() => void> = [];
    const el = await renderBlock('p', pageDef, destroyers);
    expect(el).toBeInstanceOf(HTMLElement);
    expect(destroyers).toHaveLength(1); // parent only
  });

  it('passes component props (minus class) to the factory function', async () => {
    const receivedProps = vi.fn();
    registerComponent({
      id: 'ui.spy',
      name: 'Spy',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({
        id: 'ui.spy',
        name: 'Spy',
        props: [
          { name: 'variant', tab: 'content' },
          { name: 'size', tab: 'content' },
        ],
      }),
      load: () =>
        Promise.resolve({
          Spy: (props?: Record<string, unknown>) => {
            receivedProps(props);
            return { el: document.createElement('div'), destroy: () => {} };
          },
        }),
    });
    const pageDef = minimalPageDef(
      {
        b1: {
          type: 'ui.spy',
          props: { variant: 'solid', size: 'lg', class: 'u-mt-md' },
        },
      },
      ['b1']
    );
    await renderBlock('b1', pageDef, []);
    expect(receivedProps).toHaveBeenCalledWith({
      variant: 'solid',
      size: 'lg',
    });
    // class should NOT be in the props passed to the factory
    expect(receivedProps).not.toHaveBeenCalledWith(
      expect.objectContaining({ class: 'u-mt-md' })
    );
  });

  // ----- Named slots (Phase 2.7.2) -----------------------------------

  it("projects slots.default array into [data-slot='default']", async () => {
    registerFake('ui.host', 'Host', '<div data-slot="default"></div>');
    registerFake('ui.a', 'A');
    registerFake('ui.b', 'B');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.host', props: {}, slots: { default: ['a', 'b'] } },
        a: { type: 'ui.a', props: {} },
        b: { type: 'ui.b', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot="default"]')!;
    expect(slot.children).toHaveLength(2);
    expect(slot.children[0].getAttribute('data-component')).toBe('A');
    expect(slot.children[1].getAttribute('data-component')).toBe('B');
  });

  it("projects slots.default into bare [data-slot] when no [data-slot='default'] exists", async () => {
    registerFake('ui.host', 'Host', '<div data-slot></div>');
    registerFake('ui.a', 'A');
    registerFake('ui.b', 'B');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.host', props: {}, slots: { default: ['a', 'b'] } },
        a: { type: 'ui.a', props: {} },
        b: { type: 'ui.b', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot]')!;
    expect(slot.children).toHaveLength(2);
    expect(slot.children[0].getAttribute('data-component')).toBe('A');
    expect(slot.children[1].getAttribute('data-component')).toBe('B');
  });

  it('projects slots.default into bare-attribute [data-slot] with empty-string value', async () => {
    // <div data-slot=""> behaves identically to <div data-slot> per HTML spec.
    registerFake('ui.host', 'Host', '<div data-slot=""></div>');
    registerFake('ui.a', 'A');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.host', props: {}, slots: { default: ['a'] } },
        a: { type: 'ui.a', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot]')!;
    expect(slot.lastElementChild!.getAttribute('data-component')).toBe('A');
  });

  it("projects a named slot 'form' into [data-slot='form']", async () => {
    // ContactSection-shaped fixture: section > [text-side, form-side[data-slot='form']]
    registerFake(
      'ui.contact',
      'Contact',
      '<div class="ui-contact-layout"><div class="text-side"></div><div data-slot="form"></div></div>'
    );
    registerFake('ui.form', 'Form');
    const pageDef = minimalPageDef(
      {
        c: { type: 'ui.contact', props: {}, slots: { form: ['f'] } },
        f: { type: 'ui.form', props: {} },
      },
      ['c']
    );
    const el = (await renderBlock('c', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot="form"]')!;
    expect(slot.children).toHaveLength(1);
    expect(slot.children[0].getAttribute('data-component')).toBe('Form');
  });

  it('projects multi-slot blocks into their respective slots', async () => {
    registerFake(
      'ui.host',
      'Host',
      '<div data-slot="default"></div><div data-slot="form"></div>'
    );
    registerFake('ui.a', 'A');
    registerFake('ui.b', 'B');
    const pageDef = minimalPageDef(
      {
        h: {
          type: 'ui.host',
          props: {},
          slots: { default: ['a'], form: ['b'] },
        },
        a: { type: 'ui.a', props: {} },
        b: { type: 'ui.b', props: {} },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const defaultSlot = el.querySelector('[data-slot="default"]')!;
    const formSlot = el.querySelector('[data-slot="form"]')!;
    expect(defaultSlot.children).toHaveLength(1);
    expect(defaultSlot.children[0].getAttribute('data-component')).toBe('A');
    expect(formSlot.children).toHaveLength(1);
    expect(formSlot.children[0].getAttribute('data-component')).toBe('B');
  });

  it("warns in DEV and skips projection when a named slot's target element is missing", async () => {
    // Block declares slots.foo but the component has no [data-slot="foo"].
    // Content must vanish loudly (DEV warning, no fallback to default or root).
    registerFake('ui.host', 'Host', '<div data-slot="default"></div>');
    registerFake('ui.a', 'A');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.host', props: {}, slots: { foo: ['a'] } },
        a: { type: 'ui.a', props: {} },
      },
      ['h']
    );
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    // Nothing projected anywhere
    expect(el.querySelectorAll('[data-component="A"]')).toHaveLength(0);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('[data-slot="foo"]')
    );
    spy.mockRestore();
  });

  it('warns in DEV and falls back to root when slots.default has no [data-slot] target', async () => {
    // Block declares slots.default but the component has no [data-slot] anywhere.
    // Existing fallback behavior: project into root with DEV warning.
    registerFake('ui.host', 'Host', '<div class="inner"></div>');
    registerFake('ui.a', 'A');
    const pageDef = minimalPageDef(
      {
        h: { type: 'ui.host', props: {}, slots: { default: ['a'] } },
        a: { type: 'ui.a', props: {} },
      },
      ['h']
    );
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    expect(el.lastElementChild!.getAttribute('data-component')).toBe('A');
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('projecting into component root')
    );
    spy.mockRestore();
  });

  it('renders children in declared array order within each slot', async () => {
    registerFake('ui.host', 'Host', '<div data-slot="default"></div>');
    registerFake('ui.x', 'X');
    const pageDef = minimalPageDef(
      {
        h: {
          type: 'ui.host',
          props: {},
          slots: { default: ['c1', 'c2', 'c3'] },
        },
        c1: { type: 'ui.x', props: { class: 'first' } },
        c2: { type: 'ui.x', props: { class: 'second' } },
        c3: { type: 'ui.x', props: { class: 'third' } },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    const slot = el.querySelector('[data-slot="default"]')!;
    expect(slot.children[0].classList.contains('first')).toBe(true);
    expect(slot.children[1].classList.contains('second')).toBe(true);
    expect(slot.children[2].classList.contains('third')).toBe(true);
  });

  it('detects cycles in slots-shaped blocks (a → b → a)', async () => {
    registerFake('ui.a', 'A', '<div data-slot="default"></div>');
    registerFake('ui.b', 'B', '<div data-slot="default"></div>');
    const pageDef = minimalPageDef(
      {
        a: { type: 'ui.a', props: {}, slots: { default: ['b'] } },
        b: { type: 'ui.b', props: {}, slots: { default: ['a'] } },
      },
      ['a']
    );
    const status = vi.fn();
    const el = await renderBlock('a', pageDef, [], status);
    expect(el).toBeInstanceOf(HTMLElement);
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('Circular reference')
    );
  });

  it("iterates slot keys deterministically: 'default' first, then alphabetical", async () => {
    // All slots have distinct targets so we can inspect which child landed where.
    registerFake(
      'ui.host',
      'Host',
      '<div data-slot="default"></div><div data-slot="zeta"></div><div data-slot="alpha"></div>'
    );
    registerFake('ui.tag', 'Tag');
    const pageDef = minimalPageDef(
      {
        h: {
          type: 'ui.host',
          props: {},
          slots: { zeta: ['z'], default: ['d'], alpha: ['a'] },
        },
        d: { type: 'ui.tag', props: { class: 'in-default' } },
        z: { type: 'ui.tag', props: { class: 'in-zeta' } },
        a: { type: 'ui.tag', props: { class: 'in-alpha' } },
      },
      ['h']
    );
    const el = (await renderBlock('h', pageDef, [])) as HTMLElement;
    expect(
      el
        .querySelector('[data-slot="default"]')!
        .firstElementChild!.classList.contains('in-default')
    ).toBe(true);
    expect(
      el
        .querySelector('[data-slot="alpha"]')!
        .firstElementChild!.classList.contains('in-alpha')
    ).toBe(true);
    expect(
      el
        .querySelector('[data-slot="zeta"]')!
        .firstElementChild!.classList.contains('in-zeta')
    ).toBe(true);
  });

  it('returns DocumentFragment without children when component root is a fragment', async () => {
    registerComponent({
      id: 'ui.frag',
      name: 'Frag',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.frag', name: 'Frag' }),
      load: () =>
        Promise.resolve({
          Frag: () => {
            const frag = document.createDocumentFragment();
            frag.appendChild(document.createTextNode('fragment'));
            return { el: frag, destroy: () => {} };
          },
        }),
    });
    registerFake('ui.child', 'Child');
    const pageDef = minimalPageDef(
      {
        f: { type: 'ui.frag', props: {}, slots: { default: ['c'] } },
        c: { type: 'ui.child', props: {} },
      },
      ['f']
    );
    const status = vi.fn();
    const el = await renderBlock('f', pageDef, [], status);
    expect(el).toBeInstanceOf(DocumentFragment);
    // Children should not be rendered — fragment can't host them
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('DocumentFragment')
    );
  });

  it('passes props through resolveProps before calling the factory', async () => {
    const received: Record<string, unknown>[] = [];
    registerComponent({
      id: 'ui.captures',
      name: 'Captures',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({
        id: 'ui.captures',
        name: 'Captures',
        props: [{ name: 'text', tab: 'content', type: 'string' }],
      }),
      load: () =>
        Promise.resolve({
          Captures: (props: Record<string, unknown>) => {
            received.push(props);
            return { el: document.createElement('div'), destroy: () => {} };
          },
        }),
    });
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.captures', props: { text: 'static' } } },
      ['b1']
    );

    const resolveProps = vi.fn(
      (_id: string, props: Record<string, unknown>) => ({
        ...props,
        text: () => 'live',
      })
    );
    await renderBlock('b1', pageDef, [], undefined, resolveProps);

    expect(resolveProps).toHaveBeenCalledWith(
      'b1',
      { text: 'static' },
      expect.objectContaining({ id: 'ui.captures' })
    );
    // Factory must receive the transformed props, not the originals.
    expect(typeof received[0].text).toBe('function');
    expect((received[0].text as () => string)()).toBe('live');
  });

  it('calls the factory with original props when no resolveProps is given', async () => {
    const received: Record<string, unknown>[] = [];
    registerComponent({
      id: 'ui.captures2',
      name: 'Captures2',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({
        id: 'ui.captures2',
        name: 'Captures2',
        props: [{ name: 'text', tab: 'content', type: 'string' }],
      }),
      load: () =>
        Promise.resolve({
          Captures2: (props: Record<string, unknown>) => {
            received.push(props);
            return { el: document.createElement('div'), destroy: () => {} };
          },
        }),
    });
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.captures2', props: { text: 'static' } } },
      ['b1']
    );
    await renderBlock('b1', pageDef, []);
    expect(received[0]).toMatchObject({ text: 'static' });
  });

  it('returns null and reports status when resolveProps throws', async () => {
    registerFake('ui.captures3', 'Captures3');
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.captures3', props: {} } },
      ['b1']
    );
    const status = vi.fn();
    const resolveProps = () => {
      throw new Error('boom');
    };
    const result = await renderBlock('b1', pageDef, [], status, resolveProps);
    expect(result).toBeNull();
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('resolveProps')
    );
  });
});

/* ------------------------------------------------------------------ */
/*  Renderer — __pithyRenderingComponent flag                          */
/* ------------------------------------------------------------------ */

describe('renderBlock rendering flag', () => {
  const g = globalThis as { __pithyRenderingComponent?: boolean };

  beforeEach(() => clearRegistry());
  afterEach(() => {
    delete g.__pithyRenderingComponent;
    vi.restoreAllMocks();
  });

  it('sets __pithyRenderingComponent while the factory runs and restores it after', async () => {
    let flagDuringFactory: boolean | undefined;
    registerComponent({
      id: 'ui.flag',
      name: 'Flag',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.flag', name: 'Flag' }),
      load: () =>
        Promise.resolve({
          Flag: () => {
            flagDuringFactory = g.__pithyRenderingComponent;
            return { el: document.createElement('div'), destroy: () => {} };
          },
        }),
    });
    const pageDef = minimalPageDef({ b1: { type: 'ui.flag', props: {} } }, [
      'b1',
    ]);
    await renderBlock('b1', pageDef, []);

    expect(flagDuringFactory).toBe(true);
    expect(g.__pithyRenderingComponent).toBeUndefined();
  });

  it('restores the flag even when the factory throws', async () => {
    registerComponent({
      id: 'ui.flag-throw',
      name: 'FlagThrow',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.flag-throw', name: 'FlagThrow' }),
      load: () =>
        Promise.resolve({
          FlagThrow: () => {
            throw new Error('boom');
          },
        }),
    });
    const pageDef = minimalPageDef(
      { b1: { type: 'ui.flag-throw', props: {} } },
      ['b1']
    );
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await renderBlock('b1', pageDef, []);

    expect(result).toBeNull();
    expect(g.__pithyRenderingComponent).toBeUndefined();
    spy.mockRestore();
  });

  it('a factory composing atoms via renderChildren does not emit the outside-context warning', async () => {
    registerComponent({
      id: 'ui.composer',
      name: 'Composer',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.composer', name: 'Composer' }),
      load: () =>
        Promise.resolve({
          Composer: () => {
            const { el, destroy } = renderChildren();
            const host = document.createElement('div');
            host.appendChild(el);
            return { el: host, destroy };
          },
        }),
    });
    const pageDef = minimalPageDef({ b1: { type: 'ui.composer', props: {} } }, [
      'b1',
    ]);
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderBlock('b1', pageDef, []);

    expect(spy).not.toHaveBeenCalledWith(
      '[renderChildren] Called outside component render context'
    );
    spy.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  Renderer — renderPage                                              */
/* ------------------------------------------------------------------ */

describe('renderPage', () => {
  beforeEach(() => clearRegistry());

  it('returns empty destroyers for missing page ID', async () => {
    const pageDef = minimalPageDef({}, []);
    const container = document.createElement('div');
    const status = vi.fn();
    const destroyers = await renderPage(
      pageDef,
      'nonexistent',
      container,
      status
    );
    expect(destroyers).toHaveLength(0);
    expect(status).toHaveBeenCalledWith(expect.stringContaining('not found'));
  });

  // @codex:example pithy.ui-kit.registry-renderer
  it('renders all root blocks into the container', async () => {
    registerFake('ui.a', 'A');
    registerFake('ui.b', 'B');
    const pageDef = minimalPageDef(
      {
        a: { type: 'ui.a', props: {} },
        b: { type: 'ui.b', props: {} },
      },
      ['a', 'b']
    );
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'main', container);
    expect(container.children).toHaveLength(2);
    expect(destroyers).toHaveLength(2);
  });

  it('calls onStatus for each mounted block', async () => {
    registerFake('ui.x', 'X');
    const pageDef = minimalPageDef({ x: { type: 'ui.x', props: {} } }, ['x']);
    const container = document.createElement('div');
    const status = vi.fn();
    await renderPage(pageDef, 'main', container, status);
    expect(status).toHaveBeenCalledWith(expect.stringContaining('Loading'));
    expect(status).toHaveBeenCalledWith(expect.stringContaining('mounted'));
  });

  it('renders nested block trees end-to-end', async () => {
    registerFake('ui.section', 'Section', '<div data-slot></div>');
    registerFake('ui.card', 'Card');
    const pageDef: PageDef = {
      schema: 'test/0.1',
      blocks: {
        s: { type: 'ui.section', props: {}, slots: { default: ['c1', 'c2'] } },
        c1: { type: 'ui.card', props: {} },
        c2: { type: 'ui.card', props: {} },
      },
      pages: [{ id: 'p', title: 'Page', blocks: ['s'] }],
    };
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'p', container);
    // 1 section + 2 cards
    expect(destroyers).toHaveLength(3);
    const slot = container.querySelector('[data-slot]')!;
    expect(slot.children).toHaveLength(2);
  });

  it('passes resolveProps to every block, nested ones included', async () => {
    registerFake('ui.section', 'Section', '<div data-slot></div>');
    registerFake('ui.card', 'Card');
    const pageDef: PageDef = {
      schema: 'test/0.1',
      blocks: {
        s: { type: 'ui.section', props: {}, slots: { default: ['c1'] } },
        c1: { type: 'ui.card', props: { n: 1 } },
        c2: { type: 'ui.card', props: {} },
      },
      pages: [{ id: 'p', title: 'Page', blocks: ['s', 'c2'] }],
    };
    const resolveProps = vi.fn(
      (_id: string, props: Record<string, unknown>) => props
    );
    await renderPage(
      pageDef,
      'p',
      document.createElement('div'),
      undefined,
      resolveProps
    );
    expect(resolveProps.mock.calls.map(c => c[0]).sort()).toEqual([
      'c1',
      'c2',
      's',
    ]);
    expect(resolveProps).toHaveBeenCalledWith(
      'c1',
      { n: 1 },
      expect.objectContaining({ id: 'ui.card' })
    );
  });

  it('preserves parent-before-children destroyer order per block subtree', async () => {
    // Each root block's destroyers should be grouped together (parent then children),
    // not interleaved with another block's destroyers.
    const destroyLog: string[] = [];
    function registerTracked(id: string, name: string, hasSlot: boolean) {
      registerComponent({
        id,
        name,
        level: 'atom',
        domain: 'content',
        pidl: makePidl({ id, name }),
        load: () =>
          Promise.resolve({
            [name]: () => {
              const el = document.createElement('div');
              el.setAttribute('data-component', name);
              if (hasSlot) el.innerHTML = '<div data-slot></div>';
              return {
                el,
                destroy: () => {
                  destroyLog.push(name);
                },
              };
            },
          }),
      });
    }
    registerTracked('ui.sec-a', 'SecA', true);
    registerTracked('ui.child-a', 'ChildA', false);
    registerTracked('ui.sec-b', 'SecB', true);
    registerTracked('ui.child-b', 'ChildB', false);
    const pageDef: PageDef = {
      schema: 'test/0.1',
      blocks: {
        sa: { type: 'ui.sec-a', props: {}, slots: { default: ['ca'] } },
        ca: { type: 'ui.child-a', props: {} },
        sb: { type: 'ui.sec-b', props: {}, slots: { default: ['cb'] } },
        cb: { type: 'ui.child-b', props: {} },
      },
      pages: [{ id: 'p', title: 'Page', blocks: ['sa', 'sb'] }],
    };
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'p', container);
    expect(destroyers).toHaveLength(4);
    // Execute all destroyers to verify grouping
    destroyers.forEach(d => d());
    // SecA and ChildA should be adjacent, SecB and ChildB should be adjacent
    const idxSecA = destroyLog.indexOf('SecA');
    const idxChildA = destroyLog.indexOf('ChildA');
    const idxSecB = destroyLog.indexOf('SecB');
    const idxChildB = destroyLog.indexOf('ChildB');
    expect(idxChildA).toBe(idxSecA + 1);
    expect(idxChildB).toBe(idxSecB + 1);
  });

  it('skips unresolvable root blocks without stopping', async () => {
    registerFake('ui.ok', 'Ok');
    const pageDef = minimalPageDef(
      {
        bad: { type: 'ui.missing', props: {} },
        ok: { type: 'ui.ok', props: {} },
      },
      ['bad', 'ok']
    );
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'main', container);
    // Only "ok" renders
    expect(container.children).toHaveLength(1);
    expect(destroyers).toHaveLength(1);
  });

  it('renders a single root block', async () => {
    registerFake('ui.solo', 'Solo');
    const pageDef = minimalPageDef({ solo: { type: 'ui.solo', props: {} } }, [
      'solo',
    ]);
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'main', container);
    expect(container.children).toHaveLength(1);
    expect(container.children[0].getAttribute('data-component')).toBe('Solo');
    expect(destroyers).toHaveLength(1);
  });

  it('handles page with empty blocks list', async () => {
    const pageDef: PageDef = {
      schema: 'test/0.1',
      blocks: { unused: { type: 'ui.x', props: {} } },
      pages: [{ id: 'empty', title: 'Empty Page', blocks: [] }],
    };
    const container = document.createElement('div');
    const destroyers = await renderPage(pageDef, 'empty', container);
    expect(container.children).toHaveLength(0);
    expect(destroyers).toHaveLength(0);
  });

  it('reports status for each failed root block', async () => {
    registerComponent({
      id: 'ui.fail',
      name: 'Fail',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.fail', name: 'Fail' }),
      load: () => Promise.reject(new Error('network error')),
    });
    const pageDef = minimalPageDef({ f1: { type: 'ui.fail', props: {} } }, [
      'f1',
    ]);
    const container = document.createElement('div');
    const status = vi.fn();
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await renderPage(pageDef, 'main', container, status);
    expect(status).toHaveBeenCalledWith(
      expect.stringContaining('failed to load')
    );
    expect(container.children).toHaveLength(0);
    spy.mockRestore();
  });

  it('does not append null elements to container for failed blocks', async () => {
    // Register one that fails and one that works
    registerComponent({
      id: 'ui.err',
      name: 'Err',
      level: 'atom',
      domain: 'content',
      pidl: makePidl({ id: 'ui.err', name: 'Err' }),
      load: () => Promise.reject(new Error('fail')),
    });
    registerFake('ui.good', 'Good');
    const pageDef = minimalPageDef(
      {
        e: { type: 'ui.err', props: {} },
        g: { type: 'ui.good', props: {} },
      },
      ['e', 'g']
    );
    const container = document.createElement('div');
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const destroyers = await renderPage(pageDef, 'main', container);
    // Only the good block should be appended
    expect(container.children).toHaveLength(1);
    expect(container.children[0].getAttribute('data-component')).toBe('Good');
    // Only the good block's destroyer
    expect(destroyers).toHaveLength(1);
    spy.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/*  ui.prose — spec ↔ renderer contract                                */
/* ------------------------------------------------------------------ */

describe('ui.prose — primary slot must be the default slot', () => {
  beforeEach(() => clearRegistry());

  // REGRESSION: the spec named the slot "children". `renderBlockInternal`
  // inlines a slot's rendered children into the construction-time injection
  // ONLY for the slot named "default"; anything else is wrapped in an inert
  // <template data-slot="…">. <Prose> then consumes the injection via
  // captureChildren(), so `injectionConsumed` is true and the
  // projectRenderedSlots() fallback never runs — a CodeBlock/Callout/Image
  // dropped into a Prose block rendered as NOTHING, silently.
  it('renders a block dropped into the prose slot the spec declares', async () => {
    const proseMeta = REGISTRY_META['ui.prose'];
    registerComponent({
      id: 'ui.prose',
      name: 'Prose',
      level: 'atom',
      domain: 'content',
      pidl: proseMeta,
      load: () => Promise.resolve({ Prose }),
    });
    registerFake('ui.child', 'Child');

    const slotName = proseMeta.slots[0].name;
    const pageDef = minimalPageDef(
      {
        p: { type: 'ui.prose', props: {}, slots: { [slotName]: ['c'] } },
        c: { type: 'ui.child', props: {} },
      },
      ['p']
    );

    const el = (await renderBlock('p', pageDef, [])) as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.querySelector("[data-component='Child']")).not.toBeNull();
    // …and not stranded inside an inert <template data-slot>.
    expect(el.querySelector('template')).toBeNull();
  });

  it('declares the slot as "default"', () => {
    expect(REGISTRY_META['ui.prose'].slots.map(s => s.name)).toEqual([
      'default',
    ]);
  });
});

/* ------------------------------------------------------------------ */
/*  ui.prose — ariaLabel is gated on a nameable `as`                   */
/* ------------------------------------------------------------------ */

describe('ui.prose — ariaLabel editor gate', () => {
  // <Prose> applies aria-label ONLY on article|section|main|aside (a <div> is
  // role=generic, where ARIA-in-HTML prohibits it). Exposed ungated, the editor
  // let a builder user save a label that the published page never carries — the
  // component only DEV-warns, which that user never sees.
  it('hides ariaLabel unless `as` is a nameable element', () => {
    const ariaLabel = REGISTRY_META['ui.prose'].props.find(
      p => p.name === 'ariaLabel'
    );
    expect(ariaLabel).toBeDefined();
    expect(ariaLabel!.visibleWhen).toEqual({
      prop: 'as',
      in: ['article', 'section', 'main', 'aside'],
    });
  });

  it('gates on exactly the elements the component treats as nameable', () => {
    const gate = REGISTRY_META['ui.prose'].props.find(
      p => p.name === 'ariaLabel'
    )!.visibleWhen as { prop: string; in: readonly string[] };
    const asProp = REGISTRY_META['ui.prose'].props.find(p => p.name === 'as')!;
    // Every gated value must be a legal `as`, and `div` must never be one.
    for (const value of gate.in) expect(asProp.enum).toContain(value);
    expect(gate.in).not.toContain('div');
  });
});
