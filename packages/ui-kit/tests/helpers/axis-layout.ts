/**
 * The one piece of layout `chart/axis.ts` reads, modelled for jsdom, which
 * has none.
 *
 * - An element has a box (`getClientRects()`) when it is connected and no
 *   ancestor is `hidden`, as in a browser.
 * - While its row is `data-measuring`, a label's COMPUTED width is its text's
 *   width (`textWidth`, 70px by default), and `auto` without a box.
 *
 * Install in a `beforeEach`; `restore()` in the matching `afterEach`.
 */

export interface AxisLayout {
  /** How many label widths the axis has read since install. */
  readonly reads: number;
  /** Replace the text-width model, e.g. to give one label zero width. */
  textWidth: (text: string) => number;
  restore(): void;
}

export function installAxisLayout(): AxisLayout {
  const realClientRects = Element.prototype.getClientRects;
  const realComputed = window.getComputedStyle;
  const boxed = (el: Element): boolean =>
    el.isConnected && !el.closest('[hidden]');

  const layout = {
    reads: 0,
    textWidth: (_text: string): number => 70,
    restore: () => {
      Element.prototype.getClientRects = realClientRects;
      window.getComputedStyle = realComputed;
    },
  };

  Element.prototype.getClientRects = function (this: Element) {
    return (boxed(this) ? [{}] : []) as unknown as DOMRectList;
  };
  window.getComputedStyle = function (el: Element, pseudo?: string | null) {
    const measuring =
      el.classList.contains('ui-chart-axis-label') &&
      el.closest('.ui-chart-axis')?.hasAttribute('data-measuring');
    if (!measuring) return realComputed.call(window, el, pseudo);
    layout.reads += 1;
    const width = boxed(el)
      ? `${layout.textWidth(el.textContent ?? '')}px`
      : 'auto';
    return {
      width,
      boxSizing: 'content-box',
      paddingInlineStart: '0px',
      paddingInlineEnd: '0px',
    } as CSSStyleDeclaration;
  } as typeof window.getComputedStyle;

  return layout;
}
