/**
 * Root error boundary component
 * Catches errors at the root level
 */

export function RootErrorBoundary(props?: { error?: Error }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'root-error-boundary');

  const error = props?.error;

  div.innerHTML = `
    <div class="error-container">
      <h1>Something went wrong</h1>
      <p class="error-message" data-testid="error-message">
        ${error?.message || 'An unknown error occurred'}
      </p>
      <div class="error-stack" data-testid="error-stack" style="display: none;">
        <pre>${error?.stack || 'No stack trace available'}</pre>
      </div>
      <div class="error-actions">
        <a href="/" data-router-link data-testid="go-home">Go Home</a>
        <button type="button" data-testid="toggle-stack">Show Stack Trace</button>
        <button type="button" data-testid="retry" onclick="window.location.reload()">Retry</button>
      </div>
    </div>
  `;

  // Add toggle for stack trace
  const toggleBtn = div.querySelector(
    '[data-testid="toggle-stack"]'
  ) as HTMLButtonElement;
  const stackDiv = div.querySelector(
    '[data-testid="error-stack"]'
  ) as HTMLDivElement;

  if (toggleBtn && stackDiv) {
    toggleBtn.addEventListener('click', () => {
      const isVisible = stackDiv.style.display !== 'none';
      stackDiv.style.display = isVisible ? 'none' : 'block';
      toggleBtn.textContent = isVisible
        ? 'Show Stack Trace'
        : 'Hide Stack Trace';
    });
  }

  return { el: div, destroy: undefined };
}
