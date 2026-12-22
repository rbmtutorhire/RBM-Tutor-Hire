import type { PipelineStatus } from '@rbm/contracts';

const istTimeZone = 'Asia/Kolkata';
const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export const pipelineStatuses: readonly PipelineStatus[] = [
  'sourced',
  'sent',
  'interested',
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
  'joined',
  'rejected',
  'expired',
];

export const adminStatusLabels: Record<PipelineStatus, string> = {
  sourced: 'Sourced',
  sent: 'Sent',
  interested: 'Interested',
  sent_to_school: 'Sent to school',
  selected: 'Selected',
  interview_scheduled: 'Interview scheduled',
  interview_completed: 'Interview completed',
  final_selected: 'Final selected',
  joined: 'Joined',
  rejected: 'Rejected',
  expired: 'Expired',
};

export function teacherStatusLabel(
  status: PipelineStatus,
  reasonSource: 'teacher' | 'school' | 'admin' | null = null,
): string {
  switch (status) {
    case 'sent':
      return 'Waiting for your reply';
    case 'interested':
      return 'Interested';
    case 'sent_to_school':
    case 'selected':
      return 'In progress';
    case 'interview_scheduled':
      return 'Interview scheduled';
    case 'interview_completed':
      return 'Interview completed';
    case 'final_selected':
      return 'Final selected';
    case 'joined':
      return 'Joined';
    case 'rejected':
      return reasonSource === 'teacher' ? 'Not interested' : 'Not selected';
    case 'expired':
      return 'Expired';
    default:
      return 'In progress';
  }
}

export function statusTone(
  status: PipelineStatus,
): 'neutral' | 'info' | 'highlight' | 'primary' | 'warning' | 'success' | 'danger' {
  switch (status) {
    case 'sent':
      return 'info';
    case 'interested':
    case 'selected':
      return 'highlight';
    case 'sent_to_school':
      return 'primary';
    case 'interview_scheduled':
      return 'warning';
    case 'final_selected':
    case 'joined':
      return 'success';
    case 'rejected':
      return 'danger';
    case 'sourced':
    case 'interview_completed':
    case 'expired':
    default:
      return 'neutral';
  }
}

export function interviewModeLabel(mode: 'online' | 'offline' | null): string {
  if (mode === 'online') return 'Online';
  if (mode === 'offline') return 'In person';
  return 'Not specified';
}

export function interviewStatusLabel(
  status: 'scheduled' | 'completed' | 'no_show' | null,
): string {
  if (status === 'scheduled') return 'Scheduled';
  if (status === 'completed') return 'Completed';
  if (status === 'no_show') return 'No show';
  return 'Not specified';
}

export function formatSalaryRange(
  minimum: number | null | undefined,
  maximum: number | null | undefined,
): string {
  const low = minimum ?? null;
  const high = maximum ?? null;

  if (low === null && high === null) {
    return 'Salary not specified';
  }

  if (low !== null && high !== null && high !== low) {
    return `INR\u00A0${inr.format(low)} - INR\u00A0${inr.format(high)}`;
  }

  return `INR\u00A0${inr.format(low ?? high ?? 0)}`;
}

export function formatIstDateTime(value: string | null | undefined): string | null {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const dateText = new Intl.DateTimeFormat('en-GB', {
    timeZone: istTimeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timeText = new Intl.DateTimeFormat('en-US', {
    timeZone: istTimeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${dateText}, ${timeText}`;
}

export function formatIstDate(value: string | null | undefined): string | null {
  if (!value) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return null;

  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;

  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatClockTime(value: string | null | undefined): string | null {
  if (!value) return null;

  const match = /^(\d{2}):(\d{2})(?::\d{2})?/.exec(value);
  if (match === null) return value;

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return value;

  const suffix = hours >= 12 ? 'PM' : 'AM';
  const twelveHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(twelveHour).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

export function formatAge(createdAt: string, nowMs = Date.now()): string {
  const created = new Date(createdAt).getTime();
  if (Number.isNaN(created)) return 'Age unavailable';

  const minutes = Math.max(0, Math.floor((nowMs - created) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  return `${Math.floor(hours / 24)}d ago`;
}

export function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return 'No reply deadline';

  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return 'Expiry unavailable';
  if (nowMs >= target) return 'Expired — refreshing status';

  const totalMinutes = Math.max(1, Math.ceil((target - nowMs) / 60_000));
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `Expires in ${days}d ${hours}h`;
  if (hours > 0) return `Expires in ${hours}h ${minutes}m`;
  return `Expires in ${minutes}m`;
}

export function dateInputToStartIso(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00+05:30`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function dateInputToEndIso(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T23:59:59.999+05:30`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function contactLine(email: string | null, mobile: string | null): string {
  const parts = [mobile, email].filter((part): part is string => Boolean(part));
  return parts.length === 0 ? 'No contact details' : parts.join(' · ');
}
