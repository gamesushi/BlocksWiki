'use server';

import { strapiFetch } from '@/lib/strapi';
import type { RecommendationUser, RecommendationChannel } from '@/lib/types';

export type Recommendations = {
  users: RecommendationUser[];
  channels: RecommendationChannel[];
};

export async function getRecommendations(): Promise<Recommendations> {
  try {
    const res = await strapiFetch<{ data: Recommendations }>('/recommend', { revalidate: 0 });
    return res.data;
  } catch {
    return { users: [], channels: [] };
  }
}
