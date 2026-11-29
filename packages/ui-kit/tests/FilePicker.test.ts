import { describe, it, expect, vi, beforeEach } from 'vitest';
import { axe } from 'vitest-axe';
import {
  FilePicker,
  type FilePickerProps,
} from '../src/atoms/forms/file-picker/FilePicker';

function render(props: Partial<FilePickerProps> = {}) {
  const result = FilePicker({
    onSelect: () => {},
    ...props,
  } as FilePickerProps);
  const container = document.createElement('div');
  container.appendChild(result.el);
  document.body.appendChild(container);
  return { ...result, container };
}

function getInput(container: HTMLElement): HTMLInputElement {
  const el = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!el) throw new Error('FilePicker did not render a file input');
  return el;
}

function selectFile(input: HTMLInputElement, file: File) {
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

const imageFile = (size = 10) =>
  new File([new Uint8Array(size)], 'photo.png', { type: 'image/png' });

beforeEach(() => {
  document.body.replaceChildren();
});

describe('FilePicker', () => {
  it('uses a semantic label wrapping the native input as the drop zone', () => {
    const { container } = render();
    const zone = container.querySelector('.ui-file-picker-zone')!;
    expect(zone.tagName).toBe('LABEL');
    expect(zone.hasAttribute('role')).toBe(false);
    expect(zone.contains(getInput(container))).toBe(true);
  });

  it('keeps the input a real focusable control with an accessible name', () => {
    const { container } = render({ ariaLabel: 'Upload image' });
    const input = getInput(container);
    expect(input.getAttribute('aria-label')).toBe('Upload image');
    expect(input.hasAttribute('aria-hidden')).toBe(false);
    expect(input.hasAttribute('inert')).toBe(false);
    expect(input.getAttribute('tabindex')).not.toBe('-1');
  });

  it('passes the accept filter to the input', () => {
    const { container } = render({ accept: 'image/png,.webp' });
    expect(getInput(container).getAttribute('accept')).toBe('image/png,.webp');
  });

  it('calls onSelect with a valid file', () => {
    const onSelect = vi.fn();
    const { container } = render({ onSelect });
    const file = imageFile();
    selectFile(getInput(container), file);
    expect(onSelect).toHaveBeenCalledWith(file);
  });

  it('accepts a file when no onSelect is wired, as a Studio block renders it', () => {
    const { container } = render({ onSelect: undefined });
    expect(() => selectFile(getInput(container), imageFile())).not.toThrow();
    expect(container.querySelector('.ui-file-picker-error')).toBeNull();
  });

  it('rejects a file whose type does not match accept', () => {
    const onSelect = vi.fn();
    const { container } = render({ onSelect, accept: 'image/*' });
    selectFile(
      getInput(container),
      new File(['x'], 'doc.pdf', { type: 'application/pdf' })
    );
    expect(onSelect).not.toHaveBeenCalled();
    expect(
      container.querySelector('.ui-file-picker-error')?.textContent
    ).toMatch(/not accepted/i);
  });

  it('rejects a file over the size limit', () => {
    const onSelect = vi.fn();
    const { container } = render({ onSelect, maxSizeBytes: 4 });
    selectFile(getInput(container), imageFile(8));
    expect(onSelect).not.toHaveBeenCalled();
    expect(
      container.querySelector('.ui-file-picker-error')?.textContent
    ).toMatch(/too large/i);
  });

  it('surfaces an error when an async onSelect rejects', async () => {
    const onSelect = vi.fn().mockRejectedValue(new Error('boom'));
    const { container } = render({ onSelect });
    selectFile(getInput(container), imageFile());
    await Promise.resolve();
    await Promise.resolve();
    expect(
      container.querySelector('.ui-file-picker-error')?.textContent
    ).toMatch(/upload failed/i);
  });

  it('does not surface a stale rejection from a superseded selection', async () => {
    let rejectFirst: (e: Error) => void = () => {};
    const onSelect = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((_, rej) => {
            rejectFirst = rej;
          })
      )
      .mockResolvedValueOnce(undefined);
    const { container } = render({ onSelect });
    const input = getInput(container);
    selectFile(input, imageFile()); // first selection — stays pending
    selectFile(input, imageFile()); // second selection supersedes it
    rejectFirst(new Error('late failure from the first file'));
    await Promise.resolve();
    await Promise.resolve();
    expect(container.querySelector('.ui-file-picker-error')).toBeNull();
  });

  it('an invalid selection supersedes a pending async onSelect, keeping the validation error', async () => {
    let rejectFirst: (e: Error) => void = () => {};
    const onSelect = vi.fn().mockImplementationOnce(
      () =>
        new Promise((_, rej) => {
          rejectFirst = rej;
        })
    );
    const { container } = render({ onSelect, accept: 'image/*' });
    const input = getInput(container);
    selectFile(input, imageFile()); // valid — onSelect stays pending
    selectFile(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' })); // invalid — supersedes
    rejectFirst(new Error('late failure from the valid file'));
    await Promise.resolve();
    await Promise.resolve();
    expect(
      container.querySelector('.ui-file-picker-error')?.textContent
    ).toMatch(/not accepted/i);
  });

  it('has no axe violations', async () => {
    const { container } = render({ ariaLabel: 'Upload image' });
    const results = await axe(container);
    expect(results.violations).toEqual([]);
  });
});
