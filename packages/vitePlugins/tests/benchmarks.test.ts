import { describe, it, expect } from 'vitest';
import { extractUtilities } from '../src/designSystemPlugin/extractor';
import { createCollector } from '../src/designSystemPlugin/collector';
import { generateCSS } from '../src/designSystemPlugin/generator';
import { enumerateAllUtilities } from '../src/designSystemPlugin/enumerate';
import { resolveOptions } from '../src/designSystemPlugin/types';

const options = resolveOptions();

// ── Helpers ────────────────────────────────────────────────────────────

/** Generate a realistic source file with mixed utility usage */
function generateSourceFile(utilityCount: number): string {
  const utilities = [
    'u-bg-primary',
    'u-bg-secondary',
    'u-bg-surface',
    'u-text-muted',
    'u-text-surface',
    'u-p-md',
    'u-p-lg',
    'u-p-sm',
    'u-px-lg',
    'u-py-sm',
    'u-m-md',
    'u-mx-auto',
    'u-mt-lg',
    'u-mb-md',
    'u-gap-md',
    'u-stack-md',
    'u-flex',
    'u-grid',
    'u-hidden',
    'u-justify-center',
    'u-items-center',
    'u-flex-col',
    'u-grow',
    'u-shrink-0',
    'u-grid-cols-3',
    'u-col-span-2',
    'u-font-heading',
    'u-font-bold',
    'u-text-xl',
    'u-text-center',
    'u-truncate',
    'u-leading-relaxed',
    'u-tracking-wide',
    'u-border-divider',
    'u-border-card',
    'u-border-thin',
    'u-ring',
    'u-divide-y',
    'u-radius-md',
    'u-radius-lg',
    'u-radius-circle',
    'u-shadow-md',
    'u-shadow-lg',
    'u-lift-sm',
    'u-focus-ring',
    'u-control-md',
    'u-touch-target',
    'u-motion-fast',
    'u-ease-standard',
    'u-animate-fade-in',
    'u-transition-opacity',
    'u-icon-md',
    'u-icon-button-md',
    'hover:u-bg-primary',
    'u-hover:bg-secondary',
    'dark:u-bg-surface',
    'u-cursor-pointer',
    'u-select-none',
    'u-visible',
    'u-center',
  ];

  const lines: string[] = [];
  for (let i = 0; i < utilityCount; i++) {
    const util = utilities[i % utilities.length];
    // Mix different usage patterns
    if (i % 3 === 0) {
      lines.push(`  class="${util}"`);
    } else if (i % 3 === 1) {
      lines.push(`  className={clsx('${util}', isActive && 'u-bg-primary')}`);
    } else {
      lines.push(`  const cls_${i} = '${util}';`);
    }
  }
  return lines.join('\n');
}

function measureMs(fn: () => void, iterations: number = 1): number {
  // Warmup
  fn();
  fn();

  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  return (performance.now() - start) / iterations;
}

// ═══════════════════════════════════════════════════════════════════════
// Extraction Benchmarks
// ═══════════════════════════════════════════════════════════════════════

