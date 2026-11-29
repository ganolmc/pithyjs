import { describe, expect, it } from 'vitest';
import { signal, effect } from '../src/signal';
import { expectCollected, expectRetained } from './harness';

/**
 * Every assertion in `retention.test.ts` is a claim that something became
 * unreachable, and the cheapest way for such a claim to be worthless is for the
 * harness to be unable to observe reachability at all — at which point the
 * whole layer passes green while measuring nothing. These specs are what stops
 * that: each one fails if the harness stops working.
 */
describe('the retention harness', () => {
  it('collects an object nothing refers to', async () => {
    await expectCollected(() => ({ target: {} }));
  });

  it('sees a held object as retained', async () => {
    await expectRetained(() => {
      const target = {};
      return { target, hold: target };
    });
  });

  it('fails rather than passing when the target is still reachable', async () => {
    await expect(
      expectCollected(() => {
        const target = {};
        return { target, hold: target };
      })
    ).rejects.toThrow(/still reachable/);
  });

  it('fails rather than passing when a pinned retention is collected', async () => {
    await expect(expectRetained(() => ({ target: {} }))).rejects.toThrow(
      /pins deliberate retention/
    );
  });

  it('sees a live subscription as retention', async () => {
    await expectRetained(() => {
      const source = signal(0);
      const target = {};

      effect(() => {
        source();
        void target;
      });

      return { target, hold: source };
    });
  });
});
