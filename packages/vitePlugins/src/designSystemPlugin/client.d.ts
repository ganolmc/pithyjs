/**
 * Virtual module declaration for TypeScript
 *
 * Add this to your tsconfig.json "include" or reference it in a .d.ts file:
 *
 * @example
 * // vite-env.d.ts
 * /// <reference types="@pithyjs/vite-plugin/designSystemPlugin/client" />
 */
declare module 'virtual:pithy-design-system' {
  const css: string;
  export default css;
}
