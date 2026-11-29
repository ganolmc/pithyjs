import { describe, it, expect, vi } from 'vitest';
import { html } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { For } from '../src/structural/For';
import { ErrorBoundary } from '../src/structural/ErrorBoundary';
import {
  createParity,
  mount,
  unmount,
  type Rendered,
} from './helpers/aotParity';

const childParity = createParity({});

function AotCard(): Rendered {
  return childParity.renderAot(
    '<article class="aot" [title]="k"><slot></slot></article>',
    {
      k: 'CHILD',
    }
  );
}

const page = createParity({ AotCard });

describe('slot text from a build-compiled page in a build-compiled child', () => {
  it('reads a plain page value', () => {
    const host = mount(
      page.renderAot('<div><AotCard><b>{{ label }}</b></AotCard></div>', {
        label: 'PAGE',
      })
    );

    expect(host.querySelector('.aot b')!.textContent).toBe('PAGE');
  });

  it("reads the page's value for a name the child also defines", () => {
    const host = mount(
      page.renderAot('<div><AotCard><b>{{ k }}</b></AotCard></div>', {
        k: 'PAGE',
      })
    );

    expect(host.querySelector('.aot b')!.textContent).toBe('PAGE');
    expect(host.querySelector('.aot')!.getAttribute('title')).toBe('CHILD');
  });

  it('logs nothing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      mount(
        page.renderAot('<div><AotCard><b>{{ label }}</b></AotCard></div>', {
          label: 'PAGE',
        })
      );
      expect(warn).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
});

// BUG-099: text directly under a build-compiled `<slot>` has no element of its own.
describe('bare slot text in a build-compiled child', () => {
  const fbParity = createParity({});
  const FbCard = (): Rendered =>
    fbParity.renderAot(
      '<article class="aot"><slot>FB {{ k }}</slot></article>',
      {
        k: 'CHILD',
      }
    );
  const BareSlot = (): Rendered => fbParity.renderAot('<slot></slot>', {});
  const pages = createParity({ FbCard, BareSlot });

  it.each(['renderAot', 'renderJit'] as const)(
    "binds fallback text against the child's context (%s page)",
    render => {
      const host = mount(pages[render]('<div><FbCard></FbCard></div>', {}));
      expect(host.querySelector('.aot')!.textContent).toBe('FB CHILD');
    }
  );

  it('binds page text projected into a child with no root element', () => {
    const host = mount(
      pages.renderAot('<div><BareSlot>{{ n() }}</BareSlot></div>', {
        n: () => 'N',
      })
    );
    expect(host.querySelector('div')!.textContent).toBe('N');
  });
});

// BUG-100: a component tag in a runtime-compiled page's slot content renders in a build-compiled child.
describe('a component tag projected by a runtime-compiled page into a build-compiled child', () => {
  const boxParity = createParity({});
  const AotBox = (): Rendered =>
    boxParity.renderAot('<div class="box"><slot></slot></div>', {});
  const destroyed: string[] = [];
  const Imp = (props: { name?: string }): Rendered => {
    const out = html('<i class="imp">{{ name }}</i>', { name: props.name });
    return {
      el: out.el,
      destroy: () => {
        destroyed.push(String(props.name));
        out.destroy();
      },
    };
  };
  const pages = createParity({ AotBox, Imp });

  it('renders the tag with props from the page and destroys it with the page', () => {
    destroyed.length = 0;
    const host = mount(
      pages.renderJit('<div><AotBox><Imp name="who"></Imp></AotBox></div>', {
        who: 'PAGE',
      })
    );
    expect(host.querySelector('.box imp')).toBeNull();
    expect(host.querySelector('.box .imp')!.textContent).toBe('PAGE');
    unmount(host);
    expect(destroyed).toEqual(['PAGE']);
  });
});

// BUG-071: a build-compiled relay passes its `<slot>` on through `<For>`.
describe('a slot passed through <For> in a build-compiled relay', () => {
  const relayParity = createParity({ For });
  const RelayFor = (): Rendered =>
    relayParity.renderAot(
      '<section><For list="one"><slot><b>fb</b></slot></For></section>',
      { one: signal([1]) }
    );
  const pages = createParity({ RelayFor });

  it.each(['renderAot', 'renderJit'] as const)(
    "renders the page's content (%s page)",
    render => {
      const v = signal('P');
      const host = mount(
        pages[render]('<div><RelayFor><i>{{ v() }}</i></RelayFor></div>', {
          v,
        })
      );
      expect(host.querySelector('section b')).toBeNull();
      expect(host.querySelector('section i')!.textContent).toBe('P');
      v.set('Q');
      expect(host.querySelector('section i')!.textContent).toBe('Q');
      unmount(host);
    }
  );
});

// BUG-118: a build-compiled relay passes its `<slot>` on through `<ErrorBoundary>`.
describe('a slot passed through <ErrorBoundary> in a build-compiled relay', () => {
  const relayParity = createParity({ ErrorBoundary });
  const RelayEb = (): Rendered =>
    relayParity.renderAot(
      '<section><ErrorBoundary><slot><b>fb</b></slot><em slot="fallback">eb</em></ErrorBoundary></section>',
      {}
    );
  const Boom = (): Rendered => {
    throw new Error('boom');
  };
  const pages = createParity({ RelayEb, Boom });

  it.each(['renderAot', 'renderJit'] as const)(
    "renders the page's content (%s page)",
    render => {
      const v = signal('P');
      const host = mount(
        pages[render]('<div><RelayEb><i>{{ v() }}</i></RelayEb></div>', { v })
      );
      expect(host.querySelector('section b')).toBeNull();
      expect(host.querySelector('section i')!.textContent).toBe('P');
      v.set('Q');
      expect(host.querySelector('section i')!.textContent).toBe('Q');
      unmount(host);
    }
  );

  it.each(['renderAot', 'renderJit'] as const)(
    'shows its fallback when the content throws (%s page)',
    render => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      try {
        const host = mount(
          pages[render]('<div><RelayEb><Boom></Boom></RelayEb></div>', {})
        );
        const fallback = host.querySelector<HTMLElement>('[data-fallback]')!;
        expect(fallback.textContent).toBe('eb');
        expect(fallback.style.display).toBe('');
        unmount(host);
      } finally {
        error.mockRestore();
      }
    }
  );
});

// BUG-100: forwarded directives on a runtime-projected component, after its slot mounts again.
describe('a runtime-projected component in a conditional build slot, remounted', () => {
  const open = signal(true);
  const showParity = createParity({});
  const AotShow = (): Rendered =>
    showParity.renderAot(
      '<article><section @if="open()"><slot></slot></section></article>',
      { open }
    );
  const Imp = (): Rendered => html('<button class="imp">b</button>', {});
  const pages = createParity({ AotShow, Imp });

  it.each(['renderAot', 'renderJit'] as const)(
    'keeps its event and bound attribute (%s page)',
    render => {
      open.set(true);
      let clicks = 0;
      const title = signal('t1');
      const host = mount(
        pages[render](
          '<div><AotShow><Imp @click="inc" [title]="title()"></Imp></AotShow></div>',
          { inc: () => clicks++, title }
        )
      );
      const button = () => host.querySelector<HTMLButtonElement>('.imp')!;
      button().click();
      expect(clicks).toBe(1);
      expect(button().title).toBe('t1');

      open.set(false);
      open.set(true);
      button().click();
      expect(clicks).toBe(2);
      expect(button().title).toBe('t1');
      title.set('t2');
      expect(button().title).toBe('t2');
      unmount(host);
    }
  );
});
