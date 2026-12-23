/** @codex
{
  "id": "pithy.router.error-fallback",
  "title": "Global Error Fallback Component",
  "category": "runtime"
}
*/

import { html } from '@pithyjs/core';
import type { RouterError } from './error-types';

/** @codexApi {"parent":"pithy.router.error-fallback","name":"ErrorComponentProps","stability":"stable","signature":"interface ErrorComponentProps","description":"Props passed to error boundary components"} */
/**
 * Props interface for error components
 * Passed to both custom error.ts and global fallback
 */
export interface ErrorComponentProps {
  /** The error that occurred (may be a plain Error or a RouterError) */
  error: Error & Partial<RouterError>;
  /** Function to retry the failed operation */
  retry: () => void;
}

/** @codexApi {"parent":"pithy.router.error-fallback","name":"GlobalErrorFallback","stability":"stable","signature":"(props: ErrorComponentProps) => Component","description":"Default error UI when no route-specific error.ts exists"} */
/**
 * Global fallback error component
 * Shown when no route-specific error.ts exists
 * Provides basic error display with retry button
 *
 * @param props - Error component props
 * @returns PithyJS component instance
 */
export function GlobalErrorFallback({ error, retry }: ErrorComponentProps) {
  const dev =
    typeof import.meta !== 'undefined' &&
    (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

  // Use user-friendly message if error is a RouterError
  const errorMessage = error?.getUserMessage
    ? error.getUserMessage()
    : error?.message || 'Something went wrong';

  // Check if error is retryable
  const isRetryable = error?.isRetryable ? error.isRetryable() : true;

  // Get severity for styling
  const severity = error?.getSeverity ? error.getSeverity() : 'error';
  const isCritical = severity === 'critical';
  const isError = severity === 'error';
  const isWarning = severity === 'warning';
  const isInfo = severity === 'info';

  const errorDetails = JSON.stringify(error?.ctx, null, 2);
  const errorStack = error?.cause
    ? String((error.cause as { stack?: unknown }).stack || error.cause)
    : '';

  function handleRetry() {
    retry();
  }

  return html(
    `
    <section
      data-testid="route-error"
      class="route-error"
      [class.severity-critical]="isCritical"
      [class.severity-error]="isError"
      [class.severity-warning]="isWarning"
      [class.severity-info]="isInfo"
      role="alert"
      tabindex="-1"
      aria-live="assertive"
    >
      <h3>Could not load this section</h3>
      <p>{{ errorMessage }}</p>

      <div @if="dev" class="error-details">
        <details>
          <summary>Details</summary>
          <pre>{{ errorDetails }}</pre>
          <pre @if="errorStack">{{ errorStack }}</pre>
        </details>
      </div>

      <button @if="isRetryable" @click="handleRetry()">Retry</button>

      <style>
        .route-error {
          padding: 2rem;
          text-align: center;
          background: #fff;
          border: 1px solid #e0e0e0;
          border-radius: 8px;
          margin: 2rem auto;
          max-width: 600px;
          position: relative;
        }

        /* Severity-based left border accent */
        .route-error.severity-critical {
          border-left: 4px solid #d32f2f;
        }

        .route-error.severity-error {
          border-left: 4px solid #f57c00;
        }

        .route-error.severity-warning {
          border-left: 4px solid #fbc02d;
        }

        .route-error.severity-info {
          border-left: 4px solid #1976d2;
        }

        .route-error h3 {
          color: #d32f2f;
          margin: 0 0 1rem;
        }

        /* Severity-specific heading colors */
        .route-error.severity-critical h3 {
          color: #b71c1c;
        }

        .route-error.severity-error h3 {
          color: #d32f2f;
        }

        .route-error.severity-warning h3 {
          color: #f57c00;
        }

        .route-error.severity-info h3 {
          color: #1976d2;
        }

        .route-error p {
          color: #666;
          margin: 0 0 1.5rem;
        }

        .error-details {
          text-align: left;
          margin: 1rem 0;
        }

        .route-error details {
          padding: 1rem;
          background: #f5f5f5;
          border-radius: 4px;
        }

        .route-error summary {
          cursor: pointer;
          font-weight: 600;
          color: #666;
        }

        .route-error pre {
          margin: 0.5rem 0 0;
          padding: 0.5rem;
          background: #fff;
          border: 1px solid #ddd;
          border-radius: 4px;
          overflow-x: auto;
          font-size: 0.875rem;
          white-space: pre-wrap;
          word-wrap: break-word;
        }

        .route-error button {
          background: #1976d2;
          color: white;
          border: none;
          padding: 0.75rem 1.5rem;
          border-radius: 4px;
          font-size: 1rem;
          cursor: pointer;
          transition: background 0.2s;
        }

        .route-error button:hover {
          background: #1565c0;
        }

        .route-error button:active {
          background: #0d47a1;
        }
      </style>
    </section>
  `,
    {
      dev,
      errorMessage,
      isRetryable,
      isCritical,
      isError,
      isWarning,
      isInfo,
      errorDetails,
      errorStack,
      handleRetry,
    }
  );
}
