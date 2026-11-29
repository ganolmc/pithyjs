/**
 * Product detail page component
 * Shows single product loaded from productDetailLoader
 */

import type { Product } from '../../loaders/products-loader.js';

export function ProductDetailPage(props?: { loaderData?: Product }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'product-detail-page');

  if (!props?.loaderData) {
    div.innerHTML = `<p>Loading product...</p>`;
    return { el: div, destroy: undefined };
  }

  const product = props.loaderData;

  div.innerHTML = `
    <div class="product-detail" data-testid="product-detail">
      <h1 data-testid="product-name">${product.name}</h1>
      <p class="price" data-testid="product-price">$${product.price}</p>
      <p class="description" data-testid="product-description">${product.description}</p>
      <p class="stock" data-testid="product-stock">
        ${product.inStock ? '✓ In Stock' : '✗ Out of Stock'}
      </p>
      <div class="actions">
        <button type="button" data-testid="add-to-cart" ${!product.inStock ? 'disabled' : ''}>
          Add to Cart
        </button>
        <a href="/products" data-router-link data-testid="back-to-products">← Back to Products</a>
      </div>
    </div>
  `;

  return { el: div, destroy: undefined };
}
