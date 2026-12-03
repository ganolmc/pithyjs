/** @codex { "id": "pithy.mcp.pidl", "title": "MCP PIDL Validator", "category": "feature", "risk": "medium" } */

import {
  extractDocs,
  extractPublic,
} from '@pithyjs/ui-kit/registry/pidl-extract';

import { guardInput } from './guard.js';
import type { Citation } from './knowledge.js';

/** @codexApi {"parent":"pithy.mcp.pidl","name":"PidlIssue","stability":"experimental","signature":"interface PidlIssue { path: string; message: string }"} */
/** A problem at a JSON path such as `props[2].enum`; `''` is the whole spec. */
export interface PidlIssue {
  path: string;
  message: string;
}

/** @codexApi {"parent":"pithy.mcp.pidl","name":"PidlResult","stability":"experimental","signature":"interface PidlResult { valid: boolean; errors: PidlIssue[]; warnings: PidlIssue[]; citations: Citation[] }"} */
/** `valid` when there are no errors; warnings do not fail a spec. */
export interface PidlResult {
  valid: boolean;
  errors: PidlIssue[];
  warnings: PidlIssue[];
  citations: Citation[];
}

const CITATIONS: Citation[] = [
  { file: 'docs/site-builder/features/pidl.md' },
  { file: 'packages/pidl-catalog/specs' },
  { file: 'packages/ui-kit/src/registry/pidl-extract.ts' },
];

// extractPublic prefixes `PIDL <file>: `; the rest names the field.
const CONSUMER_PATH: Array<[RegExp, (m: RegExpExecArray) => string]> = [
  [/^slots\[(\d+)\](\.\w+)?/, m => m[0]],
  [/^prop\[(\d+)\]/, m => `props[${m[1]}]`],
  [/required string field "(\w+)"/, m => m[1]],
  [/^invalid (level|domain)\b/, m => m[1]],
  [/^icon\b/, () => 'icon'],
  [/^examples\[(\d+)\](\.\w+)?/, m => m[0]],
  [/^a11y(?: at "([^"]+)")?/, m => (m[1] ? `a11y.${m[1]}` : 'a11y')],
  [/^missing non-empty string "(\w+)"/, m => m[1]],
];

function consumerPath(spec: Obj, message: string): string {
  for (const [re, to] of CONSUMER_PATH) {
    const m = re.exec(message);
    if (m) return to(m);
  }
  const prop = /^prop "([^"]+)"/.exec(message);
  if (prop && Array.isArray(spec.props)) {
    const i = spec.props.findIndex(p => isObj(p) && p.name === prop[1]);
    if (i >= 0) {
      const field = / (editor\.\w+|kind|visibleWhen|enum|valueKinds)\b/.exec(
        message
      );
      return `props[${i}]${field ? `.${field[1]}` : ''}`;
    }
  }
  return '';
}

const short = (key: string) =>
  key.length > 80 ? `${key.slice(0, 80)}… (${key.length} characters)` : key;

const ENTITY_KINDS = [
  'design-token',
  'utility',
  'directive',
  'component',
  'pattern',
  'layout',
];
const LEVELS = ['atom', 'molecule', 'organism', 'section'];
const KNOWN_FIELDS = new Set([
  'kind',
  'id',
  'name',
  'displayName',
  'version',
  'level',
  'domain',
  'icon',
  'bidi',
  'description',
  'props',
  'events',
  'slots',
  'tokens',
  'spacing',
  'constraints',
  'a11y',
  'ai',
  'examples',
  'designGuidance',
  'studioReady',
  'itemSchema',
  'requiredProps',
]);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isStrArr = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(isStr);

/**
 * Validates a PIDL component spec against the format in
 * `docs/site-builder/features/pidl.md`, the conventions every spec in
 * `@pithyjs/pidl-catalog` follows, and then the registry's own
 * `extractPublic`, so a valid spec is one the registry accepts.
 *
 * @param input - The spec, as an object or as JSON text.
 * @returns Errors and warnings by JSON path.
 */
