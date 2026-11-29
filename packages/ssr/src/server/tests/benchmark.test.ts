/**
 * @pithyjs/ssr - Render Performance Benchmarks
 *
 * Measures renderToString performance against documented targets:
 * - Simple page: <5ms target
 * - Complex page (50 elements): <20ms target
 * - Memory per render: <20MB target
 */

import { describe, it, expect } from 'vitest';
import { signal } from '@pithyjs/signals';
import { html, type Component } from '@pithyjs/core';
import { renderToString } from '../render.js';

// =============================================================================
// Helpers
// =============================================================================

/**
 * Run a benchmark with warmup, returning average time in ms
 */
async function benchmark(
  fn: () => Promise<unknown>,
  { warmup = 3, iterations = 10 }: { warmup?: number; iterations?: number } = {}
): Promise<{ avg: number; min: number; max: number; total: number }> {
  // Warm up (accounts for JIT, module loading, etc.)
  for (let i = 0; i < warmup; i++) {
    await fn();
  }

  // Measure
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await fn();
    times.push(performance.now() - start);
  }

  const total = times.reduce((a, b) => a + b, 0);
  return {
    avg: total / iterations,
    min: Math.min(...times),
    max: Math.max(...times),
    total,
  };
}

// =============================================================================
// Simple Page Benchmark
// =============================================================================

