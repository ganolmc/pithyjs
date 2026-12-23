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

  it('shows the text describeError returns for each kind of failure', async () => {
    const boom = new Error('boom');
    const describeError = vi.fn(
      ({ reason }: { reason: string }) => `custom ${reason}`
    );
    const { container } = render({
      onSelect: () => Promise.reject(boom),
      maxSizeBytes: 20,
      describeError,
    });
    const input = getInput(container);
    const error = () =>
      container.querySelector('.ui-file-picker-error')?.textContent;

    const pdf = new File(['x'], 'doc.pdf', { type: 'application/pdf' });
    selectFile(input, pdf);
    expect(error()).toBe('custom type');
    expect(describeError).toHaveBeenLastCalledWith({
      reason: 'type',
      file: pdf,
    });

    selectFile(input, imageFile(21));
    expect(error()).toBe('custom size');

    const ok = imageFile();
    selectFile(input, ok);
    await Promise.resolve();
    await Promise.resolve();
    expect(error()).toBe('custom upload');
    expect(describeError).toHaveBeenLastCalledWith({
      reason: 'upload',
      file: ok,
      error: boom,
    });
  });

  it.each([undefined, ''])(
    'keeps the default text when describeError returns %j',
    text => {
      const { container } = render({ describeError: () => text });
      selectFile(
        getInput(container),
        new File(['x'], 'doc.pdf', { type: 'application/pdf' })
      );
      expect(
        container.querySelector('.ui-file-picker-error')?.textContent
      ).toMatch(/not accepted/i);
    }
  );

  it('reports a throwing describeError, keeps the default text and resets the input', async () => {
    const boom = new Error('describe threw');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render({
      onSelect: () => Promise.reject(new Error('upload')),
      describeError: () => {
        throw boom;
      },
    });
    const input = getInput(container);
    const reset = vi.fn();
    Object.defineProperty(input, 'value', { set: reset, get: () => '' });
    const error = () =>
      container.querySelector('.ui-file-picker-error')?.textContent;

    selectFile(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(error()).toMatch(/not accepted/i);
    expect(reset).toHaveBeenCalledWith('');

    selectFile(input, imageFile());
    await vi.waitFor(() => expect(error()).toMatch(/upload failed/i));
    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenLastCalledWith(expect.any(String), boom);
    log.mockRestore();
  });

  it('treats an onSelect that throws like one that rejects', async () => {
    const boom = new Error('boom');
    const describeError = vi.fn(() => 'custom');
    const { container } = render({
      onSelect: () => {
        throw boom;
      },
      describeError,
    });
    const input = getInput(container);
    const reset = vi.fn();
    Object.defineProperty(input, 'value', { set: reset, get: () => '' });
    const file = imageFile();
    selectFile(input, file);
    expect(reset).toHaveBeenCalledWith('');
    await vi.waitFor(() =>
      expect(
        container.querySelector('.ui-file-picker-error')?.textContent
      ).toBe('custom')
    );
    expect(describeError).toHaveBeenCalledWith({
      reason: 'upload',
      file,
      error: boom,
    });
    expect(container.querySelector('.ui-file-picker-preview')).toBeNull();
  });

  it('clears the preview when onSelect rejects', async () => {
    let reject: (e: Error) => void = () => {};
    const { container } = render({
      onSelect: () => new Promise<void>((_, rej) => (reject = rej)),
    });
    selectFile(getInput(container), imageFile());
    expect(container.querySelector('.ui-file-picker-preview')).not.toBeNull();
    reject(new Error('boom'));
    await Promise.resolve();
    await Promise.resolve();
    expect(container.querySelector('.ui-file-picker-preview')).toBeNull();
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
