/**
 * Products data loaders
 * Simulates fetching product list and individual product details
 */

import { LoaderContext } from '@pithyjs/router/index';

export interface Product {
  id: string;
  name: string;
  price: number;
  description: string;
  inStock: boolean;
}

const PRODUCTS: Product[] = [
  {
    id: '1',
    name: 'Laptop Pro',
    price: 1299,
    description: 'High-performance laptop',
    inStock: true,
  },
  {
    id: '2',
    name: 'Wireless Mouse',
    price: 49,
    description: 'Ergonomic wireless mouse',
    inStock: true,
  },
  {
    id: '3',
    name: 'Mechanical Keyboard',
    price: 159,
    description: 'RGB mechanical keyboard',
    inStock: false,
  },
  {
    id: '4',
    name: 'USB-C Hub',
    price: 79,
    description: '7-in-1 USB-C hub',
    inStock: true,
  },
  {
    id: '5',
    name: 'Monitor 4K',
    price: 599,
    description: '27-inch 4K monitor',
    inStock: true,
  },
];

export async function productsLoader(_ctx: LoaderContext): Promise<Product[]> {
  console.log('[productsLoader] Loading products list...');

  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 200));

  return PRODUCTS;
}

export async function productDetailLoader(
  ctx: LoaderContext
): Promise<Product> {
  console.log('[productDetailLoader] Loading product details...', ctx.params);

  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 200));

  const productId = ctx.params.id;
  const product = PRODUCTS.find(p => p.id === productId);

  if (!product) {
    throw new Error(`Product not found: ${productId}`);
  }

  return product;
}
