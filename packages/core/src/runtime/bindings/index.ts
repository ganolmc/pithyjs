export type {
  EventDesc,
  InterpDesc,
  ClassDesc,
  ClassesDesc,
  StyleDesc,
  BoundDesc,
  RefDesc,
  BindDesc,
  CompDesc,
  DeferDesc,
  ErrorDesc,
  ProjDesc,
  IfDesc,
  ForDesc,
  SwitchDesc,
  Desc,
} from './types';

export {
  buildPidMap,
  buildCommentMap,
  mergeContexts,
  nearestCtx,
} from './helpers';

export {
  applyRef,
  applyError,
  markBoundary,
  applyProjection,
  applyBind,
  applyInterpolation,
  markSkeletonText,
  applyEvent,
  applyClass,
  applyClasses,
  applyStyle,
  applyBound,
} from './applySimple';

export { applyComponent } from './applyComponent';

export { applyIf, applyFor, applySwitch } from './applyStructural';

export {
  applyDefer,
  applyServerPlaceholder,
  hasServerPlaceholder,
  wrapLiveSlots,
} from './applyDefer';
