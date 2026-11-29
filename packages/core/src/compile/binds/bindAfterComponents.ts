import { bindDefaultTwoWay } from './bindDefaultTwoWay';
import { bindTextInterpolations } from './bindTextInterpolations';
import { bindEventHandlers } from './bindEventHandlers';
import { bindClassDirectives } from './bindClassDirectives';
import { bindBoundAttributes } from './bindBoundAttributes';
import { executeCustomDirectiveBinders } from './directiveRegistry';
import { bindDeferDirectives } from './bindDeferDirectives';

/** The passes after components: what a component's forwarded directives need. */
/** @codexApi {"parent":"pithy.runtime.renderer","name":"bindAfterComponents","stability":"internal","signature":"(fragment: DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindAfterComponents(
  fragment: DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  // two-way model bindings for native controls at this level
  bindDefaultTwoWay(fragment, context, disposers);

  // text interpolations — our binder already skips nested loops & component roots
  bindTextInterpolations(fragment, context, disposers);

  // events (idempotent; supports modifiers; nearest ctx; $event/$el)
  bindEventHandlers(fragment, context, disposers);

  // classes and style properties
  bindClassDirectives(fragment, context, disposers);

  // bound attributes
  bindBoundAttributes(fragment, context, disposers);

  // custom directives — allows external packages (router, etc.) to register binders
  executeCustomDirectiveBinders(fragment, context, disposers);

  // defer directives — lazy loading with @defer, @load, @placeholder
  bindDeferDirectives(fragment, context, disposers);
}
