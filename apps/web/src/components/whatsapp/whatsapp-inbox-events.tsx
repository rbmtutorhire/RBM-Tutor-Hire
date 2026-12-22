'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';

import {
  getWhatsappEventsStatus,
  subscribeWhatsappEvents,
  subscribeWhatsappEventsStatus,
  type WhatsappEventsStatus,
} from '@/lib/whatsapp-events';

export function useWhatsappInboxEventStatus(): WhatsappEventsStatus {
  return useSyncExternalStore(
    subscribeWhatsappEventsStatus,
    getWhatsappEventsStatus,
    () => 'disconnected',
  );
}

export function WhatsappInboxEventsBridge(): null {
  const queryClient = useQueryClient();

  useEffect(
    () =>
      subscribeWhatsappEvents(
        (event) => {
          if (event.scope === 'inbox') {
            void queryClient.invalidateQueries({
              queryKey: ['admin', 'whatsapp', 'conversations'],
            });
            void queryClient.invalidateQueries({
              queryKey: ['admin', 'whatsapp', 'summary'],
            });
          }

          void queryClient.invalidateQueries({
            queryKey: ['admin', 'whatsapp', 'conversation', event.conversation_id],
          });
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ['admin', 'whatsapp', 'conversations'],
          });
          void queryClient.invalidateQueries({
            queryKey: ['admin', 'whatsapp', 'summary'],
          });
          void queryClient.invalidateQueries({
            queryKey: ['admin', 'whatsapp', 'conversation'],
          });
        },
      ),
    [queryClient],
  );

  return null;
}
