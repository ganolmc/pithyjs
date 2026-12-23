/** @codex { "id": "pithy.ui-kit.file-picker", "title": "<FilePicker> Form Atom", "category": "feature", "risk": "low" } */

import { html, onDestroy } from '@pithyjs/core';
import { signal } from '@pithyjs/signals';
import { Image } from '../../content/image/Image';

const DEFAULT_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/** @codexApi {"parent":"pithy.ui-kit.file-picker","name":"FilePickerFailure","stability":"experimental","signature":"interface FilePickerFailure { reason: 'type' | 'size' | 'upload'; file: File; error?: unknown }"} */
export interface FilePickerFailure {
  reason: 'type' | 'size' | 'upload';
  file: File;
  error?: unknown;
}

/** @codexApi {"parent":"pithy.ui-kit.file-picker","name":"FilePickerProps","stability":"experimental","signature":"interface FilePickerProps"} */
export interface FilePickerProps {
  /** Called when the user selects a valid file. May be async (e.g. upload). */
  onSelect?: (file: File) => void | Promise<void>;
  /** Accept filter, passed to the input and used for validation (default `"image/*"`). */
  accept?: string;
  /** Maximum file size in bytes (default 5 MB). */
  maxSizeBytes?: number;
  describeError?: (failure: FilePickerFailure) => string | undefined;
  /** Render an image preview of the selected file (default `true`; image files only). */
  showPreview?: boolean;
  /** Drop-zone hint text. */
  hint?: string;
  /** Accessible label for the drop zone. */
  ariaLabel?: string;
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(',')
    .map(t => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return tokens.some(tok => {
    if (tok === '*' || tok === '*/*') return true;
    if (tok.endsWith('/*')) return type.startsWith(tok.slice(0, -1));
    if (tok.startsWith('.')) return name.endsWith(tok);
    return type === tok;
  });
}

/** @codexApi {"parent":"pithy.ui-kit.file-picker","name":"FilePicker","stability":"experimental","signature":"(props: FilePickerProps) => { el: Node; destroy: () => void }"} */
export function FilePicker({
  onSelect,
  accept = 'image/*',
  maxSizeBytes = DEFAULT_MAX_SIZE_BYTES,
  describeError,
  showPreview = true,
  hint = 'Click or drag a file here',
  ariaLabel = 'Upload file — click or drag and drop',
}: FilePickerProps) {
  const previewURL = signal<string | null>(null);
  const errorMsg = signal<string>('');
  const isDragOver = signal(false);
  let selectionToken = 0;

  // Object-URL for the preview is created outside the template's reactive
  // tracking, so it needs explicit revoke on replace + teardown.
  let currentPreviewURL: string | null = null;
  function revokePreview() {
    if (currentPreviewURL) {
      URL.revokeObjectURL(currentPreviewURL);
      currentPreviewURL = null;
    }
  }

  function fail(failure: FilePickerFailure, fallback: string) {
    let text: string | undefined;
    try {
      text = describeError?.(failure);
    } catch (err) {
      console.error('[<FilePicker>] describeError threw', err);
    }
    errorMsg.set(text || fallback);
  }

  function handleFile(file: File) {
    const token = ++selectionToken;
    errorMsg.set('');
    revokePreview();
    previewURL.set(null);
    if (!matchesAccept(file, accept)) {
      fail({ reason: 'type', file }, 'This file type is not accepted.');
      return;
    }
    if (file.size > maxSizeBytes) {
      fail(
        { reason: 'size', file },
        `File is too large. Maximum size is ${maxSizeBytes / 1024 / 1024} MB.`
      );
      return;
    }
    if (showPreview && file.type.startsWith('image/')) {
      currentPreviewURL = URL.createObjectURL(file);
      previewURL.set(currentPreviewURL);
    }
    let selected: Promise<void>;
    try {
      selected = Promise.resolve(onSelect?.(file));
    } catch (err) {
      selected = Promise.reject(err);
    }
    selected.catch((error: unknown) => {
      if (token !== selectionToken) return;
      revokePreview();
      previewURL.set(null);
      fail(
        { reason: 'upload', file, error },
        'Upload failed. Please try again.'
      );
    });
  }

  const handleInputChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) handleFile(input.files[0]);
    input.value = '';
  };

  const handleDragOver = () => isDragOver.set(true);
  const handleDragEnter = () => isDragOver.set(true);
  const handleDragLeave = () => isDragOver.set(false);
  const handleDrop = (e: DragEvent) => {
    isDragOver.set(false);
    const file = e.dataTransfer?.files[0];
    if (file) handleFile(file);
  };

  const hasPreview = () => previewURL() !== null;
  const previewSrc = () => previewURL() ?? '';
  const hasError = () => errorMsg().length > 0;

  onDestroy(revokePreview);

  return html`
    <div class="ui-file-picker u-vstack u-gap-xs">
      <label class="ui-file-picker-zone"
             [class.ui-file-picker-zone-over]="isDragOver()"
             @dragover.prevent="handleDragOver"
             @dragenter.prevent="handleDragEnter"
             @dragleave="handleDragLeave"
             @drop.prevent="handleDrop">
        <span @if="!hasPreview()" class="ui-file-picker-hint">{{ hint }}</span>
        <span @if="hasPreview()" class="ui-file-picker-preview">
          <Image src="previewSrc" alt="'Selected file preview'" fit="'contain'" />
        </span>
        <input type="file"
               [accept]="accept"
               class="ui-file-picker-input"
               [aria-label]="ariaLabel"
               @change="handleInputChange" />
      </label>
      <span @if="hasError()" class="ui-file-picker-error" aria-live="assertive">{{ errorMsg() }}</span>
    </div>
  `;
}