describe('render benchmarks', () => {
  it('simple page render time (<5ms target)', async () => {
    const SimpleApp: Component = () => {
      return html(`<div class="page">
        <h1>Hello World</h1>
        <p>This is a simple page.</p>
      </div>`);
    };

    const result = await benchmark(
      () => renderToString({ url: '/', App: SimpleApp }),
      { warmup: 5, iterations: 20 }
    );

    console.log(
      `\n📊 SIMPLE PAGE: ${result.avg.toFixed(3)}ms avg, ` +
        `${result.min.toFixed(3)}ms min, ${result.max.toFixed(3)}ms max ` +
        `(${20} runs)`
    );

    // Target: <5ms, CI-generous: <50ms
    expect(result.avg).toBeLessThan(50);
  });

  it('page with signals render time', async () => {
    const SignalApp: Component = () => {
      const count = signal(42);
      const name = signal('Alice');
      const items = signal(['one', 'two', 'three']);
      return html(
        `<div class="signal-page">
          <h1>User: {{ name() }}</h1>
          <p>Count: {{ count() }}</p>
          <p>Items: {{ items().length }}</p>
        </div>`,
        { count, name, items }
      );
    };

    const result = await benchmark(
      () => renderToString({ url: '/', App: SignalApp }),
      { warmup: 5, iterations: 20 }
    );

    console.log(
      `\n📊 SIGNAL PAGE: ${result.avg.toFixed(3)}ms avg, ` +
        `${result.min.toFixed(3)}ms min, ${result.max.toFixed(3)}ms max ` +
        `(${20} runs)`
    );

    // Should be close to simple page performance
    expect(result.avg).toBeLessThan(50);
  });

  it('page with structural directives render time', async () => {
    const DirectiveApp: Component = () => {
      const show = signal(true);
      const items = signal(['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon']);
      const status = signal('success');
      return html(
        `<div class="directive-page">
          <h1 @if="show()">Visible Header</h1>
          <ul>
            <li @for="item of items()" track="item">{{ item() }}</li>
          </ul>
          <span @switch="status()">
            <span @case="'loading'">Loading...</span>
            <span @case="'success'">Done!</span>
            <span @default>Unknown</span>
          </span>
        </div>`,
        { show, items, status }
      );
    };

    const result = await benchmark(
      () => renderToString({ url: '/', App: DirectiveApp }),
      { warmup: 5, iterations: 20 }
    );

    console.log(
      `\n📊 DIRECTIVE PAGE: ${result.avg.toFixed(3)}ms avg, ` +
        `${result.min.toFixed(3)}ms min, ${result.max.toFixed(3)}ms max ` +
        `(${20} runs)`
    );

    expect(result.avg).toBeLessThan(100);
  });

  it('complex page with 50 elements render time (<20ms target)', async () => {
    // Create a component with 50 distinct elements (simulating complex page)
    const items = Array.from({ length: 50 }, (_, i) => `Item ${i}`);
    const listItems = items
      .map(item => `<li class="item">${item}</li>`)
      .join('\n');

    const ComplexApp: Component = () => {
      return html(`
        <div class="complex-page">
          <header>
            <nav><a href="/">Home</a><a href="/about">About</a><a href="/contact">Contact</a></nav>
            <h1>Complex Page</h1>
          </header>
          <main>
            <section class="hero">
              <h2>Welcome</h2>
              <p>This is a complex page with many elements.</p>
            </section>
            <section class="content">
              <ul>${listItems}</ul>
            </section>
            <aside class="sidebar">
              <div class="widget">Widget 1</div>
              <div class="widget">Widget 2</div>
              <div class="widget">Widget 3</div>
            </aside>
          </main>
          <footer>
            <p>Footer content</p>
          </footer>
        </div>
      `);
    };

    const result = await benchmark(
      () => renderToString({ url: '/', App: ComplexApp }),
      { warmup: 5, iterations: 20 }
    );

    console.log(
      `\n📊 COMPLEX PAGE (50 elements): ${result.avg.toFixed(3)}ms avg, ` +
        `${result.min.toFixed(3)}ms min, ${result.max.toFixed(3)}ms max ` +
        `(${20} runs)`
    );

    // Target: <20ms, CI-generous: <200ms
    expect(result.avg).toBeLessThan(200);
  });

  it('nested components render time', async () => {
    const Leaf: Component = () => html(`<span class="leaf">Leaf</span>`);
    const Branch: Component = () =>
      html(`<div class="branch"><Leaf /><Leaf /><Leaf /></div>`, {
        Leaf,
        __importedIdentifiers: new Set(['Leaf']),
      });
    const Tree: Component = () =>
      html(`<div class="tree"><Branch /><Branch /><Branch /></div>`, {
        Branch,
        __importedIdentifiers: new Set(['Branch']),
      });

    const result = await benchmark(
      () =>
        renderToString({
          url: '/',
          App: Tree,
          context: {
            Branch,
            Leaf,
            __importedIdentifiers: new Set(['Branch', 'Leaf']),
          },
        }),
      { warmup: 5, iterations: 20 }
    );

    console.log(
      `\n📊 NESTED COMPONENTS (3×3 tree): ${result.avg.toFixed(3)}ms avg, ` +
        `${result.min.toFixed(3)}ms min, ${result.max.toFixed(3)}ms max ` +
        `(${20} runs)`
    );

    expect(result.avg).toBeLessThan(200);
  });

  it('memory usage per render (<20MB target)', async () => {
    const App: Component = () => {
      const items = Array.from({ length: 100 }, (_, i) => `Item ${i}`);
      const listItems = items.map(item => `<li>${item}</li>`).join('');
      return html(`<div><ul>${listItems}</ul></div>`);
    };

    // Force GC if available
    if (typeof globalThis.gc === 'function') {
      globalThis.gc();
    }

    const before = process.memoryUsage();

    // Render 10 times to measure memory impact
    for (let i = 0; i < 10; i++) {
      await renderToString({ url: '/', App });
    }

    const after = process.memoryUsage();
    const heapDelta = (after.heapUsed - before.heapUsed) / (1024 * 1024); // MB
    const perRender = heapDelta / 10;

    console.log(
      `\n📊 MEMORY USAGE:` +
        `\n   Heap before: ${(before.heapUsed / 1024 / 1024).toFixed(2)}MB` +
        `\n   Heap after: ${(after.heapUsed / 1024 / 1024).toFixed(2)}MB` +
        `\n   Delta: ${heapDelta.toFixed(2)}MB (10 renders)` +
        `\n   Per render: ~${perRender.toFixed(2)}MB`
    );

    // Target: <20MB per render (generous for CI where GC timing varies)
    // This is a rough measure since GC is non-deterministic
    expect(perRender).toBeLessThan(20);
  });
});
