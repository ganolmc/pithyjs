// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { computed, signal } from '@pithyjs/signals';
import { Modal, type ModalProps } from '../src/organisms/feedback/Modal';
import { captureMountFailure } from './mount-failure';

// Mount/unmount is deferred to a microtask (so content reads stay outside the
// open-effect's tracking scope), so tests flush the queue before asserting.
const flush = () => Promise.resolve();

function dialogContent() {
  const el = document.createElement('div');
  const heading = document.createElement('h2');
  heading.id = 'modal-title';
  heading.textContent = 'Publish';
  const btn = document.createElement('button');
  btn.textContent = 'OK';
  el.append(heading, btn);
  return { el, destroy: vi.fn() };
}

const handles: Array<{ destroy: () => void }> = [];

function mount(overrides: Partial<ModalProps> = {}) {
  const open = signal(false);
  const onClose = vi.fn(() => open.set(false));
  const handle = Modal({
    open: () => open(),
    onClose,
    title: 'Publish',
    content: dialogContent,
    ...overrides,
  });
  handles.push(handle);
  return { open, onClose, handle };
}

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

afterEach(() => {
  while (handles.length) handles.pop()!.destroy();
  document.body.innerHTML = '';
});

describe('<Modal> content setup ownership', () => {
  it('disposes what the content factory created outside its own teardown', async () => {
    const source = signal(0);
    let recomputes = 0;

    const { open } = mount({
      content: () => {
        computed(() => {
          recomputes += 1;
          return source();
        }).subscribe(() => {});
        return { el: document.createElement('div'), destroy: vi.fn() };
      },
    });

    open.set(true);
    await flush();

    source.set(1);
    const afterOpen = recomputes;
    expect(afterOpen, 'the computed never recomputed at all').toBeGreaterThan(
      1
    );

    open.set(false);
    await flush();

    source.set(2);
    expect(recomputes, 'the content setup outlived the dialog').toBe(afterOpen);
  });
});