/** @codexApi {"parent":"pithy.mcp.pidl","name":"validatePidl","stability":"experimental","signature":"(input: unknown) => PidlResult"} */
export function validatePidl(input: unknown): PidlResult {
  const errors: PidlIssue[] = [];
  const warnings: PidlIssue[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const done = (): PidlResult => ({
    valid: errors.length === 0,
    errors,
    warnings,
    citations: CITATIONS,
  });

  let spec = input;
  if (isStr(input)) {
    try {
      spec = JSON.parse(input);
    } catch (e) {
      err('', `Not valid JSON: ${(e as Error).message}`);
      return done();
    }
    try {
      guardInput(spec);
    } catch (e) {
      err('', (e as Error).message);
      return done();
    }
  }
  if (!isObj(spec)) {
    err('', 'A spec is a JSON object.');
    return done();
  }

  if (spec.kind !== 'component') {
    err(
      'kind',
      ENTITY_KINDS.includes(String(spec.kind))
        ? `Only "component" specs can be validated, not "${String(spec.kind)}".`
        : `Must be "component".`
    );
  }
  const requireStr = (key: string, re?: RegExp, hint?: string) => {
    const v = spec[key];
    if (!isStr(v) || v.trim() === '') err(key, 'Required non-empty string.');
    else if (re && !re.test(v)) err(key, hint ?? `Must match ${re}.`);
  };
  requireStr(
    'id',
    /^ui\.[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Must be "ui." plus a kebab-case name, e.g. "ui.page-section".'
  );
  requireStr(
    'name',
    /^[A-Z][A-Za-z0-9]*$/,
    'Must be the PascalCase component name.'
  );
  requireStr('displayName');
  requireStr(
    'version',
    /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
    'Must be a semver version.'
  );
  if (!LEVELS.includes(String(spec.level)))
    err('level', `Must be one of ${LEVELS.join(', ')}.`);
  requireStr('domain');
  requireStr('icon');
  if (typeof spec.bidi !== 'boolean') err('bidi', 'Required boolean.');
  requireStr('description');

  const names = new Set<string>();
  if (!Array.isArray(spec.props)) err('props', 'Required array.');
  else
    spec.props.forEach((p, i) => {
      const at = `props[${i}]`;
      if (!isObj(p)) return err(at, 'A prop is an object.');
      if (!isStr(p.name) || !/^[A-Za-z_$][\w$-]*$/.test(p.name))
        err(`${at}.name`, 'Required identifier.');
      else if (names.has(p.name))
        err(`${at}.name`, `Duplicate prop "${p.name}".`);
      else names.add(p.name);
      if (!isStr(p.type) || p.type.trim() === '')
        err(`${at}.type`, 'Required non-empty string.');
      if (!isStr(p.description)) err(`${at}.description`, 'Required string.');
      // `placeholder` is sample data, of the prop's own type.
      if (p.label !== undefined && !isStr(p.label))
        err(`${at}.label`, 'Must be a string.');
      for (const key of ['required', 'reactive'] as const)
        if (p[key] !== undefined && typeof p[key] !== 'boolean')
          err(`${at}.${key}`, 'Must be a boolean.');
      if (p.enum !== undefined) {
        const ok =
          Array.isArray(p.enum) &&
          p.enum.length > 0 &&
          p.enum.every(v => isStr(v) || typeof v === 'number');
        if (!ok)
          err(`${at}.enum`, 'Must be a non-empty array of strings or numbers.');
        else if (
          p.default !== undefined &&
          !(p.enum as unknown[]).includes(p.default) &&
          // A declared boolean kind stays open beside the enum, as in Studio.
          !(
            typeof p.default === 'boolean' &&
            Array.isArray(p.valueKinds) &&
            p.valueKinds.includes('boolean')
          )
        )
          err(
            `${at}.default`,
            `Default ${JSON.stringify(p.default)} is not one of the enum values.`
          );
      } else if (p.type === 'enum')
        err(`${at}.enum`, 'An enum prop lists its values in "enum".');
      if (p.editor !== undefined && !isObj(p.editor))
        err(`${at}.editor`, 'Must be an object.');
    });

  if (spec.requiredProps !== undefined) {
    if (!isStrArr(spec.requiredProps))
      err('requiredProps', 'Must be an array of prop names.');
    else
      spec.requiredProps.forEach((n, i) => {
        if (!names.has(n)) err(`requiredProps[${i}]`, `No prop named "${n}".`);
      });
  }

  if (spec.events !== undefined) {
    if (!Array.isArray(spec.events)) err('events', 'Must be an array.');
    else
      spec.events.forEach((e, i) => {
        if (!isStr(e) && !(isObj(e) && isStr(e.name)))
          err(
            `events[${i}]`,
            'An event is a name, or an object with a "name".'
          );
      });
  }
  if (spec.slots !== undefined && !Array.isArray(spec.slots))
    err('slots', 'Must be an array.');

  for (const key of ['tokens', 'spacing'] as const) {
    if (!isObj(spec[key])) err(key, 'Required object.');
  }
  if (!isStrArr(spec.constraints))
    err('constraints', 'Required array of strings.');
  if (!isStrArr(spec.a11y) && !isObj(spec.a11y))
    err('a11y', 'Required array of strings, or an object of rules.');

  if (!isObj(spec.ai)) err('ai', 'Required object.');
  else
    for (const key of ['synonyms', 'avoid', 'patterns']) {
      if (!isStrArr(spec.ai[key]))
        err(`ai.${key}`, 'Required array of strings.');
    }

  if (!Array.isArray(spec.examples) || spec.examples.length === 0) {
    err('examples', 'Required non-empty array.');
  } else {
    const ids = new Set<string>();
    spec.examples.forEach((x, i) => {
      const at = `examples[${i}]`;
      if (!isObj(x) || !isStr(x.id) || !isStr(x.title))
        return err(at, 'An example has a string "id" and "title".');
      if (!isStr(x.pithy) && !isStr(x.code))
        return err(at, 'An example carries "pithy" markup or "code".');
      if (!isStrArr(x.assertions))
        return err(`${at}.assertions`, 'Required array of strings.');
      if (ids.has(x.id)) err(`${at}.id`, `Duplicate example id "${x.id}".`);
      ids.add(x.id);
    });
  }

  for (const key of ['designGuidance', 'itemSchema'] as const)
    if (spec[key] !== undefined && !isObj(spec[key]))
      err(key, 'Must be an object.');
  if (spec.studioReady !== undefined && typeof spec.studioReady !== 'boolean')
    err('studioReady', 'Must be a boolean.');

  for (const key of Object.keys(spec))
    if (!KNOWN_FIELDS.has(key))
      warnings.push({ path: short(key), message: 'Not a PIDL field.' });

  // The registry's own two stages, as sync-registry runs them: metadata
  // (domains, editor, slots, visibleWhen, icons), then docs (a11y, examples).
  if (errors.length === 0) {
    try {
      extractPublic(spec, 'spec');
      extractDocs(spec, 'spec');
    } catch (e) {
      const message = (e as Error).message.replace(/^PIDL spec: /, '');
      err(consumerPath(spec, message), message);
    }
  }

  return done();
}
