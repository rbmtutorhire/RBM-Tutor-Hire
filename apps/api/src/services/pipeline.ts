import type {
  Message,
  PipelineCard,
  PipelineInterview,
  PipelineMessage,
  PipelineStageHistory,
  PipelineTeacher,
} from '@rbm/contracts';
import type { Prisma, messages } from '../generated/prisma/client.js';

import { indiaDateAndTimeToUtc } from '../lib/india-time.js';
import { presignTeacherDocumentPreview } from '../lib/storage.js';

export const sharedActivePipelineStatuses = [
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
  'joined',
] as const;

export const sharedPipelineCardStatuses = [...sharedActivePipelineStatuses, 'rejected'] as const;

const sharedActiveStatusSet = new Set<string>(sharedActivePipelineStatuses);
const emptyUuid = '00000000-0000-0000-0000-000000000000';

export function isSharedStageRow(row: {
  status: string | null;
  reason_source: string | null;
}): boolean {
  if (row.status === null) {
    return false;
  }

  return (
    sharedActiveStatusSet.has(row.status) ||
    (row.status === 'rejected' && row.reason_source === 'school')
  );
}

export function sharedStageWhere(): Prisma.requirement_teachersWhereInput {
  return {
    OR: [
      { status: { in: [...sharedActivePipelineStatuses] } },
      { status: 'rejected', reason_source: 'school' },
    ],
  };
}

