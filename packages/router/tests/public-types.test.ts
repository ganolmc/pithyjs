// @vitest-environment node
import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const consumer = `
import { ScrollManager, scrollFocusManager, useScroll } from './scroll-focus';
export const viaRouter = (hash: string): Promise<void> =>
  scrollFocusManager.scrollToAnchor(hash);
export const viaHook = (hash: string): Promise<void> =>
  useScroll().scrollToAnchor(hash);
export class Custom extends ScrollManager {
  override async scrollToAnchor(_hash: string): Promise<void> {}
}
`;

it('keeps scrollToAnchor compatible with typed consumers', () => {
  const file = fileURLToPath(
    new URL('../src/router/features/ux/zz-consumer.ts', import.meta.url)
  );
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: ['vite/client'],
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = name => name === file || fileExists(name);
  host.readFile = name => (name === file ? consumer : readFile(name));
  host.getSourceFile = (name, target, ...rest) =>
    name === file
      ? ts.createSourceFile(name, consumer, target)
      : getSourceFile(name, target, ...rest);
  const program = ts.createProgram([file], options, host);

  const errors = ts
    .getPreEmitDiagnostics(program, program.getSourceFile(file))
    .map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  expect(errors).toEqual([]);
}, 30_000);
