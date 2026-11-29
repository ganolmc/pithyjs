/**
 * Dashboard overview page component
 * Shows stats loaded from dashboardLoader
 */

import type { DashboardData } from '../../loaders/dashboard-loader.js';

export function DashboardPage(props?: { loaderData?: DashboardData }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'dashboard-page');

  if (!props?.loaderData) {
    div.innerHTML = `<p>Loading dashboard data...</p>`;
    return { el: div, destroy: undefined };
  }

  const { stats, lastUpdated } = props.loaderData;

  div.innerHTML = `
    <h1>Dashboard Overview</h1>
    <div class="stats" data-testid="dashboard-stats">
      <div class="stat">
        <h3>Views</h3>
        <p data-testid="stat-views">${stats.views.toLocaleString()}</p>
      </div>
      <div class="stat">
        <h3>Users</h3>
        <p data-testid="stat-users">${stats.users.toLocaleString()}</p>
      </div>
      <div class="stat">
        <h3>Revenue</h3>
        <p data-testid="stat-revenue">$${stats.revenue.toLocaleString()}</p>
      </div>
    </div>
    <p class="last-updated" data-testid="last-updated">
      Last updated: ${new Date(lastUpdated).toLocaleString()}
    </p>
  `;

  return { el: div, destroy: undefined };
}
