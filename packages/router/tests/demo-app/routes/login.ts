/**
 * Login page component
 */

import { login } from '../auth-service.js';

export function LoginPage() {
  const div = document.createElement('div');
  div.setAttribute('data-testid', 'login-page');

  const form = document.createElement('form');
  form.setAttribute('data-testid', 'login-form');
  form.innerHTML = `
    <h1>Login</h1>
    <div>
      <label for="email">Email:</label>
      <input type="email" id="email" name="email" value="demo@example.com" required />
    </div>
    <div>
      <label for="password">Password:</label>
      <input type="password" id="password" name="password" value="demo123" required />
    </div>
    <button type="submit">Login</button>
    <p class="hint">Hint: Use password "demo123"</p>
    <div id="login-error" style="color: red; display: none;"></div>
  `;

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const formData = new FormData(form);
    const email = formData.get('email') as string;
    const password = formData.get('password') as string;

    const errorDiv = form.querySelector('#login-error') as HTMLDivElement;

    try {
      const success = await login(email, password);
      if (success) {
        // Get return URL from query params
        const params = new URLSearchParams(window.location.search);
        const returnUrl = params.get('returnUrl') || '/dashboard';
        window.location.href = returnUrl;
      } else {
        errorDiv.textContent = 'Invalid credentials';
        errorDiv.style.display = 'block';
      }
    } catch {
      errorDiv.textContent = 'Login failed';
      errorDiv.style.display = 'block';
    }
  });

  div.appendChild(form);
  return { el: div, destroy: undefined };
}
