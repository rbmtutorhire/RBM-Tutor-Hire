import type { PipelineCard, PipelineTeacher } from '@rbm/contracts';

import {
  adminStatusLabels,
  formatClockTime,
  formatIstDate,
  formatIstDateTime,
} from '@/lib/requests';

export function schoolPipelineQueryKey(
  requirementId: string,
): readonly ['school', 'pipeline', string] {
  return ['school', 'pipeline', requirementId];
}

export function schoolCandidateQueryKey(
  candidateId: string,
): readonly ['school', 'candidate', string] {
  return ['school', 'candidate', candidateId];
}

export type SchoolPipelineTabId =
  'candidates' | 'selected' | 'interviews' | 'final_selected' | 'joined' | 'rejected';

export interface SchoolPipelineTab {
  id: SchoolPipelineTabId;
  label: string;
  matches: (card: PipelineCard) => boolean;
}

export function isNoShowCard(card: Pick<PipelineCard, 'status' | 'interview'>): boolean {
  return card.status === 'rejected' && card.interview.status === 'no_show';
}

const candidatesTab: SchoolPipelineTab = {
  id: 'candidates',
  label: 'Candidates',
  matches: (card) => card.status === 'sent_to_school',
};

export const schoolPipelineTabs: readonly SchoolPipelineTab[] = [
  candidatesTab,
  {
    id: 'selected',
    label: 'Selected',
    matches: (card) => card.status === 'selected',
  },
  {
    id: 'interviews',
    label: 'Interviews',
    matches: (card) =>
      card.status === 'interview_scheduled' ||
      card.status === 'interview_completed' ||
      isNoShowCard(card),
  },
  {
    id: 'final_selected',
    label: 'Final Selected',
    matches: (card) => card.status === 'final_selected',
  },
  {
    id: 'joined',
    label: 'Joined',
    matches: (card) => card.status === 'joined',
  },
  {
    id: 'rejected',
    label: 'Rejected',
    matches: (card) => card.status === 'rejected' && card.interview.status !== 'no_show',
  },
];

export function schoolPipelineTab(tabId: SchoolPipelineTabId): SchoolPipelineTab {
  return schoolPipelineTabs.find((tab) => tab.id === tabId) ?? candidatesTab;
}

export function filterPipelineByTab(
  items: readonly PipelineCard[],
  tabId: SchoolPipelineTabId,
): PipelineCard[] {
  const tab = schoolPipelineTab(tabId);
  return items.filter(tab.matches);
}

export function countPipelineByTab(
  items: readonly PipelineCard[],
): Record<SchoolPipelineTabId, number> {
  const counts: Record<SchoolPipelineTabId, number> = {
    candidates: 0,
    selected: 0,
    interviews: 0,
    final_selected: 0,
    joined: 0,
    rejected: 0,
  };

  for (const card of items) {
    for (const tab of schoolPipelineTabs) {
      if (tab.matches(card)) {
        counts[tab.id] += 1;
      }
    }
  }

  return counts;
}

export function schoolCandidateStatusLabel(
  card: Pick<PipelineCard, 'status' | 'interview'>,
): string {
  if (isNoShowCard(card)) {
    return 'No show';
  }

  return adminStatusLabels[card.status];
}

export function stageHistoryLabel(status: string): string {
  if (status === 'no_show') {
    return 'No show';
  }

  if (status in adminStatusLabels) {
    return adminStatusLabels[status as keyof typeof adminStatusLabels];
  }

  return status
    .split('_')
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function toPipelineCardStatus(status: string): PipelineCard['status'] {
  if (
    status === 'sent_to_school' ||
    status === 'selected' ||
    status === 'interview_scheduled' ||
    status === 'interview_completed' ||
    status === 'final_selected' ||
    status === 'joined' ||
    status === 'rejected'
  ) {
    return status;
  }

  return 'rejected';
}

export function stageHistoryWhen(entry: { status: string; at: string | null }): string {
  if (entry.at === null) return 'Recorded';

  if (entry.status === 'joined') {
    return formatIstDate(entry.at.slice(0, 10)) ?? 'Recorded';
  }

  return formatIstDateTime(entry.at) ?? 'Recorded';
}

export function pipelineMessageSenderLabel(role: 'teacher' | 'school' | 'admin'): string {
  if (role === 'teacher') return 'Teacher';
  if (role === 'school') return 'Your school';
  return 'Admin team';
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function formatExpectedSalary(
  teacher: Pick<PipelineTeacher, 'expected_salary' | 'salary_type'>,
): string {
  if (!Number.isFinite(teacher.expected_salary) || teacher.expected_salary <= 0) {
    return 'Not specified';
  }

  const amount = `INR ${inr.format(teacher.expected_salary)}`;

  if (teacher.salary_type === 'hourly') return `${amount} / hour`;
  if (teacher.salary_type === 'monthly') return `${amount} / month`;
  if (teacher.salary_type === 'both') return `${amount} (hourly or monthly)`;
  return amount;
}

export function formatExperienceMonths(months: number): string {
  if (!Number.isFinite(months) || months <= 0) return 'Fresher';

  const totalMonths = Math.floor(months);
  const years = Math.floor(totalMonths / 12);
  const remainingMonths = totalMonths % 12;

  if (years === 0) {
    return `${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`;
  }

  if (remainingMonths === 0) {
    return `${years} ${years === 1 ? 'year' : 'years'}`;
  }

  return `${years} ${years === 1 ? 'year' : 'years'} ${remainingMonths} ${
    remainingMonths === 1 ? 'month' : 'months'
  }`;
}

export function formatReferenceList(items: readonly { name: string }[], fallback: string): string {
  if (items.length === 0) return fallback;
  return items.map((item) => item.name).join(', ');
}

export function candidateInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  const first = parts[0];

  if (first === undefined) return '?';
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();

  const last = parts[parts.length - 1];
  return `${first.charAt(0)}${last === undefined ? '' : last.charAt(0)}`.toUpperCase();
}

export function formatInterviewWhen(interview: {
  date: string | null;
  time: string | null;
}): string | null {
  const date = formatIstDate(interview.date);
  const time = formatClockTime(interview.time);

  if (date === null && time === null) return null;
  return [date, time].filter((part): part is string => part !== null).join(' · ');
}

export function isIsoDateInput(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));

  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function indiaDateTimeToIso(date: string, time: string): string | null {
  if (!isIsoDateInput(date)) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;

  const parsed = new Date(`${date}T${time}:00+05:30`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