describe('<Modal> Dialog Component', () => {
  it('is not mounted while closed and mounts to <body> when opened', async () => {
    const { open } = mount();
    await flush();
    expect(dialog()).toBeNull();

    open.set(true);
    await flush();
    const d = dialog();
    expect(d).not.toBeNull();
    expect(d!.closest('body')).not.toBeNull();

    open.set(false);
    await flush();
    expect(dialog()).toBeNull();
  });

  it('marks the end placement on the backdrop, and only that one', async () => {
    const drawer = mount({ placement: 'end' });
    const centered = mount();
    drawer.open.set(true);
    centered.open.set(true);
    await flush();
    const backdrops =
      document.querySelectorAll<HTMLElement>('.ui-modal-backdrop');
    expect([...backdrops].map(b => b.dataset.placement)).toEqual([
      'end',
      undefined,
    ]);
  });

  it('sets dialog semantics with aria-label from title', async () => {
    const { open } = mount({ dialogId: 'publish-modal' });
    open.set(true);
    await flush();
    const d = dialog()!;
    expect(d.getAttribute('aria-modal')).toBe('true');
    expect(d.getAttribute('aria-label')).toBe('Publish');
    expect(d.id).toBe('publish-modal');
  });

  it('defaults to role="dialog" and honors role="alertdialog"', async () => {
    const { open } = mount();
    open.set(true);
    await flush();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    open.set(false);
    await flush();

    const { open: openAlert } = mount({ role: 'alertdialog' });
    openAlert.set(true);
    await flush();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('prefers aria-labelledby when titleId is provided', async () => {
    const { open } = mount({ titleId: 'modal-title' });
    open.set(true);
    await flush();
    const d = dialog()!;
    expect(d.getAttribute('aria-labelledby')).toBe('modal-title');
    expect(d.hasAttribute('aria-label')).toBe(false);
  });

  it('re-invokes the content factory on every open (fresh state)', async () => {
    const content = vi.fn(dialogContent);
    const { open } = mount({ content });
    open.set(true);
    await flush();
    open.set(false);
    await flush();
    open.set(true);
    await flush();
    expect(content).toHaveBeenCalledTimes(2);
  });

  it('does not accumulate stale content across reopen cycles', async () => {
    const { open } = mount();
    open.set(true);
    await flush();
    open.set(false);
    await flush();
    open.set(true);
    await flush();
    const d = dialog()!;
    expect(d.querySelectorAll('#modal-title')).toHaveLength(1);
    expect(d.querySelectorAll('button')).toHaveLength(1);
  });

  it('consumes Escape in the capture phase, then closes', async () => {
    const { open, onClose } = mount();
    open.set(true);
    await flush();

    const globalEscape = vi.fn();
    document.addEventListener('keydown', globalEscape);
    dialog()!
      .querySelector('button')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(globalEscape).not.toHaveBeenCalled();
    await flush();
    expect(dialog()).toBeNull();
    document.removeEventListener('keydown', globalEscape);
  });

  it('closes on backdrop pointerdown but not on dialog clicks', async () => {
    const { open, onClose } = mount();
    open.set(true);
    await flush();

    const backdrop = document.querySelector('.ui-modal-backdrop')!;
    dialog()!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();

    backdrop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close on backdrop when closeOnBackdrop is false', async () => {
    const { open, onClose } = mount({ closeOnBackdrop: false });
    open.set(true);
    await flush();
    document
      .querySelector('.ui-modal-backdrop')!
      .dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('traps initial focus inside the dialog and restores it to the trigger on close', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { open } = mount();
    open.set(true);
    await flush();
    expect(document.activeElement?.closest('[role="dialog"]')).not.toBeNull();

    open.set(false);
    await flush();
    expect(document.activeElement).toBe(trigger);
  });

  it('destroy() unmounts and tears down without throwing', async () => {
    const { open, handle } = mount();
    open.set(true);
    await flush();
    expect(dialog()).not.toBeNull();
    expect(() => handle.destroy()).not.toThrow();
    expect(dialog()).toBeNull();
  });

  it('warns when neither title nor titleId provides an accessible name', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const handle = Modal({
      open: false,
      onClose: vi.fn(),
      title: '',
      content: dialogContent,
    });
    handles.push(handle);
    expect(spy).toHaveBeenCalledWith(
      expect.stringContaining('`title` is required')
    );
    spy.mockRestore();
  });

  describe('Accessibility (axe-core)', () => {
    it('open dialog passes axe', async () => {
      const { open } = mount({ titleId: 'modal-title' });
      open.set(true);
      await flush();
      const results = await axe(document.body);
      expect(results.violations).toEqual([]);
    });
  });
});

describe('<Modal> mount is a transaction', () => {
  it('releases content and its setup root when a mount step throws', async () => {
    const source = signal(0);
    let recomputes = 0;
    const destroy = vi.fn();

    const { open, handle } = mount({
      initialFocus: () => {
        throw new Error('focus target blew up');
      },
      content: () => {
        computed(() => {
          recomputes += 1;
          return source();
        }).subscribe(() => {});
        return { el: document.createElement('div'), destroy };
      },
    });

    const escaped = await captureMountFailure(() => open.set(true));
    handles.splice(handles.indexOf(handle), 1);

    expect(escaped).toHaveLength(1);
    expect(
      destroy,
      'content destroy was dropped on the failed mount'
    ).toHaveBeenCalledTimes(1);

    source.set(1);
    const afterFailure = recomputes;
    source.set(2);
    expect(recomputes, 'the content setup root outlived the failed mount').toBe(
      afterFailure
    );
  });
});

describe('<Modal> exit animation', () => {
  // jsdom runs no animations; the test hands the backdrop one that it settles.
  function exiting(target: HTMLElement) {
    let settle!: () => void;
    const finished = new Promise<void>(r => (settle = r));
    target.getAnimations = () => [{ finished } as unknown as Animation];
    return () => {
      settle();
      return flush().then(flush);
    };
  }

  it('stays until the exit ends, closing and inert meanwhile', async () => {
    const content = vi.fn(dialogContent);
    const { open, onClose, handle } = mount({ content });
    open.set(true);
    await flush();
    const end = exiting(handle.el);

    open.set(false);
    await flush();
    expect(handle.el.dataset.state).toBe('closing');
    expect(dialog()).not.toBeNull();
    // Content buttons must not act twice while the dialog leaves.
    expect(handle.el.hasAttribute('inert')).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe('hidden');

    await end();
    expect(dialog()).toBeNull();
    expect(handle.el.dataset.state).toBeUndefined();
    expect(handle.el.hasAttribute('inert')).toBe(false);
    expect(content.mock.results[0].value.destroy).toHaveBeenCalledTimes(1);
    expect(document.body.style.overflow).toBe('');
  });

  it('waits only on its own animations, not on its content', async () => {
    const { open, handle } = mount();
    open.set(true);
    await flush();
    // An endless spinner inside: what a subtree query would wait on.
    const endless = { finished: new Promise(() => {}) } as unknown as Animation;
    handle.el.getAnimations = (opts?: GetAnimationsOptions) =>
      opts?.subtree ? [endless] : [];
    open.set(false);
    await flush();
    expect(handle.el.isConnected).toBe(false);
  });

  it('drops the leaving copy when reopened mid-exit', async () => {
    const { open, handle } = mount();
    open.set(true);
    await flush();
    const end = exiting(handle.el);
    open.set(false);
    await flush();
    open.set(true);
    await flush();
    expect(document.querySelectorAll('.ui-modal-backdrop')).toHaveLength(1);
    expect(handle.el.dataset.state).toBeUndefined();
    expect(handle.el.hasAttribute('inert')).toBe(false);

    // The stale exit settling later must not remove the reopened dialog.
    await end();
    expect(dialog()).not.toBeNull();
  });

  it('keeps the page locked and focus in B through a handoff', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const a = mount();
    const b = mount();
    a.open.set(true);
    await flush();
    const end = exiting(a.handle.el);

    a.open.set(false);
    b.open.set(true);
    await flush();
    expect(b.handle.el.contains(document.activeElement)).toBe(true);
    await end();
    expect(a.handle.el.isConnected).toBe(false);
    expect(document.body.style.overflow).toBe('hidden');
    // A's exit ending must not pull focus back to the trigger.
    expect(b.handle.el.contains(document.activeElement)).toBe(true);

    b.open.set(false);
    await flush();
    expect(b.handle.el.isConnected).toBe(false);
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  it('gives focus back as the exit starts', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.focus();
    const { open, handle } = mount();
    open.set(true);
    await flush();
    exiting(handle.el);
    open.set(false);
    await flush();
    expect(handle.el.dataset.state).toBe('closing');
    expect(document.activeElement).toBe(trigger);
  });

  it('leaves Escape to an open Select inside, then closes on the next', async () => {
    const { Select } = await import('../src/atoms/forms/select/Select');
    for (const searchable of [false, true]) {
      const select = Select({
        label: 'Size',
        searchable,
        options: [
          { value: 's', label: 'Small' },
          { value: 'l', label: 'Large' },
        ],
      });
      const { open, onClose, handle } = mount({
        content: () => select as { el: HTMLElement; destroy: () => void },
      });
      open.set(true);
      await flush();
      const trigger =
        dialog()!.querySelector<HTMLElement>('[role="combobox"]')!;
      trigger.click();
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      const from = searchable
        ? document.querySelector<HTMLElement>('.ui-select-search-input')!
        : trigger;
      from.focus();
      from.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      expect(
        trigger.getAttribute('aria-expanded'),
        `searchable=${searchable}`
      ).toBe('false');
      expect(onClose).not.toHaveBeenCalled();

      trigger.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
      expect(onClose).toHaveBeenCalledTimes(1);
      handle.destroy();
    }
  });

  it('is removed at once by destroy() mid-exit', async () => {
    const { open, handle } = mount();
    open.set(true);
    await flush();
    exiting(handle.el);
    open.set(false);
    await flush();
    handle.destroy();
    expect(handle.el.isConnected).toBe(false);
    expect(document.body.style.overflow).toBe('');
  });
});

describe('<Modal> over another <Modal>', () => {
  const escape = () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );

  it('gives Escape to the top one, and focus back to the one below', async () => {
    const below = mount({ title: 'Below' });
    below.open.set(true);
    await flush();
    const button = document.activeElement;
    const top = mount({ title: 'Top' });
    top.open.set(true);
    await flush();

    escape();
    await flush();
    expect(top.onClose).toHaveBeenCalledTimes(1);
    expect(below.onClose).not.toHaveBeenCalled();
    expect(dialog()?.getAttribute('aria-label')).toBe('Below');
    expect(document.activeElement).toBe(button);

    escape();
    expect(below.onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the one below open when the top one ignores Escape', async () => {
    const below = mount();
    below.open.set(true);
    await flush();
    const top = mount({ closeOnEscape: false });
    top.open.set(true);
    await flush();
    escape();
    expect(top.onClose).not.toHaveBeenCalled();
    expect(below.onClose).not.toHaveBeenCalled();
  });

  it.each(['close', 'destroy'] as const)(
    'leaves focus in the top one on %s of the one below, then returns it to the page',
    async how => {
      const trigger = document.createElement('button');
      document.body.append(trigger);
      trigger.focus();
      const below = mount();
      below.open.set(true);
      await flush();
      const top = mount();
      top.open.set(true);
      await flush();
      const inTop = document.activeElement;
      const left = vi.fn();
      inTop!.addEventListener('blur', left);

      if (how === 'close') below.open.set(false);
      else below.handle.destroy();
      await flush();
      expect(document.activeElement).toBe(inTop);
      expect(left).not.toHaveBeenCalled();
      expect(document.body.style.overflow).toBe('hidden');

      top.open.set(false);
      await flush();
      expect(document.activeElement).toBe(trigger);
      expect(document.body.style.overflow).not.toBe('hidden');
    }
  );

  it('hands Escape down when the top one is destroyed while open', async () => {
    const below = mount();
    below.open.set(true);
    await flush();
    const top = mount();
    top.open.set(true);
    await flush();
    top.handle.destroy();
    escape();
    expect(below.onClose).toHaveBeenCalledTimes(1);
  });
});
