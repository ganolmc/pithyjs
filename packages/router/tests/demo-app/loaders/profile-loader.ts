/**
 * Profile data loader
 * Simulates fetching user profile with overlay loading
 */

import { LoaderContext } from '@pithyjs/router/index.js';
import { currentUser } from '../auth-service.js';

export interface ProfileData {
  user: {
    id: string;
    name: string;
    email: string;
    bio: string;
    avatar: string;
  };
  preferences: {
    theme: string;
    notifications: boolean;
  };
}

export async function profileLoader(_ctx: LoaderContext): Promise<ProfileData> {
  console.log('[profileLoader] Loading profile data...');

  // Simulate API delay (longer for overlay demo)
  await new Promise(resolve => setTimeout(resolve, 500));

  const user = currentUser();
  if (!user) {
    throw new Error('User not authenticated');
  }

  return {
    user: {
      ...user,
      bio: 'A passionate developer building amazing web applications.',
      avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(user.name)}`,
    },
    preferences: {
      theme: 'dark',
      notifications: true,
    },
  };
}
