/**
 * Dashboard data loader
 * Simulates fetching dashboard stats with SWR caching
 */

import { LoaderContext } from '@pithyjs/router/index';

export interface DashboardData {
  stats: {
    views: number;
    users: number;
    revenue: number;
  };
  lastUpdated: string;
}

export async function dashboardLoader(
  _ctx: LoaderContext
): Promise<DashboardData> {
  // Simulate API delay
  await new Promise(resolve => setTimeout(resolve, 300));

  return {
    stats: {
      views: Math.floor(Math.random() * 10000),
      users: Math.floor(Math.random() * 1000),
      revenue: Math.floor(Math.random() * 50000),
    },
    lastUpdated: new Date().toISOString(),
  };
}
