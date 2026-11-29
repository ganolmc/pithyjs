/**
 * Products list page component
 * Shows products loaded from productsLoader
 */

import type { Product } from '../../loaders/products-loader.js';

export function ProductsPage(props?: { loaderData?: Product[] }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'products-page');

  if (!props?.loaderData) {
    div.innerHTML = `<p>Loading products...</p>`;
    return { el: div, destroy: undefined };
  }

  const products = props.loaderData;

  div.innerHTML = `
    <h1>Products</h1>
    <div class="products-list" data-testid="products-list">
      ${products
        .map(
          product => `
        <div class="product-item" data-testid="product-${product.id}">
          <h3>
            <a href="/products/${product.id}" data-router-link data-testid="product-link-${product.id}">
              ${product.name}
            </a>
          </h3>
          <p class="price">$${product.price}</p>
          <p class="description">${product.description}</p>
          <p class="stock">${product.inStock ? 'In Stock' : 'Out of Stock'}</p>
        </div>
      `
        )
        .join('')}
    </div>
  `;

  return { el: div, destroy: undefined };
}
