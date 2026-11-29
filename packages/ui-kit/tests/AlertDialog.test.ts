// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { axe } from 'vitest-axe';
import { signal } from '@pithyjs/signals';
import {
  AlertDialog,
  type AlertDialogProps,
} from '../src/organisms/feedback/AlertDialog';

const flush = () => Promise.resolve();
const handles: Array<{ el: HTMLElement; destroy: () => void }> = [];

function mount(overrides: Partial<AlertDialogProps> = {}) {
  const open = signal(false);
  const onClose = vi.fn(() => open.set(false));
  const handle = AlertDialog({
    open: () => open(),
    onClose,
    title: 'Clear page',
    message: 'Remove all blocks?',
    ...overrides,
  });
  handles.push(handle);
  return { open, onClose, handle };
}

const dialog = () =>
  document.querySelector<HTMLElement>('[role="alertdialog"]');
const confirmBtn = () =>
  document.querySelector<HTMLButtonElement>('.ui-alert-confirm');
const cancelBtn = () =>
  document.querySelector<HTMLButtonElement>('.ui-alert-cancel');

afterEach(() => {
  while (handles.length) handles.pop()!.destroy();
  document.body.innerHTML = '';
});

describe('<AlertDialog> Confirmation Component', () => {
  it('renders as an alertdialog with the title and message', async () => {
    const { open } = mount({ onConfirm: vi.fn() });
    open.set(true);
    await flush();
    const d = dialog()!;
    expect(d).not.toBeNull();
    expect(d.textContent).toContain('Clear page');
    expect(d.textContent).toContain('Remove all blocks?');
  });

  it('confirm mode shows Cancel + Confirm; confirm runs onConfirm then closes', async () => {
    const onConfirm = vi.fn();
    const { open, onClose } = mount({ onConfirm, confirmLabel: 'Clear page' });
    open.set(true);
    await flush();
    expect(cancelBtn()).not.toBeNull();
    expect(confirmBtn()!.textContent).toContain('Clear page');

    confirmBtn()!.click();
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('maps tone to the confirm button color', async () => {
    const { open } = mount({ onConfirm: vi.fn(), tone: 'danger' });
    open.set(true);
    await flush();
    expect(confirmBtn()!.getAttribute('data-color')).toBe('danger');
  });

  it('maps the default info tone to the info color (not primary)', async () => {
    const { open } = mount({ onConfirm: vi.fn() });
    open.set(true);
    await flush();
    expect(confirmBtn()!.getAttribute('data-color')).toBe('info');
  });

  it('does not dismiss on backdrop click (destructive confirm)', async () => {
    const { open, onClose, handle } = mount({ onConfirm: vi.fn() });
    open.set(true);
    await flush();
    handle.el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog()).not.toBeNull();
  });

  it('acknowledge-only (no onConfirm) shows a single OK button that closes', async () => {
    const { open, onClose } = mount();
    open.set(true);
    await flush();
    expect(cancelBtn()).toBeNull();
    expect(confirmBtn()!.textContent).toContain('OK');

    confirmBtn()!.click();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('has no axe violations', async () => {
    const { open } = mount({
      onConfirm: vi.fn(),
      icon: 'trash',
      tone: 'danger',
    });
    open.set(true);
    await flush();
    expect(await axe(dialog()!)).toHaveNoViolations();
  });
});
