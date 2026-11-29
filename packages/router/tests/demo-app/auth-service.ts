/**
 * Simple authentication service for demo app
 * Simulates auth state with localStorage
 */

import { signal } from '@pithyjs/signals';

export interface User {
  id: string;
  name: string;
  email: string;
}

// Auth state signal
export const isAuthenticated = signal(false);
export const currentUser = signal<User | null>(null);

/**
 * Check if user is authenticated (from localStorage)
 */
function checkAuth(): boolean {
  const stored = localStorage.getItem('demo-auth');
  if (stored) {
    const user = JSON.parse(stored);
    currentUser.set(user);
    isAuthenticated.set(true);
    return true;
  }
  return false;
}

/**
 * Login user (simulate API call)
 */
export async function login(email: string, password: string): Promise<boolean> {
  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 100));

  // Simple check (demo purposes only!)
  if (password === 'demo123') {
    const user: User = {
      id: '1',
      name: email.split('@')[0],
      email,
    };

    localStorage.setItem('demo-auth', JSON.stringify(user));
    currentUser.set(user);
    isAuthenticated.set(true);
    return true;
  }

  return false;
}

/**
 * Logout user
 */
export function logout(): void {
  localStorage.removeItem('demo-auth');
  currentUser.set(null);
  isAuthenticated.set(false);
}

// Initialize auth state
checkAuth();
