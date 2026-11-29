// Shared by the dev and build binders, so both paths word these the same way.

export const textEvalMessage = (expr: string) =>
  `[PithyJS] ❌ Error evaluating '${expr}'`;

export const classesEvalMessage = '[PithyJS] ⚠️ Failed to evaluate [classes]:';

export const propEvalMessage = (prop: string, expr: string) =>
  `[PithyJS] ⚠️ Failed to evaluate prop "${prop}" = "${expr}"`;

export const invalidRenderMessage = (tag: string) =>
  `[PithyJS] ❌ Invalid render result from <${tag}>. Expected { el, destroy }`;

/** The error a boundary or an SSR crash record receives. */
export const invalidRenderError = (tag: string) =>
  new Error(`Invalid render result from <${tag}>; expected { el, destroy }`);

export const unexpectedPropsMessage = (
  tag: string,
  unexpected: string[],
  expected: string[],
  passed: string[]
) =>
  `[PithyJS] 🔍 Component <${tag}> received unexpected props: ${unexpected.join(', ')}\nExpected props: ${expected.join(', ')}\nPassed props: ${passed.join(', ')}`;

export const boundPropMessage = (tag: string, bound: string, prop: string) =>
  `[PithyJS] <${tag}> [${bound}] sets an attribute on the rendered root, not the \`${prop}\` prop. Write ${prop}="…" without brackets to set the prop; for a live value pass a signal or () => … if the prop accepts one.`;

export const switchEvalMessage = (kind: '@switch' | '@case', expr: string) =>
  `[PithyJS] ❌ Error evaluating ${kind}="${expr}"`;

/** `tag` names the loop: the `@for` element, or `For`. */
export const duplicateKeyMessage = (key: string, tag?: string) =>
  `[PithyJS] ⚠️ Duplicate @for key ${JSON.stringify(key)}${tag ? ` on <${tag}>` : ''}`;
