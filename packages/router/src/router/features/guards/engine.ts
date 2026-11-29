/** @codex
{
  "id": "pithy.router.guards.engine",
  "title": "Pure Guard Execution Engine",
  "category": "runtime"
}
*/

import type { GuardContext, GuardFunction, SyncGuardResult } from './index';
import { combineAbortSignals } from '../../core/utils';

/** @codexApi {"parent":"pithy.router.guards.engine","name":"GuardExecution","stability":"stable","signature":"class GuardExecution"} */
/**
 * Individual guard execution wrapper with cancellation support
 * Pure execution logic extracted from GuardManager
 */
export class GuardExecution {
  private abortController: AbortController;
  private promise: Promise<{ result: SyncGuardResult; error: Error | null }>;

  constructor(guard: GuardFunction, context: GuardContext, index: number) {
    this.abortController = new AbortController();

    // Chain the parent signal with our own
    const combinedSignal = combineAbortSignals([
      context.signal,
      this.abortController.signal,
    ]);

    this.promise = this.executeGuard(
      guard,
      { ...context, signal: combinedSignal },
      index
    );
  }

  /**
   * Execute a single guard and handle errors
   */
  private async executeGuard(
    guard: GuardFunction,
    context: GuardContext,
    index: number
  ): Promise<{ result: SyncGuardResult; error: Error | null }> {
    try {
      const result = await Promise.resolve(guard(context));
      return { result, error: null };
    } catch (error) {
      return {
        result: false,
        error:
          error instanceof Error
            ? error
            : new Error(`Guard ${index} failed: ${String(error)}`),
      };
    }
  }

  /**
   * Abort this guard execution
   */
  public abort(): void {
    this.abortController.abort();
  }

  /**
   * Get the promise for this guard execution
   */
  public getPromise(): Promise<{
    result: SyncGuardResult;
    error: Error | null;
  }> {
    return this.promise;
  }
}

/** @codexApi {"parent":"pithy.router.guards.engine","name":"abortRemainingGuards","stability":"stable","signature":"(guardExecutions: GuardExecution[], startIndex: number) => void"} */
/**
 * Abort remaining guards after first failure
 * Pure function for guard cancellation logic
 */
export function abortRemainingGuards(
  guardExecutions: GuardExecution[],
  startIndex: number
): void {
  for (let i = startIndex; i < guardExecutions.length; i++) {
    const execution = guardExecutions[i];
    if (execution) {
      execution.abort();
    }
  }
}
