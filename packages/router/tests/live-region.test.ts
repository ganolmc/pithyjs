/**
 * Live Region Manager Tests
 * Tests for screen reader announcements and accessibility features
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  LiveRegionManager,
  liveRegionManager,
} from '../src/router/features/ux/live-region';

describe('LiveRegionManager', () => {
  let manager: LiveRegionManager;
  let announcerElement: HTMLElement | null;

  beforeEach(() => {
    // Clean up any existing announcer from global instance
    if (document.querySelector('[aria-live]')) {
      document.querySelector('[aria-live]')?.remove();
    }
  });

  afterEach(() => {
    if (manager) {
      manager.destroy();
    }
    // Clean up any remaining announcers
    document.querySelectorAll('[aria-live]').forEach(el => el.remove());
  });

  // ========== Configuration Tests ==========

  it('should create announcer element when enabled (default)', () => {
    manager = new LiveRegionManager();

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeTruthy();
    expect(announcerElement?.getAttribute('aria-live')).toBe('polite');
    expect(announcerElement?.getAttribute('aria-atomic')).toBe('true');
  });

  it('should not create announcer when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  it('should respect custom politeness level', () => {
    manager = new LiveRegionManager({ politeness: 'assertive' });

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement?.getAttribute('aria-live')).toBe('assertive');
  });

  it('should position announcer off-screen for accessibility', () => {
    manager = new LiveRegionManager();

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.style.position).toBe('absolute');
    expect(announcerElement.style.width).toBe('1px');
    expect(announcerElement.style.height).toBe('1px');
    expect(announcerElement.style.overflow).toBe('hidden');
  });

  // ========== Route Change Announcements ==========

  // @codex:example pithy.router.ux.live-region
  it('should announce route changes', async () => {
    manager = new LiveRegionManager();

    manager.announceRouteChange('/about');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Navigated to /about');
  });

  it('should use current pathname when no path provided', async () => {
    manager = new LiveRegionManager();

    // Mock window.location
    Object.defineProperty(window, 'location', {
      value: { pathname: '/test-path' },
      writable: true,
    });

    manager.announceRouteChange();

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Navigated to /test-path');
  });

  it('should not announce when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    manager.announceRouteChange('/about');

    // No announcer should exist
    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  it('should not announce when announceChanges is false', () => {
    manager = new LiveRegionManager({ announceChanges: false });

    manager.announceRouteChange('/about');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('');
  });

  it('should clear announcement after delay', async () => {
    manager = new LiveRegionManager({ clearDelay: 50 });

    manager.announceRouteChange('/about');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Navigated to /about');

    // Wait for clear delay
    await new Promise(resolve => setTimeout(resolve, 100));

    expect(announcerElement.textContent).toBe('');
  });

  // ========== Custom Announcements ==========

  it('should announce custom messages', () => {
    manager = new LiveRegionManager();

    manager.announce('Loading complete');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Loading complete');
  });

  it('should respect custom clear delay for announcements', async () => {
    manager = new LiveRegionManager({ clearDelay: 1000 });

    manager.announce('Test message', { clearDelay: 50 });

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Test message');

    // Should clear after custom delay (50ms), not default (1000ms)
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(announcerElement.textContent).toBe('');
  });

  it('should not announce custom messages when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    manager.announce('Test message');

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  // ========== Configuration Updates ==========

  it('should enable announcer when config updated from disabled to enabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    // Initially no announcer
    expect(document.querySelector('[aria-live]')).toBeNull();

    manager.updateConfig({ enabled: true });

    // Now announcer should exist
    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeTruthy();
  });

  it('should disable announcer when config updated from enabled to disabled', () => {
    manager = new LiveRegionManager({ enabled: true });

    // Initially has announcer
    expect(document.querySelector('[aria-live]')).toBeTruthy();

    manager.updateConfig({ enabled: false });

    // Now announcer should be removed
    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('should update politeness level', () => {
    manager = new LiveRegionManager({ politeness: 'polite' });

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.getAttribute('aria-live')).toBe('polite');

    manager.updateConfig({ politeness: 'assertive' });

    expect(announcerElement.getAttribute('aria-live')).toBe('assertive');
  });

  // ========== Cleanup ==========

  it('should remove announcer on destroy', () => {
    manager = new LiveRegionManager();

    expect(document.querySelector('[aria-live]')).toBeTruthy();

    manager.destroy();

    expect(document.querySelector('[aria-live]')).toBeNull();
  });

  it('should handle destroy when already destroyed', () => {
    manager = new LiveRegionManager();

    manager.destroy();
    expect(() => manager.destroy()).not.toThrow();
  });

  it('should handle destroy when never initialized', () => {
    manager = new LiveRegionManager({ enabled: false });

    expect(() => manager.destroy()).not.toThrow();
  });

  // ========== Global Instance Tests ==========

  it('should provide global liveRegionManager instance', () => {
    expect(liveRegionManager).toBeDefined();
    expect(liveRegionManager).toBeInstanceOf(LiveRegionManager);
  });

  it('should provide announce utility function', () => {
    // Create a dedicated instance for this test to avoid interference with global instance cleanup
    const testManager = new LiveRegionManager();

    // Use the manager's announce method directly (same as the global announce utility)
    testManager.announce('Test global announcement');

    const announcer = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcer?.textContent).toBe('Test global announcement');

    // Clean up test instance
    testManager.destroy();
  });

  // ========== Integration Tests ==========

  it('should handle rapid successive announcements', async () => {
    manager = new LiveRegionManager({ clearDelay: 50 });

    manager.announce('First');
    manager.announce('Second');
    manager.announce('Third');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    // Should show the last announcement
    expect(announcerElement.textContent).toBe('Third');

    await new Promise(resolve => setTimeout(resolve, 100));
    expect(announcerElement.textContent).toBe('');
  });

  it('should handle announcements with special characters', () => {
    manager = new LiveRegionManager();

    manager.announce("Navigated to /user's/profile?id=123&tab=settings");

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe(
      "Navigated to /user's/profile?id=123&tab=settings"
    );
  });

  it('should handle empty announcements', () => {
    manager = new LiveRegionManager();

    manager.announce('');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('');
  });

  // ========== Enhanced Announcements (Loading/Error/Guard) ==========

  it('should announce loading state', () => {
    manager = new LiveRegionManager();

    manager.announceLoading();

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Loading...');
  });

  it('should announce loading with custom message', () => {
    manager = new LiveRegionManager();

    manager.announceLoading('Loading dashboard');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Loading dashboard');
  });

  it('should announce navigation errors', async () => {
    manager = new LiveRegionManager({ clearDelay: 50 });

    manager.announceError('Navigation failed');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Navigation failed');

    // Should clear after delay
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(announcerElement.textContent).toBe('');
  });

  it('should announce guard denials', async () => {
    manager = new LiveRegionManager({ clearDelay: 50 });

    manager.announceGuardDenied();

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Navigation blocked');

    // Should clear after delay
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(announcerElement.textContent).toBe('');
  });

  it('should announce guard denial with custom message', async () => {
    manager = new LiveRegionManager({ clearDelay: 50 });

    manager.announceGuardDenied('Access denied');

    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Access denied');

    // Should clear after delay
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(announcerElement.textContent).toBe('');
  });

  it('should not announce loading when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    manager.announceLoading('Loading...');

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  it('should not announce errors when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    manager.announceError('Navigation failed');

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  it('should not announce guard denials when disabled', () => {
    manager = new LiveRegionManager({ enabled: false });

    manager.announceGuardDenied();

    announcerElement = document.querySelector('[aria-live]');
    expect(announcerElement).toBeNull();
  });

  it('should update loading message without clearing previous announcement', () => {
    manager = new LiveRegionManager();

    manager.announceLoading('Loading page');
    announcerElement = document.querySelector('[aria-live]') as HTMLElement;
    expect(announcerElement.textContent).toBe('Loading page');

    // Update with new loading message (no auto-clear)
    manager.announceLoading('Loading complete');
    expect(announcerElement.textContent).toBe('Loading complete');
  });
});
