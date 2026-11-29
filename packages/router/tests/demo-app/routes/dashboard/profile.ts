/**
 * Dashboard profile page component
 * Shows user profile loaded from profileLoader with overlay loading
 */

import type { ProfileData } from '../../loaders/profile-loader.js';

export function ProfilePage(props?: { loaderData?: ProfileData }) {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'profile-page');

  if (!props?.loaderData) {
    div.innerHTML = `<p>Loading profile...</p>`;
    return div;
  }

  const { user, preferences } = props.loaderData;

  div.innerHTML = `
    <h1>Profile</h1>
    <div class="profile" data-testid="profile-data">
      <img src="${user.avatar}" alt="${user.name}" data-testid="profile-avatar" />
      <div>
        <h2 data-testid="profile-name">${user.name}</h2>
        <p data-testid="profile-email">${user.email}</p>
        <p data-testid="profile-bio">${user.bio}</p>
      </div>
    </div>
    <div class="preferences" data-testid="profile-preferences">
      <h3>Preferences</h3>
      <p>Theme: <span data-testid="pref-theme">${preferences.theme}</span></p>
      <p>Notifications: <span data-testid="pref-notifications">${preferences.notifications ? 'Enabled' : 'Disabled'}</span></p>
    </div>
  `;

  return { el: div, destroy: undefined };
}
