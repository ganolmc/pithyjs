import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html } from '../src/runtime/html';
import { onDestroy } from '../src/runtime/onDestroy';

function Card() {
  return html('<article><slot></slot></article>', {});
}

function Listing(props: Record<string, unknown>) {
  return html(
    '<section><slot><i @for="x of xs()">{{ x() }}</i></slot></section>',
    { xs: props.xs }
  );
}

const mount = (rendered: { el: HTMLElement | DocumentFragment }) => {
  const host = document.createElement('div');
  host.appendChild(rendered.el);
  document.body.appendChild(host);
  return host;
};

describe('structural directives in slot content', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('binds an @if in projected content once', () => {
    const show = signal(true);
    let reads = 0;
    const probe = () => {
      reads++;
      return show();
    };
    const component = html('<div><Card><p @if="probe()">x</p></Card></div>', {
      Card,
      probe,
      __importedIdentifiers: new Set(['Card']),
    });
    const host = mount(component);

    reads = 0;
    show.set(false);
    show.set(true);

    expect(reads).toBe(2);
    expect(host.querySelectorAll('p')).toHaveLength(1);
    component.destroy();
  });

  it('binds a @switch in projected content once', () => {
    const m = signal('a');
    let reads = 0;
    const probe = () => {
      reads++;
      return m();
    };
    const component = html(
      `<div><Card><p @switch="probe()"><i @case="'a'">A</i><i @case="'b'">B</i></p></Card></div>`,
      { Card, probe, __importedIdentifiers: new Set(['Card']) }
    );
    const host = mount(component);

    reads = 0;
    m.set('b');
    m.set('a');

    expect(reads).toBe(2);
    expect(host.querySelector('p')!.textContent).toBe('A');
    component.destroy();
  });

  it('binds an @for in projected content once', () => {
    const xs = signal(['a']);
    let reads = 0;
    const probe = () => {
      reads++;
      return xs();
    };
    const component = html(
      '<div><Card><i @for="x of probe()">{{ x() }}</i></Card></div>',
      { Card, probe, __importedIdentifiers: new Set(['Card']) }
    );
    const host = mount(component);

    reads = 0;
    xs.set(['a', 'b']);

    expect(reads).toBe(1);
    expect(host.querySelector('article')!.textContent).toBe('ab');
    component.destroy();
  });

  it('binds an @for in projected content once at the template root', () => {
    const xs = signal(['a']);
    let reads = 0;
    const probe = () => {
      reads++;
      return xs();
    };
    const component = html(
      '<Card><i @for="x of probe()">{{ x() }}</i></Card>',
      {
        Card,
        probe,
        __importedIdentifiers: new Set(['Card']),
      }
    );
    const host = mount(component);

    reads = 0;
    xs.set(['a', 'b']);

    expect(reads).toBe(1);
    expect(host.querySelector('article')!.textContent).toBe('ab');
    component.destroy();
  });

  it('binds the children of a component that is an @for row once', () => {
    const show = signal(true);
    let reads = 0;
    const probe = () => {
      reads++;
      return show();
    };
    const component = html(
      '<div><Card @for="r of rows()"><p @if="probe()">x</p></Card></div>',
      {
        Card,
        probe,
        rows: signal([1]),
        __importedIdentifiers: new Set(['Card']),
      }
    );
    mount(component);

    reads = 0;
    show.set(false);
    show.set(true);

    expect(reads).toBe(2);
    component.destroy();
  });

  it('builds a component in a projected @if branch once per show', () => {
    const show = signal(true);
    const destroyed: string[] = [];
    function Tracked() {
      onDestroy(() => destroyed.push('tracked'));
      return html('<b>t</b>', {});
    }
    const component = html(
      '<div><Card><p @if="show()"><Tracked></Tracked></p></Card></div>',
      {
        Card,
        Tracked,
        show,
        __importedIdentifiers: new Set(['Card', 'Tracked']),
      }
    );
    mount(component);

    show.set(false);

    expect(destroyed).toEqual(['tracked']);
    component.destroy();
  });

  it('binds an @for in slot fallback content', () => {
    const xs = signal(['a', 'b']);
    const component = html('<div><Listing xs="xs"></Listing></div>', {
      Listing,
      xs,
      __importedIdentifiers: new Set(['Listing']),
    });
    const host = mount(component);

    expect(host.querySelector('section')!.textContent).toBe('ab');
    xs.set(['a', 'b', 'c']);
    expect(host.querySelector('section')!.textContent).toBe('abc');
    component.destroy();
  });

  it('renders slot fallback content when the component is called directly', () => {
    const xs = signal(['a', 'b']);
    const component = Listing({ xs });
    const host = mount(component);

    expect(host.querySelector('section')!.textContent).toBe('ab');
    xs.set(['a', 'b', 'c']);
    expect(host.querySelector('section')!.textContent).toBe('abc');
    component.destroy();
  });

  it('binds an @for in the fallback of a slot inside a loop row', () => {
    const xs = signal(['a', 'b']);
    function Rows() {
      return html(
        '<section><div @for="r of rows()"><slot><i @for="x of xs()">{{ x() }}</i></slot></div></section>',
        { rows: signal([1]), xs }
      );
    }
    const component = html('<div><Rows></Rows></div>', {
      Rows,
      __importedIdentifiers: new Set(['Rows']),
    });
    const host = mount(component);

    expect(host.querySelector('section')!.textContent).toBe('ab');
    xs.set(['a', 'b', 'c']);
    expect(host.querySelector('section')!.textContent).toBe('abc');
    component.destroy();
  });

  it('catches a crash under an error boundary placed in slot content', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      function Boom(): never {
        throw new Error('boom');
      }
      const err = signal<Error | null>(null);
      const component = html(
        '<div><Card><div data-error="err"><Boom></Boom><div @fallback>caught</div></div></Card></div>',
        { Card, Boom, err, __importedIdentifiers: new Set(['Card', 'Boom']) }
      );
      const host = mount(component);

      expect(err()?.message).toBe('boom');
      expect(host.querySelector('boom')).toBeNull();
      expect(host.textContent).toBe('caught');
      component.destroy();
    } finally {
      error.mockRestore();
      warn.mockRestore();
    }
  });

  it('catches a crash under an error boundary placed in slot fallback content', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      function Boom(): never {
        throw new Error('boom');
      }
      const err = signal<Error | null>(null);
      function Guarded() {
        return html(
          '<section><slot><div data-error="err"><Boom></Boom><div @fallback>caught</div></div></slot></section>',
          { err, Boom, __importedIdentifiers: new Set(['Boom']) }
        );
      }
      const component = html('<div><Guarded></Guarded></div>', {
        Guarded,
        __importedIdentifiers: new Set(['Guarded']),
      });
      const host = mount(component);

      expect(err()?.message).toBe('boom');
      expect(host.querySelector('boom')).toBeNull();
      expect(host.textContent).toBe('caught');
      component.destroy();
    } finally {
      error.mockRestore();
      warn.mockRestore();
    }
  });

  it('warns once for a switch whose non-case child repeats in every row', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const component = html(
        `<ul><li @for="r of rows()"><p @switch="r()"><b>junk</b><i @case="'a'">A</i></p></li></ul>`,
        { rows: signal(['a', 'a', 'a']) }
      );
      mount(component);

      const dropped = warn.mock.calls.filter(call =>
        String(call[0]).includes('renders only its @case/@default children')
      );
      expect(dropped).toHaveLength(1);
      component.destroy();
    } finally {
      warn.mockRestore();
    }
  });
});
