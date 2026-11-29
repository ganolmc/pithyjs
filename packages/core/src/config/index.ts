/** @codex
{
  "id": "pithy.config.system",
  "title": "Framework Configuration System", 
  "category": "runtime"
}
*/

export interface PithyConfig {
  /**
   * Enable visual highlighting of DOM updates in development mode.
   * NOTE: Only works with span-wrapped interpolations (textInterpolationMode: 'span' or 'auto').
   * Text nodes cannot be styled, so no visual feedback in 'text-node' mode.
   * @default true
   */
  devHighlightDomUpdates?: boolean;

  /** Color for update highlights @default 'rgba(11, 205, 118, 0.8)' */
  highlightColor?: string;

  /** Duration of highlight animation in seconds @default 0.3 */
  highlightDuration?: number;

  /**
   * Automatically wrap signal expressions in <span> for visual feedback.
   * Only applies when textInterpolationMode is 'auto'.
   * @default false
   */
  autoWrapSignals?: boolean;

  /**
   * How to render text interpolations:
   * - 'text-node': Maximum performance, bare text nodes (no visual feedback)
   * - 'span': Wrapped in spans, visual feedback enabled (extra DOM nodes)
   * - 'auto': Smart mode - respects autoWrapSignals setting
   * @default 'text-node'
   */
  textInterpolationMode?: 'text-node' | 'span' | 'auto';
}

/** @codexApi {"parent":"pithy.config.system","name":"defaultConfig","stability":"stable","signature":"PithyConfig"} */
export const defaultConfig: PithyConfig = {
  devHighlightDomUpdates: true,
  highlightColor: 'rgba(11, 205, 118, 0.8)',
  highlightDuration: 0.3,
  autoWrapSignals: false, // Keep false for maximum performance (text nodes only)
  textInterpolationMode: 'text-node', // Use text nodes with comment anchors (Solid.js approach) for best performance
};
