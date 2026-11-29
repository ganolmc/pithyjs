import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { flashUpdate } from '../src/compile/binds/bindTextInterpolations';
import { defaultConfig } from '../src/config';

const DURATION_MS = (defaultConfig.highlightDuration || 0.2) * 1000;
const FADE_DELAY_MS = 80;

describe('flashUpdate element highlighting', () => {
  let el: HTMLElement;
  let originalHighlight: boolean | undefined;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'],
    });
    originalHighlight = defaultConfig.devHighlightDomUpdates;
    defaultConfig.devHighlightDomUpdates = true;
    el = document.createElement('div');
    document.body.appendChild(el);
  });

  afterEach(() => {
    defaultConfig.devHighlightDomUpdates = originalHighlight;
    vi.useRealTimers();
  });

  it('applies the highlight and fully clears inline styles after the timeline', () => {
    flashUpdate(el);
    vi.advanceTimersByTime(16); // rAF: highlight applied

    expect(el.style.backgroundColor).not.toBe('');
    expect(el.style.transition).toContain('background-color');

    vi.advanceTimersByTime(FADE_DELAY_MS); // fade: background cleared, not pinned
    expect(el.style.backgroundColor).toBe('');

    vi.advanceTimersByTime(DURATION_MS); // clear: transition removed
    expect(el.style.transition).toBe('');
  });

  it('restores author inline transition and background-color after the timeline', () => {
    el.style.transition = 'opacity 1s';
    el.style.backgroundColor = 'red';

    flashUpdate(el);
    vi.advanceTimersByTime(16);
    expect(el.style.transition).toContain('background-color');

    vi.advanceTimersByTime(FADE_DELAY_MS);
    expect(el.style.backgroundColor).toBe('red');

    vi.advanceTimersByTime(DURATION_MS);
    expect(el.style.transition).toBe('opacity 1s');
  });

  it('restores the author values when a re-flash lands mid-highlight', () => {
    el.style.backgroundColor = 'red';

    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS - 10);
    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS + DURATION_MS);

    expect(el.style.backgroundColor).toBe('red');
    expect(el.style.transition).toBe('');
  });

  it('keeps a background-color written while the highlight is on', () => {
    el.style.backgroundColor = 'red';

    flashUpdate(el);
    vi.advanceTimersByTime(16);
    el.style.backgroundColor = 'blue';

    vi.advanceTimersByTime(FADE_DELAY_MS + DURATION_MS);
    expect(el.style.backgroundColor).toBe('blue');
    expect(el.style.transition).toBe('');
  });

  it('keeps a transition written while the highlight is on', () => {
    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS);
    el.style.transition = 'opacity 1s';

    vi.advanceTimersByTime(DURATION_MS);
    expect(el.style.transition).toBe('opacity 1s');
  });

  it('restores a background-color written between two overlapping flashes', () => {
    el.style.backgroundColor = 'red';

    flashUpdate(el);
    vi.advanceTimersByTime(16 + 10);
    el.style.backgroundColor = 'blue';
    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS + DURATION_MS);

    expect(el.style.backgroundColor).toBe('blue');
  });

  it("a re-flash cancels the previous flash's pending timers", () => {
    flashUpdate(el);
    vi.advanceTimersByTime(16); // first flash applied; fade timer pending

    // Re-flash inside the first flash's fade window
    vi.advanceTimersByTime(FADE_DELAY_MS - 10);
    flashUpdate(el);
    vi.advanceTimersByTime(16); // second flash applied; first fade cancelled

    // Past the first flash's original fade deadline — highlight must survive,
    // because the second flash owns the element now
    vi.advanceTimersByTime(20);
    expect(el.style.backgroundColor).not.toBe('');

    // Second flash's own timeline still completes normally
    vi.advanceTimersByTime(FADE_DELAY_MS + DURATION_MS);
    expect(el.style.backgroundColor).toBe('');
    expect(el.style.transition).toBe('');
  });

  it('re-flash during the clear window keeps the new transition intact', () => {
    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS); // background cleared, clear timer pending

    flashUpdate(el);
    vi.advanceTimersByTime(16); // re-flash applied; pending clear cancelled

    // Past the first flash's clear deadline — transition must survive
    vi.advanceTimersByTime(DURATION_MS);
    expect(el.style.transition).toContain('background-color');
  });

  it('does nothing when devHighlightDomUpdates is off', () => {
    defaultConfig.devHighlightDomUpdates = false;
    flashUpdate(el);
    vi.advanceTimersByTime(16 + FADE_DELAY_MS + DURATION_MS);
    expect(el.style.backgroundColor).toBe('');
    expect(el.style.transition).toBe('');
  });

  it('does nothing outside DEV, whatever the config says', () => {
    vi.stubEnv('DEV', false);
    try {
      flashUpdate(el);
      vi.advanceTimersByTime(16);
      expect(el.style.backgroundColor).toBe('');
      expect(el.style.transition).toBe('');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