function isoDate(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function isoTime(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(11, 19);
}

function interviewScheduledAt(row: {
  interview_date: Date | null;
  interview_time: Date | null;
}): string | null {
  const date = isoDate(row.interview_date);
  const time = isoTime(row.interview_time);

  if (date === null || time === null) {
    return null;
  }

  return indiaDateAndTimeToUtc(date, time).toISOString();
}

function joinedAt(value: Date | null): string | null {
  const date = isoDate(value);
  return date === null ? null : `${date}T00:00:00.000Z`;
}

export function stageHistory(row: {
  status: string | null;
  reason_source: string | null;
  interview_date: Date | null;
  interview_time: Date | null;
  rejected_at: Date | null;
  joined_on: Date | null;
}): PipelineStageHistory[] {
  if (!isSharedStageRow(row)) {
    return [];
  }

  if (row.status === 'rejected') {
    return [
      { status: 'sent_to_school', at: null },
      {
        status: 'rejected',
        at: row.rejected_at === null ? null : row.rejected_at.toISOString(),
      },
    ];
  }

  const currentIndex = sharedActivePipelineStatuses.findIndex(
    (status) => status === row.status,
  );

  if (currentIndex < 0) {
    return [];
  }

  return sharedActivePipelineStatuses.slice(0, currentIndex + 1).map((status) => ({
    status,
    at:
      status === 'interview_scheduled'
        ? interviewScheduledAt(row)
        : status === 'joined'
          ? joinedAt(row.joined_on)
          : null,
  }));
}

export const pipelineCardInclude = {
  teachers: {
    include: {
      teacher_class_subjects: {
        include: {
          class_subjects: {
            include: {
              classes: { select: { id: true, name: true } },
              subjects: { select: { id: true, name: true } },
            },
          },
        },
      },
      teacher_districts: {
        include: { districts: { select: { id: true, name: true } } },
      },
      teacher_documents: {
        where: { is_current: true, document_type: 'photo' },
        select: { file_url: true },
      },
    },
  },
  messages: {
    orderBy: { sent_at: 'asc' },
    include: { users: { select: { role: true } } },
  },
} satisfies Prisma.requirement_teachersInclude;

export type PipelineCardRow = Prisma.requirement_teachersGetPayload<{
  include: typeof pipelineCardInclude;
}>;

export type PipelineViewer = { role: 'admin' } | { role: 'school'; userId: string };

export function canViewThreadMessage(
  viewer: PipelineViewer,
  message: { to_role: string | null; sent_by: string | null },
): boolean {
  if (viewer.role === 'admin') {
    return true;
  }

  return message.to_role === 'school' || message.sent_by === viewer.userId;
}

function teacherMessageRole(
  value: string | null | undefined,
): PipelineMessage['sent_by_role'] {
  return value === 'teacher' || value === 'school' || value === 'admin' ? value : 'admin';
}

function messageRole(value: string | null): Message['to_role'] {
  return value === 'teacher' || value === 'school' || value === 'admin' ? value : 'admin';
}

export function serializeMessage(row: messages): Message {
  return {
    id: row.id,
    requirement_id: row.requirement_id ?? emptyUuid,
    requirement_teacher_id: row.requirement_teacher_id,
    to_role: messageRole(row.to_role),
    sent_by: row.sent_by ?? emptyUuid,
    message_body: row.message_body ?? '',
    sent_at: (row.sent_at ?? new Date()).toISOString(),
    seen_at: row.seen_at === null ? null : row.seen_at.toISOString(),
  };
}

export function serializePipelineMessage(
  row: PipelineCardRow['messages'][number],
): PipelineMessage {
  return {
    id: row.id,
    sent_by_role: teacherMessageRole(row.users?.role),
    message_body: row.message_body ?? '',
    sent_at: (row.sent_at ?? new Date()).toISOString(),
    seen_at: row.seen_at === null ? null : row.seen_at.toISOString(),
  };
}

export function pipelineInterview(row: {
  interview_date: Date | null;
  interview_time: Date | null;
  interview_mode: string | null;
  interview_status: string | null;
}): PipelineInterview {
  return {
    date: isoDate(row.interview_date),
    time: isoTime(row.interview_time),
    mode:
      row.interview_mode === 'online' || row.interview_mode === 'offline'
        ? row.interview_mode
        : null,
    status:
      row.interview_status === 'scheduled' ||
      row.interview_status === 'completed' ||
      row.interview_status === 'no_show'
        ? row.interview_status
        : null,
  };
}

export async function serializePlacementTeacher(
  teacher: NonNullable<PipelineCardRow['teachers']>,
): Promise<PipelineTeacher> {
  const subjects = new Map<string, { id: string; name: string }>();
  const classes = new Map<string, { id: string; name: string }>();

  for (const pair of teacher.teacher_class_subjects) {
    const subject = pair.class_subjects.subjects;
    const teachingClass = pair.class_subjects.classes;

    subjects.set(subject.id, { id: subject.id, name: subject.name });
    classes.set(teachingClass.id, { id: teachingClass.id, name: teachingClass.name });
  }

  const districts = teacher.teacher_districts.map((mapping) => ({
    id: mapping.districts.id,
    name: mapping.districts.name,
  }));
  const photo = teacher.teacher_documents[0];
  const photoUrl =
    photo === undefined
      ? null
      : (await presignTeacherDocumentPreview(photo.file_url)).previewUrl;

  return {
    full_name: teacher.full_name,
    photo_url: photoUrl,
    subjects: [...subjects.values()],
    classes: [...classes.values()],
    districts,
    experience_months: teacher.experience_months ?? 0,
    expected_salary: Number(teacher.expected_salary ?? 0),
    salary_type:
      teacher.salary_type === 'hourly' ||
      teacher.salary_type === 'monthly' ||
      teacher.salary_type === 'both'
        ? teacher.salary_type
        : null,
    verification_status: 'verified',
  };
}

function cardStatus(value: string | null): PipelineCard['status'] {
  return sharedPipelineCardStatuses.includes(value as PipelineCard['status'])
    ? (value as PipelineCard['status'])
    : 'rejected';
}

export async function serializePipelineCard(
  row: PipelineCardRow,
  viewer: PipelineViewer,
): Promise<PipelineCard> {
  const teacher = row.teachers;

  if (teacher === null) {
    throw new Error('Pipeline row is missing its teacher.');
  }

  return {
    id: row.id,
    status: cardStatus(row.status),
    teacher: await serializePlacementTeacher(teacher),
    interview: pipelineInterview(row),
    interview_notes: row.interview_notes,
    interview_feedback: row.interview_feedback,
    stage_history: stageHistory(row),
    messages: row.messages
      .filter((message) => canViewThreadMessage(viewer, message))
      .map(serializePipelineMessage),
  };
}
