/**
 * Test Fixtures
 *
 * Reusable route configurations and mock data for testing
 */

import type { RouteNode } from '../../src/router/core/types';

/**
 * Simple routes for basic navigation tests
 */
export const simpleRoutes: RouteNode[] = [
  {
    id: 'home',
    pattern: '/',
    path: '/pages/index',
    segments: [],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'home-page';
          el.textContent = 'Home Page';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
  {
    id: 'about',
    pattern: '/about',
    path: '/pages/about',
    segments: ['about'],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'about-page';
          el.textContent = 'About Page';

          // Add test anchors for scroll tests (must be part of route content to survive mount)
          const section = document.createElement('section');
          section.id = 'section';
          section.textContent = 'Test Section';
          el.appendChild(section);

          const prioritySection = document.createElement('section');
          prioritySection.id = 'priority-section';
          prioritySection.textContent = 'Priority Section';
          el.appendChild(prioritySection);

          const cssSection = document.createElement('section');
          cssSection.id = 'css-section';
          cssSection.style.height = '0px';
          cssSection.textContent = 'CSS Section';
          el.appendChild(cssSection);

          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
  {
    id: 'contact',
    pattern: '/contact',
    path: '/pages/contact',
    segments: ['contact'],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'contact-page';
          el.textContent = 'Contact Page';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
];

/**
 * Routes with dynamic parameters
 */
export const dynamicRoutes: RouteNode[] = [
  {
    id: 'products',
    pattern: '/products',
    path: '/pages/products/index',
    segments: ['products'],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'products-page';
          el.textContent = 'Products List';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
  {
    id: 'product-detail',
    pattern: '/products/[id]',
    path: '/pages/products/[id]',
    segments: ['products', '[id]'],
    params: ['id'],
    imports: {
      page: async () => ({
        default: (params: any) => {
          const el = document.createElement('div');
          el.id = 'product-detail-page';
          el.textContent = `Product ID: ${params?.id || 'unknown'}`;
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: false,
      isDynamic: true,
      isCatchAll: false,
      isGroup: false,
    },
  },
];

/**
 * Nested routes with layouts
 */
export const nestedRoutes: RouteNode[] = [
  {
    id: 'dashboard',
    pattern: '/dashboard',
    path: '/pages/dashboard',
    segments: ['dashboard'],
    params: [],
    imports: {
      layout: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'dashboard-layout';
          el.innerHTML = '<h1>Dashboard</h1><div data-router-outlet></div>';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [
      {
        id: 'dashboard-overview',
        pattern: '/dashboard/overview',
        path: '/pages/dashboard/overview',
        segments: ['dashboard', 'overview'],
        params: [],
        imports: {
          page: async () => ({
            default: (_params?: any) => {
              const el = document.createElement('div');
              el.id = 'overview-page';
              el.textContent = 'Overview';
              return { el, destroy: undefined };
            },
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
      {
        id: 'dashboard-settings',
        pattern: '/dashboard/settings',
        path: '/pages/dashboard/settings',
        segments: ['dashboard', 'settings'],
        params: [],
        imports: {
          page: async () => ({
            default: (_params?: any) => {
              const el = document.createElement('div');
              el.id = 'settings-page';
              el.textContent = 'Settings';
              return { el, destroy: undefined };
            },
          }),
        },
        children: [],
        metadata: {
          isStatic: true,
          isDynamic: false,
          isCatchAll: false,
          isGroup: false,
        },
      },
    ],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
      hasLayout: true,
    },
  },
  {
    id: 'root',
    pattern: '/',
    path: '/pages/index',
    segments: [],
    params: [],
    imports: {
      page: async () => ({
        default: () => ({
          el: document.createElement('div'),
          destroy: undefined,
        }),
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
];

/**
 * Mock guards for testing
 */
export const mockGuards = {
  /**
   * Guard that always allows navigation
   */
  allowGuard: () => 'allow' as const,

  /**
   * Guard that always blocks navigation
   */
  blockGuard: () => ({ block: true }),

  /**
   * Guard that redirects to /contact
   */
  redirectGuard: () => ({ redirect: '/contact' }),

  /**
   * Async guard that allows after delay
   */
  asyncAllowGuard: async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
    return 'allow' as const;
  },

  /**
   * Conditional guard (requires isAuthenticated flag)
   */
  authGuard: (context: any) => {
    return context.isAuthenticated
      ? ('allow' as const)
      : { redirect: '/login' };
  },
};

/**
 * Mock loaders for testing
 */
const mockLoaders = {
  /**
   * Loader that returns data immediately
   */
  immediateLoader: () => ({ data: 'test' }),

  /**
   * Loader that returns data after delay
   */
  asyncLoader: async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
    return { data: 'async test' };
  },

  /**
   * Loader that throws an error
   */
  errorLoader: () => {
    throw new Error('Loader failed');
  },

  /**
   * Loader that uses route params
   */
  paramsLoader: (context: any) => {
    return { id: context.params.id };
  },

  /**
   * Loader that uses query params
   */
  queryLoader: (context: any) => {
    return { page: context.query.page || '1' };
  },
};

/**
 * Routes with guards configured
 */
export const guardedRoutes: RouteNode[] = [
  {
    id: 'home',
    pattern: '/',
    path: '/pages/index',
    segments: [],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'home-page';
          el.textContent = 'Home Page';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
  {
    id: 'about',
    pattern: '/about',
    path: '/pages/about',
    segments: ['about'],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'about-page';
          el.textContent = 'About Page';
          return { el, destroy: undefined };
        },
      }),
      config: async () => ({
        guards: [mockGuards.redirectGuard],
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
  {
    id: 'contact',
    pattern: '/contact',
    path: '/pages/contact',
    segments: ['contact'],
    params: [],
    imports: {
      page: async () => ({
        default: (_params?: any) => {
          const el = document.createElement('div');
          el.id = 'contact-page';
          el.textContent = 'Contact Page';
          return { el, destroy: undefined };
        },
      }),
    },
    children: [],
    metadata: {
      isStatic: true,
      isDynamic: false,
      isCatchAll: false,
      isGroup: false,
    },
  },
];
