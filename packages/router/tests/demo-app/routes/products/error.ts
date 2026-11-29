/**
 * Products error boundary component
 * Catches errors in the products section
 */

export function ProductsErrorBoundary(props?: { error?: Error }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'products-error-boundary');

  const error = props?.error;

  div.innerHTML = `
    <div class="error-container products-error">
      <h2>Error Loading Product</h2>
      <p class="error-message" data-testid="error-message">
        ${error?.message || 'Could not load product information'}
      </p>
      <div class="error-actions">
        <a href="/products" data-router-link data-testid="back-to-products">← Back to Products</a>
        <a href="/" data-router-link data-testid="go-home">Go Home</a>
      </div>
    </div>
  `;

  return { el: div, destroy: undefined };
}
