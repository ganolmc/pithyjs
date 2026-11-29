/** @codex
{
  "id": "pithy.router.core.history",
  "title": "Browser History Interaction",
  "category": "runtime"
}
*/

import { selectorFor } from './utils';
import { SCROLL_FOCUS_DEFAULTS } from './constants';
import type { HistoryAdapter, ScrollPositionData } from './types';

/** @codexApi {"parent":"pithy.router.core.history","name":"HistoryManager","stability":"stable","signature":"class HistoryManager","description":"Centralizes browser history state, scroll restoration, and popstate handling"} */
/**
 * HistoryManager handles all browser history API interactions
 * Centralizes history state management, scroll restoration, and popstate handling
 * Uses HistoryAdapter for environment-agnostic history operations (enables SSR)
 */
export class HistoryManager {
  private lastCommittedUrl: string;
  private adapter: HistoryAdapter;
  private committedState: unknown;
  private committedSeq = 0;
  private writeSeq = 0;
  private settled = false;
  private scrollTimer: ReturnType<typeof setTimeout> | null = null;
  private stopScrollTracking: (() => void) | null = null;
  private droppedAtSeq: number | null = null;
  private pushedSeq = 0;
  private scrollSaves: number[] = [];

  constructor(adapter: HistoryAdapter) {
    this.adapter = adapter;
    const location = adapter.getLocation();
    this.lastCommittedUrl = location.path + location.search + location.hash;
    this.committedState =
      typeof window !== 'undefined' ? window.history?.state : undefined;
  }

  /**
   * Get the last committed URL (for snap-back on guard denial)
   * @returns Last committed URL string
   */
  public getLastCommittedUrl(): string {
    return this.lastCommittedUrl;
  }

  /**
   * Push a new history entry
   * @param state - State object to associate with the entry
   * @param url - URL for the new entry
   */
  public push(state: unknown, url: string): void {
    this.adapter.push(url, state);
    this.pushedSeq = ++this.writeSeq;
  }

  /**
   * Replace the current history entry
   * @param state - State object to associate with the entry
   * @param url - URL for the replacement entry
   */
  public replace(state: unknown, url: string): void {
    this.adapter.replace(url, state);
    this.pushedSeq = ++this.writeSeq;
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"recordPop","stability":"internal","signature":"recordPop(): void"} */
  public recordPop(): void {
    this.writeSeq++;
    // A write the router made belongs to the entry the browser just left.
    this.pushedSeq = 0;
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"entrySeq","stability":"internal","signature":"entrySeq(): number"} */
  public entrySeq(): number {
    return this.writeSeq;
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"commitUrl","stability":"internal","signature":"commitUrl(url: string, state: unknown, seq: number): boolean"} */
  /**
   * Record the entry whose page the router is committing to the screen
   * @param url - URL of that entry
   * @param state - `history.state` of that entry
   * @param seq - `entrySeq()` when that entry was written or popped
   * @returns false when a newer entry was already committed
   */
  public commitUrl(url: string, state: unknown, seq: number): boolean {
    if (seq < this.committedSeq) return false;
    this.lastCommittedUrl = url;
    this.committedState = state;
    this.committedSeq = seq;
    return true;
  }

  /**
   * Snap back to the last committed URL (used when guards block navigation)
   */
  public snapBack(): void {
    if (this.writeSeq === this.committedSeq) {
      if (typeof window !== 'undefined' && window.history) {
        this.adapter.replace(this.lastCommittedUrl, window.history.state);
      }
      return;
    }
    this.adapter.replace(this.lastCommittedUrl, this.committedState);
    this.committedSeq = ++this.writeSeq;
    // The entry now holds the page on screen, so a save dropped for it stands.
    if (this.droppedAtSeq !== null) this.droppedAtSeq = this.writeSeq;
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"hasPendingEntry","stability":"internal","signature":"hasPendingEntry(): boolean"} */
  /** The router pushed or replaced an entry since the page on screen committed. */
  public hasPendingEntry(): boolean {
    return this.pushedSeq > this.committedSeq;
  }

  /**
   * Go back in history (delegates to adapter)
   */
  public back(): void {
    this.adapter.back();
  }

