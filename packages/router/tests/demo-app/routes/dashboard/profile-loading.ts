/**
 * Profile loading component
 * Shows overlay loading UI (shown on top of existing content)
 */

export function ProfileLoading() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'profile-loading');
  div.setAttribute('data-loading-policy', 'overlay');

  div.innerHTML = `
    <div class="loading-overlay">
      <div class="loading-content">
        <div class="spinner" data-testid="loading-spinner"></div>
        <p>Loading profile...</p>
      </div>
    </div>
  `;

  return { el: div, destroy: undefined };
}
