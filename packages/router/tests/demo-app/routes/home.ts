/**
 * Home page component
 */

export function HomePage() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'home-page');
  div.innerHTML = `
    <h1>Welcome to Demo App</h1>
    <p>This is a comprehensive demo application for router testing.</p>
    <ul>
      <li>5 nested routes with layouts</li>
      <li>Authentication guards</li>
      <li>Data loaders with caching</li>
      <li>Error boundaries</li>
      <li>Loading states (replace & overlay)</li>
    </ul>
  `;
  return { el: div, destroy: undefined };
}
