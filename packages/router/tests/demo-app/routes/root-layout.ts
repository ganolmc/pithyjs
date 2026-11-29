/**
 * Root layout component
 * Provides navigation and outlet for child routes
 */

export function RootLayout() {
  const nav = document.createElement('nav');
  nav.setAttribute('data-testid', 'root-nav');
  nav.innerHTML = `
    <ul>
      <li><a href="/" data-router-link>Home</a></li>
      <li><a href="/dashboard" data-router-link>Dashboard</a></li>
      <li><a href="/products" data-router-link>Products</a></li>
      <li><a href="/login" data-router-link>Login</a></li>
      <li><button id="logout-btn">Logout</button></li>
    </ul>
  `;

  const content = document.createElement('div');
  content.setAttribute('data-testid', 'root-content');

  // Outlet for child routes
  const outlet = document.createElement('div');
  outlet.setAttribute('data-router-outlet', 'true');
  outlet.setAttribute('data-testid', 'root-outlet');

  content.appendChild(outlet);

  const container = document.createElement('div');
  container.setAttribute('data-testid', 'root-layout');
  container.appendChild(nav);
  container.appendChild(content);

  return { el: container, destroy: undefined };
}