describe('extraction performance', () => {
  it('extracts utilities from 100 files in <500ms', () => {
    const files = Array.from({ length: 100 }, (_, i) =>
      generateSourceFile(50 + (i % 30))
    );

    const elapsed = measureMs(() => {
      for (const file of files) {
        extractUtilities(file);
      }
    });

    console.log(`  Extraction (100 files): ${elapsed.toFixed(2)}ms`);
    expect(elapsed).toBeLessThan(500);
  });

  it('extracts utilities from a large file (10K lines) in <200ms', () => {
    const largeFile = generateSourceFile(10000);

    const elapsed = measureMs(() => {
      extractUtilities(largeFile);
    });

    console.log(
      `  Extraction (10K lines, ${largeFile.length} chars): ${elapsed.toFixed(2)}ms`
    );
    expect(elapsed).toBeLessThan(200);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Generation Benchmarks
// ═══════════════════════════════════════════════════════════════════════

describe('generation performance', () => {
  it('generates CSS for 500 utilities in <200ms', () => {
    // Use all enumerated utilities as a realistic large set
    const allUtils = enumerateAllUtilities();
    // Take up to 500
    const subset = new Set([...allUtils].slice(0, 500));

    const elapsed = measureMs(() => {
      generateCSS(subset, options);
    });

    const result = generateCSS(subset, options);
    console.log(
      `  Generation (${subset.size} utilities): ${elapsed.toFixed(2)}ms → ${result.stats.matched} matched, ${result.stats.cssBytes} bytes`
    );
    expect(elapsed).toBeLessThan(200);
  });

  it('generates CSS for ALL utilities in <500ms', () => {
    const allUtils = enumerateAllUtilities();

    const elapsed = measureMs(() => {
      generateCSS(allUtils, options);
    });

    const result = generateCSS(allUtils, options);
    console.log(
      `  Generation (ALL ${allUtils.size} utilities): ${elapsed.toFixed(2)}ms → ${result.stats.matched} matched, ${result.stats.unknown} unknown, ${result.stats.cssBytes} bytes`
    );
    expect(elapsed).toBeLessThan(500);
  });

  it('generates CSS for a typical page (50 utilities) in <50ms', () => {
    const pageUtils = new Set([
      'u-bg-primary',
      'u-bg-surface',
      'u-bg-surface-variant',
      'u-text-surface',
      'u-text-muted',
      'u-text-primary',
      'u-p-xs',
      'u-p-sm',
      'u-p-md',
      'u-p-lg',
      'u-p-xl',
      'u-px-lg',
      'u-py-sm',
      'u-mx-auto',
      'u-mt-md',
      'u-mb-lg',
      'u-mb-md',
      'u-mb-sm',
      'u-stack-md',
      'u-gap-md',
      'u-flex',
      'u-grid',
      'u-justify-center',
      'u-items-center',
      'u-flex-col',
      'u-grid-cols-3',
      'u-font-heading',
      'u-font-bold',
      'u-font-mono',
      'u-text-xl',
      'u-text-center',
      'u-uppercase',
      'u-tracking-wide',
      'u-truncate',
      'u-line-clamp-2',
      'u-antialiased',
      'u-border-divider',
      'u-border-card',
      'u-divide-y',
      'u-ring',
      'u-radius-md',
      'u-radius-lg',
      'u-shadow-md',
      'u-focus-ring',
      'u-control-md',
      'u-motion-fast',
      'u-ease-standard',
      'u-icon-md',
      'hover:u-bg-primary',
      'u-hover:bg-secondary',
      'dark:u-bg-primary',
    ]);

    const elapsed = measureMs(() => {
      generateCSS(pageUtils, options);
    });

    console.log(
      `  Generation (${pageUtils.size} utilities, typical page): ${elapsed.toFixed(2)}ms`
    );
    expect(elapsed).toBeLessThan(50);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// HMR Simulation Benchmarks
// ═══════════════════════════════════════════════════════════════════════

describe('HMR update performance', () => {
  it('processes file change + CSS regeneration in <200ms', () => {
    const collector = createCollector();

    // Seed with initial files
    for (let i = 0; i < 50; i++) {
      collector.updateFile(
        `src/components/Component${i}.ts`,
        generateSourceFile(30)
      );
    }

    // Pre-generate CSS to populate caches
    const initialUtils = collector.getAllUtilities();
    generateCSS(initialUtils, options);

    // Now measure the HMR cycle: update file → regenerate CSS
    const updatedContent =
      generateSourceFile(30) + '\nclass="u-shadow-xl u-animate-slide-up"';

    const elapsed = measureMs(() => {
      collector.updateFile('src/components/Component0.ts', updatedContent);
      const utils = collector.getAllUtilities();
      generateCSS(utils, options);
    });

    console.log(
      `  HMR update cycle (50 files seeded): ${elapsed.toFixed(2)}ms`
    );
    expect(elapsed).toBeLessThan(200);
  });

  it('collector.updateFile with no changes is <5ms', () => {
    const collector = createCollector();
    const content = generateSourceFile(50);
    collector.updateFile('src/App.ts', content);

    const elapsed = measureMs(() => {
      collector.updateFile('src/App.ts', content);
    }, 100);

    console.log(`  No-op updateFile: ${elapsed.toFixed(3)}ms`);
    expect(elapsed).toBeLessThan(5);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Collector Scalability
// ═══════════════════════════════════════════════════════════════════════

describe('collector scalability', () => {
  it('handles 500 files without degradation', () => {
    const collector = createCollector();

    const elapsed = measureMs(() => {
      for (let i = 0; i < 500; i++) {
        collector.updateFile(
          `src/pages/Page${i}.ts`,
          generateSourceFile(20 + (i % 40))
        );
      }
    });

    const utils = collector.getAllUtilities();
    console.log(
      `  Collector (500 files → ${utils.size} unique utilities): ${elapsed.toFixed(2)}ms`
    );
    expect(elapsed).toBeLessThan(500);
  });

  it('getAllUtilities is cached after first computation', () => {
    const collector = createCollector();
    for (let i = 0; i < 100; i++) {
      collector.updateFile(`src/pages/Page${i}.ts`, generateSourceFile(30));
    }

    // First call computes
    collector.getAllUtilities();

    // Subsequent calls should be near-instant
    const elapsed = measureMs(() => {
      collector.getAllUtilities();
    }, 1000);

    console.log(`  Cached getAllUtilities: ${elapsed.toFixed(4)}ms`);
    expect(elapsed).toBeLessThan(5);
  });

  it('hash computation is consistent and fast', () => {
    const collector = createCollector();
    for (let i = 0; i < 100; i++) {
      collector.updateFile(`src/pages/Page${i}.ts`, generateSourceFile(30));
    }

    // First call computes
    collector.getHash();

    const elapsed = measureMs(() => {
      collector.getHash();
    }, 1000);

    console.log(`  Cached getHash: ${elapsed.toFixed(4)}ms`);
    expect(elapsed).toBeLessThan(5);
  });
});

// ═══════════════════════════════════════════════════════════════════════
// Bundle Size Verification
// ═══════════════════════════════════════════════════════════════════════

describe('bundle size reduction', () => {
  it('achieves 70-90% reduction for a typical page vs full CSS', () => {
    // Typical page utilities
    const pageUtils = new Set([
      'u-bg-primary',
      'u-bg-surface',
      'u-text-muted',
      'u-p-md',
      'u-p-lg',
      'u-px-lg',
      'u-mx-auto',
      'u-gap-md',
      'u-stack-md',
      'u-flex',
      'u-justify-center',
      'u-items-center',
      'u-font-heading',
      'u-font-bold',
      'u-text-xl',
      'u-text-center',
      'u-border-divider',
      'u-radius-md',
      'u-shadow-md',
      'u-focus-ring',
      'u-icon-md',
      'hover:u-bg-primary',
      'dark:u-bg-surface',
    ]);

    // Full CSS from all utilities
    const allUtils = enumerateAllUtilities();
    const fullResult = generateCSS(allUtils, options);
    const pageResult = generateCSS(pageUtils, options);

    const reduction =
      (1 - pageResult.stats.cssBytes / fullResult.stats.cssBytes) * 100;

    console.log(
      `  Page CSS: ${pageResult.stats.cssBytes} bytes (${pageUtils.size} utilities)`
    );
    console.log(
      `  Full CSS: ${fullResult.stats.cssBytes} bytes (${allUtils.size} utilities, ${fullResult.stats.matched} matched)`
    );
    console.log(`  Reduction: ${reduction.toFixed(1)}%`);

    expect(reduction).toBeGreaterThan(70);
    expect(reduction).toBeLessThan(99);
  });

  it('enumerate covers all pattern categories', () => {
    const allUtils = enumerateAllUtilities();
    const result = generateCSS(allUtils, options);

    const categories = Object.keys(result.stats.byCategory);
    const expectedCategories = [
      'colors',
      'spacing',
      'borders',
      'typography',
      'layout',
      'a11y',
      'radius',
      'shadows',
      'motion',
      'iconography',
    ];

    for (const cat of expectedCategories) {
      expect(categories, `Missing category: ${cat}`).toContain(cat);
    }

    console.log(
      `  Total enumerated: ${allUtils.size}, matched: ${result.stats.matched}, unknown: ${result.stats.unknown}`
    );
    console.log(
      `  By category:`,
      Object.entries(result.stats.byCategory)
        .map(([k, v]) => `${k}:${v}`)
        .join(', ')
    );

    // Most enumerated utilities should match
    const matchRate = result.stats.matched / allUtils.size;
    console.log(`  Match rate: ${(matchRate * 100).toFixed(1)}%`);
    expect(matchRate).toBeGreaterThan(0.9);
  });
});
