/** @codex
{
  "id": "pithy.router.integration.history-adapter",
  "title": "Browser History Adapter",
  "category": "runtime"
}
*/

import type { HistoryAdapter, ScrollPositionData } from '../core/types';

/** @codexApi {"parent":"pithy.router.integration.history-adapter","name":"BrowserHistoryAdapter","stability":"stable","signature":"class BrowserHistoryAdapter implements HistoryAdapter","description":"Default history adapter using the window.history API"} */
/**
 * Browser history adapter - default implementation using window.history API
 * Provides clean abstraction over browser history for testing and alternative implementations
 */
export class BrowserHistoryAdapter implements HistoryAdapter {
  /**
   * Push a new URL to browser history
   */
  public push(url: string, state?: unknown): void {
    window.history.pushState(state, '', url);
  }

  /**
   * Replace current history entry
   */
  public replace(url: string, state?: unknown): void {
    window.history.replaceState(state, '', url);
  }

  /**
   * Subscribe to popstate events (back/forward navigation)
   * Returns unsubscribe function
   */
  public onPop(callback: (url: string, state?: unknown) => void): () => void {
    const handler = (event: PopStateEvent) => {
      const url =
        window.location.pathname +
        window.location.search +
        window.location.hash;
      callback(url, event.state);
    };

    window.addEventListener('popstate', handler);

    // Return unsubscribe function
    return () => {
      window.removeEventListener('popstate', handler);
    };
  }

  /**
   * Get current location from browser
   */
  public getLocation(): { path: string; hash: string; search: string } {
    return {
      path: window.location.pathname,
      hash: window.location.hash,
      search: window.location.search,
    };
  }

  /**
   * Save scroll position to current history state
   * This captures window scroll and scrollable containers
   */
  public saveScrollPosition(data: ScrollPositionData): void {
    const currentState = window.history.state ?? {};
    window.history.replaceState(
      {
        ...currentState,
        __scroll: data,
      },
      ''
    );
  }

  /**
   * Go back in browser history
   */
  public back(): void {
    window.history.back();
  }

  /**
   * Go forward in browser history
   */
  public forward(): void {
    window.history.forward();
  }
}

/** @codexApi {"parent":"pithy.router.integration.history-adapter","name":"MemoryHistoryAdapter","stability":"stable","signature":"class MemoryHistoryAdapter implements HistoryAdapter","description":"In-memory history adapter for testing without DOM"} */
/**
 * Memory history adapter for testing (no DOM dependencies)
 */
export class MemoryHistoryAdapter implements HistoryAdapter {
  private stack: Array<{ url: string; state?: unknown }> = [];
  private currentIndex = -1;
  private listeners: Array<(url: string, state?: unknown) => void> = [];

  constructor(initialUrl = '/') {
    this.stack.push({ url: initialUrl });
    this.currentIndex = 0;
  }

  public push(url: string, state?: unknown): void {
    // Remove any forward history
    this.stack = this.stack.slice(0, this.currentIndex + 1);
    this.stack.push({ url, state });
    this.currentIndex++;
  }

  public replace(url: string, state?: unknown): void {
    this.stack[this.currentIndex] = { url, state };
  }

  public onPop(callback: (url: string, state?: unknown) => void): () => void {
    this.listeners.push(callback);
    return () => {
      const index = this.listeners.indexOf(callback);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  public getLocation(): { path: string; hash: string; search: string } {
    const current = this.stack[this.currentIndex];
    if (!current) {
      return { path: '/', hash: '', search: '' };
    }

    const url = new URL(current.url, 'http://localhost');
    return {
      path: url.pathname,
      hash: url.hash,
      search: url.search,
    };
  }

  public saveScrollPosition(data: ScrollPositionData): void {
    const current = this.stack[this.currentIndex];
    if (current) {
      const prevState =
        typeof current.state === 'object' && current.state !== null
          ? current.state
          : {};
      current.state = {
        ...prevState,
        __scroll: data,
      };
    }
  }

  // Test utilities
  public back(): void {
    if (this.currentIndex > 0) {
      this.currentIndex--;
      const current = this.stack[this.currentIndex];
      if (current) {
        this.listeners.forEach(cb => cb(current.url, current.state));
      }
    }
  }

  public forward(): void {
    if (this.currentIndex < this.stack.length - 1) {
      this.currentIndex++;
      const current = this.stack[this.currentIndex];
      if (current) {
        this.listeners.forEach(cb => cb(current.url, current.state));
      }
    }
  }

  public getStack(): Array<{ url: string; state?: unknown }> {
    return [...this.stack];
  }

  public getCurrentIndex(): number {
    return this.currentIndex;
  }
}
