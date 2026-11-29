/** @codex
{
  "id": "pithy.runtime.components",
  "title": "Component Tag Binding System",
  "category": "runtime"
}
*/

export interface PropNames {
  names: string[];
  fromParam: boolean;
  exhaustive: boolean;
}

const NONE: PropNames = { names: [], fromParam: false, exhaustive: false };

export function parsePropNames(source: string): PropNames {
  const stripped = readSignature(stripComments(source));
  // Never fewer names than the raw read, which a misread strip could drop.
  const raw = readSignature(source);
  if (stripped.fromParam !== raw.fromParam)
    return stripped.fromParam ? stripped : raw;
  return {
    names: [...new Set([...stripped.names, ...raw.names])],
    fromParam: stripped.fromParam,
    exhaustive: stripped.exhaustive && raw.exhaustive,
  };
}

function readSignature(src: string): PropNames {
  const arrow = /^\s*(?:async\s+)?([A-Za-z_$][\w$]*)\s*=>/.exec(src);
  let head: string;
  if (arrow) {
    head = arrow[1];
  } else {
    const open = src.indexOf('(');
    if (
      open < 0 ||
      !/^\s*(?:async\b\s*)?(?:function\b[^(]*|[A-Za-z_$][\w$]*\s*)?$/.test(
        src.slice(0, open)
      )
    ) {
      return NONE;
    }
    head = src.slice(open + 1).trimStart();
  }
  if (head.startsWith('{')) {
    const body = balanced(head, 0);
    if (body === null) return NONE;
    const entries = topLevelEntries(body);
    return {
      names: keyNames(entries),
      fromParam: true,
      exhaustive: !entries.some(e => e.startsWith('...')),
    };
  }

  const param = /^([A-Za-z_$][\w$]*)/.exec(head)?.[1]?.replace(/\$/g, '\\$');
  if (!param) return NONE;
  const names = new Set<string>();
  const destructure = /\b(?:const|let|var)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = destructure.exec(src))) {
    const start = m.index + m[0].length - 1;
    const body = balanced(src, start);
    if (body === null) break;
    const rest = src.slice(start + body.length + 2);
    if (new RegExp(`^\\s*=\\s*${param}\\b(?!\\s*\\.)`).test(rest)) {
      for (const name of keyNames(topLevelEntries(body))) names.add(name);
    }
  }
  for (const access of src.matchAll(
    new RegExp(`\\b${param}\\.([A-Za-z_$][\\w$]*)`, 'g')
  )) {
    names.add(access[1]);
  }
  return { names: [...names], fromParam: false, exhaustive: false };
}

// A comment in a signature can hold a comma or a quote (BUG-102). Strings are
// kept; a regex is not recognised, so `/\//` can read as a comment, and the
// raw read in `parsePropNames` keeps the names that drops.
const COMMENT =
  /(["'`])(?:\\[\s\S]|(?!\1)[^\\])*\1?|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;

/** `src` without comments. */
export function stripComments(src: string): string {
  return src.replace(COMMENT, t =>
    t[0] !== '/' ? t : t[1] === '/' ? '' : ' '
  );
}

function balanced(src: string, start: number): string | null {
  let depth = 0;
  let quote = '';
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (c === '{' || c === '[' || c === '(') {
      depth++;
    } else if (c === '}' || c === ']' || c === ')') {
      if (--depth === 0) return src.slice(start + 1, i);
    }
  }
  return null;
}

function topLevelEntries(body: string): string[] {
  const entries: string[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'" || c === '`') {
      quote = c;
    } else if (c === '{' || c === '[' || c === '(') {
      depth++;
    } else if (c === '}' || c === ']' || c === ')') {
      depth--;
    } else if (c === ',' && depth === 0) {
      entries.push(body.slice(from, i));
      from = i + 1;
    }
  }
  entries.push(body.slice(from));
  return entries.map(s => s.trim()).filter(Boolean);
}

function keyNames(entries: string[]): string[] {
  return entries
    .filter(s => !s.startsWith('...'))
    .map(s => s.split(/[:=]/)[0].trim())
    .filter(s => /^[A-Za-z_$][\w$]*$/.test(s));
}

const propNameCache = new WeakMap<object, PropNames>();

/** `parsePropNames` of a component's source, cached per function. */
export function readPropNames(fn: (...args: never[]) => unknown): PropNames {
  let cached = propNameCache.get(fn);
  if (!cached) {
    try {
      cached = parsePropNames(fn.toString());
    } catch {
      cached = NONE;
    }
    propNameCache.set(fn, cached);
  }
  return cached;
}
