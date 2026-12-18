import { bindComponentTags } from './bindComponentsTags';
import { bindAfterComponents } from './bindAfterComponents';
import { resolveAttributedCrashes } from '../ssrCrashes';

/**
 * The non-structural passes that follow content projection, in order. Each
 * consumes what it binds, so a second run over the same nodes binds nothing.
 */
/** @codexApi {"parent":"pithy.runtime.renderer","name":"bindAfterProjection","stability":"internal","signature":"(fragment: DocumentFragment, context: Record<string, unknown>, disposers: (() => void)[]) => void"} */
export function bindAfterProjection(
  fragment: DocumentFragment,
  context: Record<string, unknown>,
  disposers: (() => void)[]
): void {
  // components — materialize custom tags, including those in projected content
  bindComponentTags(fragment, context, disposers, true);
  resolveAttributedCrashes('render', fragment);
  bindAfterComponents(fragment, context, disposers);
}
