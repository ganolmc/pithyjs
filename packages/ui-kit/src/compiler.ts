/**
 * Compiler-time metadata for @pithyjs/ui-kit components.
 * Pass to htmlTransformPlugin({ componentScopes }) in vite.config.ts.
 */
import type { ComponentScopeConfig } from '@pithyjs/vite-plugin';

export const componentScopes: Record<string, ComponentScopeConfig> = {
  For: {
    vars: ['item', 'index', 'count', 'first', 'last', 'even', 'odd'],
    aliases: {
      as: 'item',
      indexAs: 'index',
      countAs: 'count',
      firstAs: 'first',
      lastAs: 'last',
      evenAs: 'even',
      oddAs: 'odd',
    },
  },
  ErrorBoundary: {
    vars: ['error'],
  },
};
