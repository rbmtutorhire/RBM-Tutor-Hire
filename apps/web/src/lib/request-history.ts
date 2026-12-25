import type { AdminRequestCard } from '@rbm/contracts';

import { api } from '@/lib/api-client';

export function requirementHistoryKey(requirementId: string) {
  return ['admin', 'requests', 'requirement-history', requirementId] as const;
}

export async function fetchRequirementHistory(requirementId: string): Promise<AdminRequestCard[]> {
  const firstPage = await api.admin.requests.list({
    requirement_id: requirementId,
    page: 1,
    limit: 200,
  });
  const items = [...firstPage.items];

  for (let page = 2; page <= firstPage.pagination.total_pages; page += 1) {
    const response = await api.admin.requests.list({
      requirement_id: requirementId,
      page,
      limit: 200,
    });
    items.push(...response.items);
  }

  return items;
}
