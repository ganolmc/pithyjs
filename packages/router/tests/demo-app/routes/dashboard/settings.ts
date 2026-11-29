/**
 * Dashboard settings page component
 * Demonstrates error boundary by throwing an error
 */

export function SettingsPage() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'settings-page');

  // Simulate an error for testing error boundaries
  const shouldError =
    new URLSearchParams(window.location.search).get('error') === 'true';

  if (shouldError) {
    throw new Error('Settings page error - testing error boundary');
  }

  div.innerHTML = `
    <h1>Settings</h1>
    <p>Configure your dashboard settings here.</p>
    <div class="settings-form">
      <label>
        <input type="checkbox" id="notifications" checked />
        Enable notifications
      </label>
      <label>
        <input type="checkbox" id="dark-mode" />
        Dark mode
      </label>
      <button type="button" data-testid="save-settings">Save Settings</button>
    </div>
    <div>
      <a href="/dashboard/settings?error=true" data-router-link data-testid="trigger-error">Trigger Error</a>
    </div>
  `;

  return { el: div, destroy: undefined };
}
