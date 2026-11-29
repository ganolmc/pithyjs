/**
 * Benchmark tests for htmlShell - outputs actual measured values
 */
import { describe, it } from 'vitest';
import {
  SSR_VERSION,
  type ShellOptions,
  type HeadState,
  type SerializedState,
} from '../../shared/types.js';
import { htmlShell } from '../html-shell.js';

function createTestHeadState(): HeadState {
  return {
    title: '',
    meta: [],
    link: [],
    script: [],
    htmlAttrs: {},
    bodyAttrs: {},
  };
}

function createTestState(): SerializedState {
  return {
    url: '/',
    params: {},
    query: {},
    loaderData: {},
    timestamp: Date.now(),
    version: SSR_VERSION,
  };
}

describe('htmlShell benchmarks', () => {
  it('measures simple shell generation time', () => {
    const options: ShellOptions = {
      html: '<div>Test Content</div>',
      head: createTestHeadState(),
      state: createTestState(),
    };

    // Warm up
    for (let i = 0; i < 100; i++) htmlShell(options);

    // Measure
    const runs = 1000;
    const start = performance.now();
    for (let i = 0; i < runs; i++) {
      htmlShell(options);
    }
    const total = performance.now() - start;
    const avg = total / runs;

    console.log(
      `\n📊 SIMPLE SHELL: ${avg.toFixed(4)}ms avg (${runs} runs, ${total.toFixed(2)}ms total)`
    );
  });

  it('measures complex shell generation time', () => {
    const options: ShellOptions = {
      html: '<div>Test Content</div>',
      head: {
        title: 'Complex Page Title',
        meta: Array.from({ length: 20 }, (_, i) => ({
          name: `meta-${i}`,
          content: `Content ${i}`,
        })),
        link: Array.from({ length: 10 }, (_, i) => ({
          rel: 'preload',
          href: `/asset-${i}.js`,
          as: 'script',
        })),
        script: [],
        htmlAttrs: { lang: 'en', dir: 'ltr' },
        bodyAttrs: { class: 'dark-theme' },
      },
      state: createTestState(),
      scripts: Array.from({ length: 5 }, (_, i) => `/script-${i}.js`),
      styles: Array.from({ length: 5 }, (_, i) => `/style-${i}.css`),
      preloads: Array.from({ length: 5 }, (_, i) => ({
        href: `/preload-${i}.woff2`,
        as: 'font' as const,
      })),
      criticalCss: '.hero { background: blue; } .nav { display: flex; }',
    };

    // Warm up
    for (let i = 0; i < 100; i++) htmlShell(options);

    // Measure
    const runs = 1000;
    const start = performance.now();
    for (let i = 0; i < runs; i++) {
      htmlShell(options);
    }
    const total = performance.now() - start;
    const avg = total / runs;

    console.log(
      `\n📊 COMPLEX SHELL: ${avg.toFixed(4)}ms avg (${runs} runs, ${total.toFixed(2)}ms total)`
    );
  });

  it('measures output size overhead', () => {
    const minimalHtml = 'X';
    const options: ShellOptions = {
      html: minimalHtml,
      head: createTestHeadState(),
      state: createTestState(),
    };

    const result = htmlShell(options);
    const overhead = result.length - minimalHtml.length;

    console.log(`\n📊 OUTPUT SIZE:`);
    console.log(`   Minimal HTML input: ${minimalHtml.length} bytes`);
    console.log(`   Total output: ${result.length} bytes`);
    console.log(`   Shell overhead: ${overhead} bytes`);
  });
});
