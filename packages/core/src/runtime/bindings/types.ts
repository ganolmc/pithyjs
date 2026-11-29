// ─── Descriptor types (mirror codegen output) ────────────────────────────────
// These describe the shape of the compact binding arrays emitted by the AOT
// codegen in generateBindings.ts. Handlers narrow inside via the `t` discriminant.

export type BindingContext = Record<string, unknown>;

export interface FactoryResult {
  el?: HTMLElement | DocumentFragment;
  destroy?: () => void;
}

export type Factory = (ctx: BindingContext) => FactoryResult | null | undefined;

/** @codexApi {"parent":"pithy.runtime.compile-nodes","name":"ChildFactory","stability":"experimental","signature":"type ChildFactory = (ctx: BindingContext, wrap?: (nodes: DocumentFragment) => DocumentFragment) => { el: DocumentFragment; destroy: () => void }"} */
export type ChildFactory = (
  ctx: BindingContext,
  wrap?: (nodes: DocumentFragment) => DocumentFragment
) => { el: DocumentFragment; destroy: () => void };

export interface EventDesc {
  t: 'event';
  pid: string;
  event: string;
  expr: string;
  mods?: string[];
}
export interface InterpDesc {
  t: 'interp';
  pid: string;
  parts: ({ s: string } | { e: string })[];
}
export interface ClassDesc {
  t: 'class';
  pid: string;
  name: string;
  expr: string;
}
export interface ClassesDesc {
  t: 'classes';
  pid: string;
  expr: string;
}
export interface StyleDesc {
  t: 'style';
  pid: string;
  prop: string;
  expr: string;
}
export interface BoundDesc {
  t: 'bound';
  pid: string;
  attr: string;
  expr: string;
}
export interface RefDesc {
  t: 'ref';
  pid: string;
  name: string;
}
export interface BindDesc {
  t: 'bind';
  pid: string;
  expr: string;
}
export interface CompDesc {
  t: 'comp';
  pid: string;
  tag: string;
  props: Record<string, string>;
  children?: ChildFactory;
  /** Slot name → factory that renders and binds that slot's content once per mount. */
  slots?: Record<string, ChildFactory>;
}
export interface DeferDesc {
  t: 'defer';
  pid: string;
  trigger: string;
  load: string;
  placeholder?: string;
  when?: string;
  priority?: string;
  timeout?: number;
}
export interface ErrorDesc {
  t: 'error';
  pid: string;
  expr: string;
}
export interface ProjDesc {
  t: 'proj';
  pid: string;
  name: string;
  fallback?: Factory;
  /** A later slot of `name` in its template: shows only its fallback, at `slot-dup:${pid}`. */
  dup?: true;
}
export interface IfDesc {
  t: 'if';
  pid: string;
  branches: { expr?: string; factory: Factory }[];
}
export interface ForDesc {
  t: 'for';
  pid: string;
  item: string;
  index?: string;
  expr: string;
  trackBy?: string;
  /** The `@for` element's tag, for diagnostics. */
  tag?: string;
  factory: Factory;
}
export interface SwitchDesc {
  t: 'switch';
  pid: string;
  expr: string;
  cases: { val?: string; factory: Factory }[];
}

export type Desc =
  | EventDesc
  | InterpDesc
  | ClassDesc
  | ClassesDesc
  | StyleDesc
  | BoundDesc
  | RefDesc
  | BindDesc
  | CompDesc
  | DeferDesc
  | ErrorDesc
  | ProjDesc
  | IfDesc
  | ForDesc
  | SwitchDesc;
