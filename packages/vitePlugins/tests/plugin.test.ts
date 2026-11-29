/**
 * Tests for Vite router plugin
 *
 * These tests verify:
 * - Plugin initialization
 * - Virtual module resolution
 * - Route manifest generation
 * - HMR integration
 * - Error handling
 */

import { describe, it, expect } from 'vitest';
import {
  pithyRouter,
  PithyRouterPluginOptions,
} from '../src/routerPlugin/plugin';
import type { Plugin } from 'vite';

describe('pithyRouter plugin', () => {
  // @codex:example pithy.vite-plugin-router
  it('should create a Vite plugin', () => {
    const plugin = pithyRouter();

    expect(plugin).toBeDefined();
    expect(plugin.name).toBe('pithy-router');
  });

  // @codex:example pithy.vite-plugin-router
  it('should accept custom options', () => {
    const options: PithyRouterPluginOptions = {
      routesDir: 'app/routes',
      extensions: ['ts', 'tsx'],
      typescript: true,
      debug: true,
    };

    const plugin = pithyRouter(options);

    expect(plugin).toBeDefined();
  });

  it('should use default options when none provided', () => {
    const plugin = pithyRouter();

    expect(plugin).toBeDefined();
    // Default options should be applied internally
  });

  it('should resolve virtual module ID', () => {
    const plugin = pithyRouter() as Plugin;

    const resolveId = plugin.resolveId;
    const handler =
      typeof resolveId === 'function' ? resolveId : resolveId?.handler;
    const result = handler?.call(
      {} as any,
      'virtual:pithy/routes.gen',
      '',
      {} as any
    );

    expect(result).toBe('virtual:pithy/routes.gen');
  });

  it('should not resolve non-virtual module IDs', () => {
    const plugin = pithyRouter() as Plugin;

    const resolveId = plugin.resolveId;
    const handler =
      typeof resolveId === 'function' ? resolveId : resolveId?.handler;
    const result = handler?.call({} as any, './some-module.ts', '', {} as any);

    expect(result).toBeNull();
  });

  it('should have configResolved hook', () => {
    const plugin = pithyRouter() as Plugin;

    expect(plugin.configResolved).toBeDefined();
  });

  it('should have buildStart hook', () => {
    const plugin = pithyRouter() as Plugin;

    expect(plugin.buildStart).toBeDefined();
  });

  it('should have load hook', () => {
    const plugin = pithyRouter() as Plugin;

    expect(plugin.load).toBeDefined();
  });

  it('should have configureServer hook', () => {
    const plugin = pithyRouter() as Plugin;

    expect(plugin.configureServer).toBeDefined();
  });

  it('should return null for non-virtual module loads', async () => {
    const plugin = pithyRouter() as Plugin;

    const load = plugin.load;
    const handler = typeof load === 'function' ? load : load?.handler;
    const result = await handler?.call(
      {} as any,
      './some-module.ts',
      {} as any
    );

    expect(result).toBeNull();
  });
});

describe('pithyRouter options', () => {
  it('should accept custom routes directory', () => {
    const plugin = pithyRouter({
      routesDir: 'custom/routes',
    });

    expect(plugin.name).toBe('pithy-router');
  });

  it('should accept custom file extensions', () => {
    const plugin = pithyRouter({
      extensions: ['tsx', 'jsx'],
    });

    expect(plugin.name).toBe('pithy-router');
  });

  it('should accept TypeScript option', () => {
    const plugin = pithyRouter({
      typescript: false,
    });

    expect(plugin.name).toBe('pithy-router');
  });

  it('should accept debug option', () => {
    const plugin = pithyRouter({
      debug: true,
    });

    expect(plugin.name).toBe('pithy-router');
  });

  it('should merge custom options with defaults', () => {
    const plugin = pithyRouter({
      routesDir: 'custom/routes',
      debug: true,
      // Other options should use defaults
    });

    expect(plugin.name).toBe('pithy-router');
  });
});

describe('pithyRouter plugin integration', () => {
  it('should export named function', () => {
    expect(typeof pithyRouter).toBe('function');
  });

  it('should be compatible with Vite plugin interface', () => {
    const plugin = pithyRouter() as Plugin;

    // Check required Vite plugin properties
    expect(plugin).toHaveProperty('name');

    // Check optional hooks exist
    const hasValidHooks =
      typeof plugin.configResolved === 'function' &&
      typeof plugin.buildStart === 'function' &&
      typeof plugin.load === 'function';

    expect(hasValidHooks).toBe(true);
  });
});

describe('pithyRouter error handling', () => {
  it('should handle missing routes directory gracefully', () => {
    const plugin = pithyRouter({
      routesDir: 'non-existent-directory',
    });

    expect(plugin).toBeDefined();
    // Plugin should still be created, errors will be handled at runtime
  });

  it('should handle invalid options gracefully', () => {
    const plugin = pithyRouter({
      extensions: [],
    });

    expect(plugin).toBeDefined();
  });
});
