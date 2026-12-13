import type {
  OnboardingEventRequest,
  OnboardingFunnelQuery,
  OnboardingFunnelResponse,
  OnboardingStep,
} from '@rbm/contracts';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { consumeRateLimit } from '../lib/rate-limit.js';

const steps: OnboardingStep[] = [
  'mobile_verification',
  'personal_details',
  'subjects_classes',
  'qualifications',
  'locations',
  'documents',
  'agreement',
  'review',
  'status',
];

const completedEventsByStep: Record<OnboardingStep, string[]> = {
  mobile_verification: ['step_saved'],
  personal_details: ['step_saved'],
  subjects_classes: ['step_saved'],
  qualifications: ['step_saved'],
  locations: ['step_saved'],
  documents: ['document_uploaded'],
  agreement: ['agreement_accepted'],
  review: ['submitted', 'resubmitted'],
  status: ['approved', 'rejected'],
};

export async function recordOnboardingEvent(
  userId: string,
  input: OnboardingEventRequest,
): Promise<void> {
  await consumeRateLimit({
    scope: 'onboarding.events.user',
    key: userId,
    limit: 120,
    windowMs: 60 * 60 * 1000,
  });

  const db = getDb();
  const teacher = await db.teachers.findUnique({
    where: { user_id: userId },
    select: { id: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  await db.onboarding_events.create({
    data: {
      user_id: userId,
      role: 'teacher',
      teacher_id: teacher.id,
      event_name: input.event_name,
      step: input.step,
      properties: input.properties ?? {},
      created_at: new Date(),
    },
  });
}

function distinctKeys(rows: { user_id: string; teacher_id: string | null }[]): Set<string> {
  return new Set(
    rows.map((row) =>
      row.teacher_id === null ? `user:${row.user_id}` : `teacher:${row.teacher_id}`,
    ),
  );
}

function conversionRate(started: number, completed: number): number | null {
  return started === 0 ? null : completed / started;
}

export async function getOnboardingFunnel(
  query: OnboardingFunnelQuery,
): Promise<OnboardingFunnelResponse> {
  const from = new Date(query.from);
  const to = new Date(query.to);

  if (from.getTime() > to.getTime()) {
    throw ApiError.validation([{ field: 'from', issue: 'must not be after to' }]);
  }

  const events = await getDb().onboarding_events.findMany({
    where: {
      created_at: { gte: from, lte: to },
      ...(query.step === undefined ? {} : { step: query.step }),
    },
    select: {
      user_id: true,
      teacher_id: true,
      event_name: true,
      step: true,
    },
  });

  const selectedSteps = query.step === undefined ? steps : [query.step];
  const stepRows = selectedSteps.map((step) => {
    const stepEvents = events.filter((event) => event.step === step);
    const completedEvents = stepEvents.filter((event) =>
      completedEventsByStep[step].includes(event.event_name),
    );
    const startedKeys = distinctKeys(
      stepEvents.filter(
        (event) => event.event_name === 'step_viewed' || completedEvents.includes(event),
      ),
    );
    const completedKeys = distinctKeys(completedEvents);

    return {
      step,
      started: startedKeys.size,
      completed: completedKeys.size,
      dropped: Math.max(startedKeys.size - completedKeys.size, 0),
      conversion_rate: conversionRate(startedKeys.size, completedKeys.size),
    };
  });

  const total = (eventName: string): number =>
    distinctKeys(events.filter((event) => event.event_name === eventName)).size;

  return {
    steps: stepRows,
    totals: {
      started: total('onboarding_started'),
      submitted: total('submitted'),
      approved: total('approved'),
      rejected: total('rejected'),
      resubmitted: total('resubmitted'),
    },
  };
}
