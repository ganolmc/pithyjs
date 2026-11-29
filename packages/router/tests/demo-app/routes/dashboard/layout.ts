/**
 * Dashboard layout component
 * Nested layout for dashboard section
 */

export function DashboardLayout() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'dashboard-layout');

  const nav = document.createElement('nav');
  nav.setAttribute('data-testid', 'dashboard-nav');
  nav.innerHTML = `
    <ul>
      <li><a href="/dashboard" data-router-link>Overview</a></li>
      <li><a href="/dashboard/profile" data-router-link>Profile</a></li>
      <li><a href="/dashboard/settings" data-router-link>Settings</a></li>
    </ul>
  `;

  const content = document.createElement('div');
  content.setAttribute('data-testid', 'dashboard-content');

  // Outlet for child routes
  const outlet = document.createElement('div');
  outlet.setAttribute('data-router-outlet', 'true');
  outlet.setAttribute('data-testid', 'dashboard-outlet');

  content.appendChild(outlet);

  div.appendChild(nav);
  div.appendChild(content);

  return { el: div, destroy: undefined };
}
