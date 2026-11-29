import { afterEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@pithyjs/signals';
import { createParity, mount } from './helpers/aotParity';

vi.mock(
  '../../core/src/compile/binds/bindTextInterpolations',
  async importOriginal => ({
    ...(await importOriginal<object>()),
    flashUpdate: vi.fn(),
  })
);

const { flashUpdate } = await import(
  '../../core/src/compile/binds/bindTextInterpolations'
);
const flash = vi.mocked(flashUpdate);

const { renderAot, renderDev } = createParity({});

const flushMicrotasks = () => new Promise<void>(r => queueMicrotask(r));

// The DEV update flash must survive B2's flip to AOT in dev.
describe('devHighlightDomUpdates under AOT', () => {
  afterEach(() => flash.mockClear());

  it('flashes a text node when its {{ }} value changes', () => {
    const n = signal(1);
    const host = mount(renderAot('<p>{{ n() }}</p>', { n }));
    flash.mockClear();

    n.set(2);

    expect(flash).toHaveBeenCalledOnce();
    const text = flash.mock.calls[0][0];
    expect(text.nodeType).toBe(Node.TEXT_NODE);
    expect(text.nodeValue).toBe('2');
    expect(host.querySelector('p')!.contains(text)).toBe(true);
  });

  it('does not flash a text node whose value did not change', () => {
    const n = signal(1);
    const even = () => n() % 2;
    mount(renderAot('<p>{{ even() }}</p>', { n, even }));
    flash.mockClear();

    n.set(3);

    expect(flash).not.toHaveBeenCalled();
  });

  describe.each([
    ['build', renderAot],
    ['JIT', renderDev],
  ] as const)('%s', (_, render) => {
    it('flashes the elements an @if branch swap inserts', async () => {
      const on = signal(true);
      const host = mount(
        render('<b @if="on()">yes</b><i @else>no</i>', { on })
      );
      await flushMicrotasks();
      flash.mockClear();

      on.set(false);
      await flushMicrotasks();

      expect(flash).toHaveBeenCalledExactlyOnceWith(host.querySelector('i'));
    });

    it('flashes the elements an @switch case swap inserts', async () => {
      const k = signal('a');
      const host = mount(
        render(
          '<div @switch="k()"><b @case="\'a\'">a</b><i @case="\'b\'">b</i></div>',
          { k }
        )
      );
      await flushMicrotasks();
      flash.mockClear();

      k.set('b');
      await flushMicrotasks();

      expect(flash).toHaveBeenCalledExactlyOnceWith(host.querySelector('i'));
    });
  });
});
