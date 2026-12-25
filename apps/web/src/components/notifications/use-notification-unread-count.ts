'use client';

import type { NotificationRole } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/components/auth-provider';
import { api } from '@/lib/api-client';
import { notificationsUnreadQueryKey } from '@/lib/notifications';

export function useNotificationUnreadCount(role: NotificationRole) {
  const { user } = useAuth();
  const enabled = user !== null && user.role === role && user.user_id !== undefined;

  const query = useQuery({
    queryKey: notificationsUnreadQueryKey(user?.user_id),
    queryFn: async () => {
      const response = await api.notifications.list({ page: 1, limit: 1 });
      return response.unread_count;
    },
    enabled,
    refetchInterval: () =>
      typeof document !== 'undefined' && document.visibilityState === 'visible' ? 60_000 : false,
    refetchIntervalInBackground: false,
  });

  return {
    unreadCount: enabled ? query.data : undefined,
    isLoading: enabled && query.isLoading,
  };
}
