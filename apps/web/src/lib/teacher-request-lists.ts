import type { TeacherRequest } from '@rbm/contracts';

export type TeacherResponseFilter = 'all' | 'interested' | 'not_interested' | 'later';

export function visibleTeacherRequests(
  items: readonly TeacherRequest[] | undefined,
): TeacherRequest[] {
  return (items ?? []).filter((request) => request.status !== 'sourced');
}

export function awaitingReplyRequests(requests: readonly TeacherRequest[]): TeacherRequest[] {
  return requests.filter((request) => request.status === 'sent');
}

export function unansweredClosedRequests(requests: readonly TeacherRequest[]): TeacherRequest[] {
  return requests.filter(
    (request) =>
      request.response === null &&
      request.responded_at === null &&
      (request.status === 'expired' ||
        (request.status === 'rejected' && request.rejection.reason_source !== 'teacher')),
  );
}

export function answeredRequests(requests: readonly TeacherRequest[]): TeacherRequest[] {
  return requests.filter((request) => request.response !== null || request.responded_at !== null);
}

export function responseFilterOf(request: TeacherRequest): Exclude<TeacherResponseFilter, 'all'> {
  if (request.status === 'interested') return 'interested';
  if (
    request.status === 'rejected' &&
    (request.rejection.reason_source === 'teacher' || request.response === 'no')
  ) {
    return 'not_interested';
  }
  return 'later';
}
