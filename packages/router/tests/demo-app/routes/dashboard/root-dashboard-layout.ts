/**
 * Combined Root + Dashboard layout
 * Wraps dashboard layout inside root layout for proper nesting
 */

import { RootLayout } from '../root-layout.js';
import { DashboardLayout } from './layout.js';

export function RootDashboardLayout() {
  // Create root layout
  const rootLayout = RootLayout();
  const rootEl = rootLayout.el;

  // Find the root outlet
  const rootOutlet = rootEl.querySelector('[data-router-outlet]');

  if (!rootOutlet) {
    throw new Error('Root layout must have an outlet');
  }

  // Create dashboard layout and mount it in the root outlet
  const dashboardLayout = DashboardLayout();
  rootOutlet.appendChild(dashboardLayout.el);

  return {
    el: rootEl,
    destroy: undefined,
  };
}
