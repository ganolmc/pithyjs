/**
 * Dashboard loading component
 * Shows replace loading UI (atomically swaps content)
 */

export function DashboardLoading() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'dashboard-loading');
  div.setAttribute('data-loading-policy', 'replace');

  div.innerHTML = `
    <div class="loading-container replace-loading">
      <div class="spinner" data-testid="loading-spinner"></div>
      <p>Loading dashboard data...</p>
    </div>
  `;

  return { el: div, destroy: undefined };
}
