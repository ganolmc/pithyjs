/**
 * Authentication guard for protected routes
 */

import { GuardContext } from '@pithyjs/router/index.js';
import { isAuthenticated } from '../auth-service.js';

export async function authGuard(ctx: GuardContext): Promise<boolean | string> {
  // Check if user is authenticated
  if (!isAuthenticated()) {
    console.log('[authGuard] User not authenticated, redirecting to /login');
    // Redirect to login with returnUrl
    return `/login?returnUrl=${encodeURIComponent(ctx.path)}`;
  }

  return true;
}
