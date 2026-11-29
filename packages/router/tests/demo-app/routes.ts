/**
 * Demo App Route Manifest
 *
 * Comprehensive route configuration demonstrating:
 * - 5 nested routes with layouts
 * - Authentication guards
 * - Data loaders with caching
 * - Error boundaries at multiple levels
 * - Loading states (replace and overlay)
 */

import type { RouteNode } from '../../src/router/core/types.js';
import { RootLayout } from './routes/root-layout.js';
import { HomePage } from './routes/home.js';
import { LoginPage } from './routes/login.js';
import { RootDashboardLayout } from './routes/dashboard/root-dashboard-layout.js';
import { DashboardPage } from './routes/dashboard/index.js';
import { ProfilePage } from './routes/dashboard/profile.js';
import { SettingsPage } from './routes/dashboard/settings.js';
import { DashboardLoading } from './routes/dashboard/loading.js';
import { ProfileLoading } from './routes/dashboard/profile-loading.js';
import { ProductsPage } from './routes/products/index.js';
import { ProductDetailPage } from './routes/products/[id].js';
import { ProductsErrorBoundary } from './routes/products/error.js';
import { authGuard } from './guards/auth-guard.js';
import { dashboardLoader } from './loaders/dashboard-loader.js';
import { profileLoader } from './loaders/profile-loader.js';
import {
  productsLoader,
  productDetailLoader,
} from './loaders/products-loader.js';

/**
 * Complete demo app routes
 * IMPORTANT: All routes must be flattened to top level for router matching
 */
export const demoAppRoutes: RouteNode[] = [
  // Home page
  {
    id: 'home',
    pattern: '/',
    path: '/demo-app/index',
    segments: [],
    params: [],
    imports: {
      layout: async () => ({ default: RootLayout }),
      page: async () => ({ default: HomePage }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Login page (public)
  {
    id: 'login',
    pattern: '/login',
    path: '/demo-app/login',
    segments: ['login'],
    params: [],
    imports: {
      layout: async () => ({ default: RootLayout }),
      page: async () => ({ default: LoginPage }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Dashboard overview - with layout and protected
  {
    id: 'dashboard',
    pattern: '/dashboard',
    path: '/demo-app/dashboard',
    segments: ['dashboard'],
    params: [],
    imports: {
      layout: async () => ({ default: RootDashboardLayout }),
      page: async () => ({ default: DashboardPage }),
      loader: async () => ({ default: dashboardLoader }),
      loading: async () => ({ default: DashboardLoading }),
      config: async () => ({
        guards: [authGuard],
        cache: { strategy: 'swr', ttl: 300000 },
        loading: { policy: 'replace' },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Dashboard profile - protected with overlay loading
  {
    id: 'dashboard-profile',
    pattern: '/dashboard/profile',
    path: '/demo-app/dashboard/profile',
    segments: ['dashboard', 'profile'],
    params: [],
    imports: {
      layout: async () => ({ default: RootDashboardLayout }),
      page: async () => ({ default: ProfilePage }),
      loader: async () => ({ default: profileLoader }),
      loading: async () => ({ default: ProfileLoading }),
      config: async () => ({
        guards: [authGuard],
        loading: { policy: 'overlay' },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Dashboard settings - protected, can throw error
  {
    id: 'dashboard-settings',
    pattern: '/dashboard/settings',
    path: '/demo-app/dashboard/settings',
    segments: ['dashboard', 'settings'],
    params: [],
    imports: {
      layout: async () => ({ default: RootDashboardLayout }),
      page: async () => ({ default: SettingsPage }),
      config: async () => ({
        guards: [authGuard],
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Products list - public with error boundary
  {
    id: 'products',
    pattern: '/products',
    path: '/demo-app/products',
    segments: ['products'],
    params: [],
    imports: {
      layout: async () => ({ default: RootLayout }),
      page: async () => ({ default: ProductsPage }),
      loader: async () => ({ default: productsLoader }),
      error: async () => ({ default: ProductsErrorBoundary }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },

  // Product detail - dynamic route with loader
  {
    id: 'product-detail',
    pattern: '/products/[id]',
    path: '/demo-app/products/[id]',
    segments: ['products', '[id]'],
    params: ['id'],
    imports: {
      layout: async () => ({ default: RootLayout }),
      page: async () => ({ default: ProductDetailPage }),
      loader: async () => ({ default: productDetailLoader }),
      error: async () => ({ default: ProductsErrorBoundary }),
    },
    children: [],
    metadata: {
      isStatic: false,
      isDynamic: true,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },
];
