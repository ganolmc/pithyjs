/**
 * Vitest Global Setup - SSR Package
 *
 * Pre-loads parse5 for the test environment so html() works.
 * In production, parse5 is loaded lazily via loadJITCompiler().
 */
import { setParseFragment } from '../../core/src/compile/parseHtml';
import { parseFragment } from 'parse5';

setParseFragment(parseFragment);
