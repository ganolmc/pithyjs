/** @codex
{
  "id": "pithy.aot.codegen",
  "title": "AOT Template Codegen",
  "category": "compiler",
  "description": "Public entry point for the AOT template code generation pipeline, re-exporting DOM factory, bindings, and serialization.",
  "since": "0.0.1",
  "stability": "experimental",
  "testing": {
    "unit": { "required": true, "covered": true, "file": "aotCodegen.test.ts" },
    "integration": { "required": true, "covered": true, "file": "integration.test.ts" },
    "e2e": { "required": false, "covered": false }
  }
}
*/

export { generateDomFactory } from './generateDomFactory';
export type { AotCodegenResult, AotCodegenOptions } from './generateDomFactory';
