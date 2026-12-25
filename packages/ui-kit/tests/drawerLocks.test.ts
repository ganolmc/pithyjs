// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { FocusTrap } from '@pithyjs/core';
import {
  __resetDrawerLocksForTest,
  acquireScrollLock,
  isScrollLocked,
  releaseScrollLock,
} from '../src/shared/drawerLocks';

const overflow = () => document.body.style.overflow;

describe('drawer scroll lock', () => {
  afterEach(() => {
    __resetDrawerLocksForTest();
    document.body.style.overflow = '';
  });

  it.each(['drawer', 'dialog'])(
    'restores the page once a drawer and its dialog are gone, %s first',
    first => {
      document.body.style.overflow = 'clip';
      const trap = new FocusTrap(document.createElement('div'));
      acquireScrollLock();
      trap.activate();
      const close = [releaseScrollLock, () => trap.destroy()];
      if (first === 'dialog') close.reverse();
      close[0]();
      expect(overflow()).toBe('hidden');
      close[1]();
      expect(overflow()).toBe('clip');
    }
  );

  it('counts drawers only, and ignores a release too many', () => {
    const trap = new FocusTrap(document.createElement('div'));
    trap.activate();
    expect(isScrollLocked()).toBe(false);
    releaseScrollLock();
    expect(overflow()).toBe('hidden');
    trap.destroy();
    expect(overflow()).toBe('');
  });
});
