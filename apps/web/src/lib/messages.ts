import type { Message, MessageListResponse } from '@rbm/contracts';

import { ApiError } from '@/lib/api-client';

export const MESSAGE_MAX_LENGTH = 2000;

export function teacherRequestMessagesQueryKey(requestId: string) {
  return ['teacher', 'requests', requestId, 'messages'] as const;
}

export function schoolRequirementMessagesQueryKey(requirementId: string) {
  return ['school', 'requirements', requirementId, 'messages'] as const;
}

export function replaceMessageInList(
  current: MessageListResponse | undefined,
  updated: Message,
): MessageListResponse | undefined {
  if (current === undefined) {
    return current;
  }

  return {
    items: current.items.map((item) => (item.id === updated.id ? updated : item)),
  };
}

export function appendMessageToList(
  current: MessageListResponse | undefined,
  created: Message,
): MessageListResponse | undefined {
  if (current === undefined) {
    return current;
  }

  if (current.items.some((item) => item.id === created.id)) {
    return current;
  }

  return { items: [...current.items, created] };
}

export function messageActionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'SCHOOL_BLOCKED') {
      return 'This school account is blocked. Reads stay open, but writes and mark-seen are disabled.';
    }

    if (error.code === 'NOT_FOUND') {
      return 'This message is no longer available. Refresh the thread and try again.';
    }

    if (error.code === 'ONBOARDING_INCOMPLETE') {
      return 'Finish onboarding before changing message state.';
    }

    return error.message.length > 0 ? error.message : fallback;
  }

  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}
