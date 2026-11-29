/**
 * Vitest setup file for a11y test suites.
 *
 * Extends Vitest's `expect` with vitest-axe matchers (e.g. `toHaveNoViolations`)
 * before each test file runs (in each test environment). Referenced in vitest.config.ts → test.setupFiles.
 */
import { expect } from 'vitest';
import * as matchers from 'vitest-axe/matchers';
import { setParseFragment } from '../../core/src/compile/parseHtml';
import { parseFragment } from 'parse5';

// Pre-load parse5 for the test environment so html() works.
// In production, parse5 is loaded lazily via loadJITCompiler().
setParseFragment(parseFragment);

expect.extend(matchers);
