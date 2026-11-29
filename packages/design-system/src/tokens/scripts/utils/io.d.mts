export declare const HEADER: string;
export declare function readTokensJson(moduleDir: string): Record<string, unknown> | null;
export declare function writeGeneratedFiles(
  moduleDir: string,
  content: { ts: string; scss: string }
): { tsPath: string; scssPath: string };
export declare function getModuleDir(srcDir: string, moduleName: string): string;
export declare function validateTokenConfig(obj: unknown, path?: string): void;
