import type { PipelineCardListResponse, SchoolCandidateDetail } from '@rbm/contracts';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import {
  canViewThreadMessage,
  isSharedStageRow,
  pipelineCardInclude,
  pipelineInterview,
  serializePipelineCard,
  serializePipelineMessage,
  serializePlacementTeacher,
  sharedStageWhere,
  stageHistory,
} from './pipeline.js';
import { schoolForUser } from './school-access.js';

export async function getSchoolRequirementPipeline(
  userId: string,
  requirementId: string,
): Promise<PipelineCardListResponse> {
  const db = getDb();
  const school = await schoolForUser(userId);
  const requirement = await db.requirements.findFirst({
    where: { id: requirementId, school_id: school.id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  const rows = await db.requirement_teachers.findMany({
    where: {
      requirement_id: requirement.id,
      ...sharedStageWhere(),
    },
    include: pipelineCardInclude,
    orderBy: { created_at: 'desc' },
  });

  const viewer = { role: 'school' as const, userId };
  const items = await Promise.all(
    rows
      .filter((row) => row.teachers !== null)
      .map((row) => serializePipelineCard(row, viewer)),
  );

  return { items };
}

export async function getSchoolCandidate(
  userId: string,
  pipelineId: string,
): Promise<SchoolCandidateDetail> {
  const db = getDb();
  const school = await schoolForUser(userId);
  const row = await db.requirement_teachers.findUnique({
    where: { id: pipelineId },
    include: {
      ...pipelineCardInclude,
      requirements: { select: { school_id: true } },
    },
  });

  if (
    row === null ||
    row.teachers === null ||
    row.requirements?.school_id !== school.id ||
    !isSharedStageRow(row)
  ) {
    throw ApiError.notFound('Candidate not found.');
  }

  const viewer = { role: 'school' as const, userId };

  return {
    candidate: await serializePlacementTeacher(row.teachers),
    stage_history: stageHistory(row),
    interview:
      row.interview_date === null || row.interview_time === null ? null : pipelineInterview(row),
    interview_notes: row.interview_notes,
    interview_feedback: row.interview_feedback,
    messages: row.messages
      .filter((message) => canViewThreadMessage(viewer, message))
      .map(serializePipelineMessage),
  };
}
