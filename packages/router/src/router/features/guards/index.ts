/** @codex
{
  "id": "pithy.router.guards",
  "title": "Route Guards and Redirects with Zero-Flash Navigation",
  "category": "runtime"
}
*/

import type {
  NavigationId,
  GuardContext,
  SyncGuardResult,
  GuardResult,
  GuardFunction,
  GuardExecutionResult,
} from '../../core/types';
import { GuardExecution, abortRemainingGuards } from './engine';

// Re-export types from core for convenience
export type {
  GuardContext,
  SyncGuardResult,
  GuardResult,
  GuardFunction,
  GuardExecutionResult,
};

/** @codexApi {"parent":"pithy.router.guards","name":"RedirectConfig","stability":"stable","signature":"interface RedirectConfig","description":"Redirect configuration for guard results with optional history replacement"} */
/**
 * Redirect configuration for guard results
 * Allows guards to redirect navigation with optional history replacement
 */
export interface RedirectConfig {
  /** Target path to redirect to */
  redirect: string;
  /** Whether to replace current history entry */
  replace?: boolean;
}

/** @codexApi {"parent":"pithy.router.guards","name":"GuardManager","stability":"stable","signature":"class GuardManager","description":"Manages route guards with zero-flash navigation and cancellation"} */
/**
 * Guard manager for handling route guards with zero-flash navigation
 * Implements guards/redirects pre-commit from architectural improvements
 */
export class GuardManager {
  private activeGuardSets = new Map<NavigationId, GuardExecution[]>();

  /** @codexApi {"parent":"pithy.router.guards","name":"executeGuards","stability":"stable","signature":"(guards: GuardFunction[], context: GuardContext) => Promise<GuardExecutionResult>","description":"Execute guards in parallel with proper cancellation support"} */
  /**
   * Execute guards for a navigation with parallel evaluation and proper cancellation
   */
  public async executeGuards(
    guards: GuardFunction[],
    context: GuardContext
  ): Promise<GuardExecutionResult> {
    if (guards.length === 0) {
      return { allowed: true };
    }

    const { navId } = context;

    // Cancel any existing guards for this navigation
    this.cancelGuards(navId);

    // Create guard executions with individual cancellation support
    const guardExecutions = guards.map(
      (guard, index) => new GuardExecution(guard, context, index)
    );

    this.activeGuardSets.set(navId, guardExecutions);

    try {
      // Execute all guards in parallel
      const guardPromises = guardExecutions.map(execution =>
        execution.getPromise()
      );
      const results = await Promise.all(guardPromises);

      // Process results in order - first failure wins
      for (let i = 0; i < results.length; i++) {
        const guardResult = results[i];
        if (!guardResult) continue;

        const { result, error } = guardResult;

        if (error) {
          // Abort remaining guards and return error
          abortRemainingGuards(guardExecutions, i + 1);
          return { allowed: false, error };
        }

        // Check if navigation was aborted
        if (context.signal.aborted) {
          return { allowed: false };
        }

        // Process guard result
        if (result === false) {
          // Guard denied navigation - abort remaining guards
          abortRemainingGuards(guardExecutions, i + 1);
          return { allowed: false };
        }

        if (typeof result === 'string') {
          // Guard returned redirect path - abort remaining guards
          abortRemainingGuards(guardExecutions, i + 1);
          return {
            allowed: false,
            redirect: { redirect: result, replace: false },
          };
        }

        if (typeof result === 'object' && result.redirect) {
          // Guard returned redirect config - abort remaining guards
          abortRemainingGuards(guardExecutions, i + 1);
          return {
            allowed: false,
            redirect: result,
          };
        }

        // Guard allowed (result === true), continue to next guard
      }

      // All guards allowed navigation
      return { allowed: true };
    } finally {
      // Clean up active guards
      this.activeGuardSets.delete(navId);
    }
  }

  /** @codexApi {"parent":"pithy.router.guards","name":"cancelGuards","stability":"stable","signature":"(navId: NavigationId) => void","description":"Cancel all active guards for a navigation"} */
  /**
   * Cancel all guards for a navigation
   */
  public cancelGuards(navId: NavigationId): void {
    const guardExecutions = this.activeGuardSets.get(navId);
    if (guardExecutions) {
      guardExecutions.forEach(execution => execution.abort());
      this.activeGuardSets.delete(navId);
    }
  }
}

/** @codexApi {"parent":"pithy.router.guards","name":"AuthProvider","stability":"stable","signature":"interface AuthProvider","description":"Authentication provider interface for user state and permissions"} */
/**
 * Authentication provider interface - implement this in your app
 * Provides user authentication state and permissions for guard evaluation
 */
export interface AuthProvider {
  /** Check if user is currently authenticated */
  isAuthenticated(): Promise<boolean> | boolean;
  /** Get current user's role */
  getUserRole(): Promise<string | null> | string | null;
  /** Get current user's permissions */
  getUserPermissions(): Promise<string[]> | string[];
}