  /**
   * Go forward in history (delegates to adapter)
   */
  public forward(): void {
    this.adapter.forward();
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"trackScroll","stability":"internal","signature":"trackScroll(): void"} */
  /**
   * Keep the shown entry's scroll position in its `history.state` while no
   * navigation runs, so leaving it with Back or Forward finds it recorded.
   */
  public trackScroll(): void {
    if (typeof document === 'undefined' || this.stopScrollTracking) return;
    const onScroll = (event: Event) => {
      if (!this.settled || !isRememberedScroller(event.target)) return;
      this.scheduleScrollSave();
    };
    const options = { capture: true, passive: true };
    document.addEventListener('scroll', onScroll, options);
    this.stopScrollTracking = () =>
      document.removeEventListener('scroll', onScroll, options);
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"untrackScroll","stability":"internal","signature":"untrackScroll(): void"} */
  public untrackScroll(): void {
    this.unsettle();
    this.droppedAtSeq = null;
    this.stopScrollTracking?.();
    this.stopScrollTracking = null;
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"unsettle","stability":"internal","signature":"unsettle(): void"} */
  /**
   * Stop recording scroll: a navigation is changing the entry or the page.
   * A pending save is dropped, because on popstate the entry it would write
   * to is already the incoming one.
   */
  public unsettle(): void {
    this.settled = false;
    if (this.scrollTimer !== null && this.droppedAtSeq === null) {
      this.droppedAtSeq = this.writeSeq;
    }
    this.cancelScrollSave();
  }

  /** @codexApi {"parent":"pithy.router.core.history","name":"settle","stability":"internal","signature":"settle(): void"} */
  /**
   * Resume recording. A save dropped by a navigation that left the same entry
   * on screen (denied, or no route) is scheduled again.
   */
  public settle(): void {
    this.settled = true;
    const dropped = this.droppedAtSeq;
    this.droppedAtSeq = null;
    // An entry never scrolled has no position, and Back or Forward onto it
    // would keep whatever offset the page it leaves had.
    const unrecorded =
      this.stopScrollTracking !== null &&
      !(window.history.state as { __scroll?: unknown } | null)?.__scroll;
    if ((dropped !== null && dropped === this.writeSeq) || unrecorded) {
      this.scheduleScrollSave();
    }
  }

  private scheduleScrollSave(): void {
    this.cancelScrollSave();
    const { SCROLL_SAVE_DELAY, SCROLL_SAVE_WINDOW, SCROLL_SAVE_LIMIT } =
      SCROLL_FOCUS_DEFAULTS;
    const now = Date.now();
    this.scrollSaves = this.scrollSaves.filter(
      t => now - t < SCROLL_SAVE_WINDOW
    );
    const oldest = this.scrollSaves[0];
    const delay =
      this.scrollSaves.length < SCROLL_SAVE_LIMIT || oldest === undefined
        ? SCROLL_SAVE_DELAY
        : Math.max(SCROLL_SAVE_DELAY, oldest + SCROLL_SAVE_WINDOW - now);
    this.scrollTimer = setTimeout(() => {
      this.scrollTimer = null;
      if (this.scrollMatchesState()) return;
      this.scrollSaves.push(Date.now());
      try {
        this.saveScrollPosition();
      } catch (error) {
        if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) {
          console.warn('[Router] Could not record the scroll position:', error);
        }
      }
    }, delay);
  }

  private cancelScrollSave(): void {
    if (this.scrollTimer === null) return;
    clearTimeout(this.scrollTimer);
    this.scrollTimer = null;
  }

  private scrollMatchesState(): boolean {
    const saved = (window.history.state as { __scroll?: ScrollPositionData })
      ?.__scroll;
    if (!saved) return false;
    const now = readScrollPosition();
    return (
      saved.window?.x === now.window.x &&
      saved.window?.y === now.window.y &&
      JSON.stringify(saved.containers ?? []) === JSON.stringify(now.containers)
    );
  }

  /**
   * Save current scroll position to history.state before navigation
   * This captures window scroll and any scrollable containers marked with [data-remember-scroll]
   */
  public saveScrollPosition(): void {
    // Only save scroll in browser environment
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    // Merging `__scroll` copies the state into a plain object, which would
    // lose a Map, a Date, an array or any other value the app stored.
    if (!holdsScroll(window.history.state)) return;

    this.adapter.saveScrollPosition({
      ...readScrollPosition(),
      ts: Date.now(),
    });
    if (this.writeSeq === this.committedSeq && typeof window !== 'undefined') {
      this.committedState = window.history.state;
    }
  }
}

function readScrollPosition(): Omit<ScrollPositionData, 'ts'> {
  return {
    window: { x: window.scrollX, y: window.scrollY },
    containers: Array.from(
      document.querySelectorAll<HTMLElement>('[data-remember-scroll]')
    ).map(el => ({
      sel: selectorFor(el),
      x: el.scrollLeft,
      y: el.scrollTop,
    })),
  };
}

function isRememberedScroller(target: EventTarget | null): boolean {
  if (target === document || target === window) return true;
  return target instanceof Element && target.matches('[data-remember-scroll]');
}

function holdsScroll(state: unknown): boolean {
  if (state === null || state === undefined) return true;
  if (typeof state !== 'object') return false;
  const proto: unknown = Object.getPrototypeOf(state);
  return proto === Object.prototype || proto === null;
}
