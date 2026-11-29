/**
 * Vitest Global Setup - Core Package
 *
 * This file runs before all tests to configure the test environment
 */

import { beforeEach, afterEach, vi } from 'vitest';
import { setParseFragment } from '../src/compile/parseHtml';
import { parseFragment } from 'parse5';

// Pre-load parse5 for the test environment so all existing tests work.
// In production, parse5 is loaded lazily via loadJITCompiler().
setParseFragment(parseFragment);

// Setup before each test
beforeEach(() => {
  // Reset scroll position
  if (typeof window !== 'undefined') {
    window.scrollTo(0, 0);
  }
});

// Clean up after each test
afterEach(() => {
  // Clear document body
  if (typeof document !== 'undefined') {
    document.body.innerHTML = '';
  }

  // Clear all timers
  vi.clearAllTimers();

  // Clear all mocks
  vi.clearAllMocks();
});
