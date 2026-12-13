import {
  onboardingEventRequestSchema,
  schoolContactEmailVerifyRequestSchema,
  schoolContactPhoneVerifyRequestSchema,
  schoolDocumentRecordRequestSchema,
  schoolDocumentUploadUrlRequestSchema,
  schoolProfileUpdateRequestSchema,
  teacherAgreementAcceptRequestSchema,
  teacherBaseRequestSchema,
  teacherDocumentRegisterRequestSchema,
  teacherDocumentUploadUrlRequestSchema,
  teacherDomainRequestSchema,
  teacherLocationsRequestSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  createTeacherDocumentPreviewUrl,
  createTeacherDocumentUploadUrl,
  listTeacherDocuments,
  registerTeacherDocument,
} from '../services/documents.js';
import { recordOnboardingEvent } from '../services/onboarding.js';
import {
  requestSchoolContactEmailVerification,
  requestSchoolContactPhoneOtp,
  verifySchoolContactEmail,
  verifySchoolContactPhoneOtp,
} from '../services/school-contact.js';
import {
  createSchoolDocumentPreviewUrl,
  createSchoolDocumentUploadUrl,
  deleteSchoolDocument,
  listSchoolDocuments,
  registerSchoolDocument,
} from '../services/school-documents.js';
import { completeSchoolProfile, updateSchoolProfile } from '../services/school.js';
import {
  acceptAgreement,
  completeTeacherProfile,
  getCurrentAgreement,
  getMe,
  updateTeacherBase,
  updateTeacherDomain,
  updateTeacherLocations,
} from '../services/teacher.js';

export const meRouter: ReturnType<typeof Router> = Router();

meRouter.post('/school/contact/email/verify', async (request, response) => {
  const input = parseBody(schoolContactEmailVerifyRequestSchema, request);
  const data = await verifySchoolContactEmail(input);

  response.status(200).json({ success: true, data });
});

meRouter.use(requireAuth);

meRouter.get('/', async (_request, response) => {
  const data = await getMe(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

const teacherOnly = requireRole('teacher');
const schoolOnly = requireRole('school');

meRouter.put('/teacher/base', teacherOnly, async (request, response) => {
  const input = parseBody(teacherBaseRequestSchema, request);
  const data = await updateTeacherBase(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.put('/teacher/domain', teacherOnly, async (request, response) => {
  const input = parseBody(teacherDomainRequestSchema, request);
  const data = await updateTeacherDomain(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.put('/teacher/locations', teacherOnly, async (request, response) => {
  const input = parseBody(teacherLocationsRequestSchema, request);
  const data = await updateTeacherLocations(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.post('/teacher/documents/upload-url', teacherOnly, async (request, response) => {
  const input = parseBody(teacherDocumentUploadUrlRequestSchema, request);
  const data = await createTeacherDocumentUploadUrl(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.get('/teacher/documents', teacherOnly, async (_request, response) => {
  const data = await listTeacherDocuments(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.post('/teacher/documents/:id/preview-url', teacherOnly, async (request, response) => {
  const documentId = z.string().uuid().safeParse(request.params.id);

  if (!documentId.success) {
    throw ApiError.notFound('Document not found.');
  }

  const data = await createTeacherDocumentPreviewUrl(
    response.locals.userId as string,
    documentId.data,
  );

  response.status(200).json({ success: true, data });
});

meRouter.post('/teacher/documents', teacherOnly, async (request, response) => {
  const input = parseBody(teacherDocumentRegisterRequestSchema, request);
  const data = await registerTeacherDocument(response.locals.userId as string, input);

  response.status(201).json({ success: true, data });
});

meRouter.post('/onboarding/events', teacherOnly, async (request, response) => {
  const input = parseBody(onboardingEventRequestSchema, request);
  await recordOnboardingEvent(response.locals.userId as string, input);

  response.status(204).send();
});

meRouter.post('/teacher/complete', teacherOnly, async (_request, response) => {
  const data = await completeTeacherProfile(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.get('/teacher/agreement/current', teacherOnly, async (_request, response) => {
  const data = await getCurrentAgreement(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.post('/teacher/agreement/accept', teacherOnly, async (request, response) => {
  const input = parseBody(teacherAgreementAcceptRequestSchema, request);
  const { acceptance, created } = await acceptAgreement(response.locals.userId as string, input, {
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  });

  response.status(created ? 201 : 200).json({ success: true, data: acceptance });
});

meRouter.put('/school/profile', schoolOnly, async (request, response) => {
  const input = parseBody(schoolProfileUpdateRequestSchema, request);
  const data = await updateSchoolProfile(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.post('/school/complete', schoolOnly, async (_request, response) => {
  const data = await completeSchoolProfile(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.post('/school/contact/phone/request-otp', schoolOnly, async (_request, response) => {
  const data = await requestSchoolContactPhoneOtp(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.post('/school/contact/phone/verify-otp', schoolOnly, async (request, response) => {
  const input = parseBody(schoolContactPhoneVerifyRequestSchema, request);
  const data = await verifySchoolContactPhoneOtp(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.post(
  '/school/contact/email/request-verification',
  schoolOnly,
  async (_request, response) => {
    const data = await requestSchoolContactEmailVerification(response.locals.userId as string);

    response.status(200).json({ success: true, data });
  },
);

meRouter.post('/school/documents/upload-url', schoolOnly, async (request, response) => {
  const input = parseBody(schoolDocumentUploadUrlRequestSchema, request);
  const data = await createSchoolDocumentUploadUrl(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

meRouter.get('/school/documents', schoolOnly, async (_request, response) => {
  const data = await listSchoolDocuments(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

meRouter.post('/school/documents', schoolOnly, async (request, response) => {
  const input = parseBody(schoolDocumentRecordRequestSchema, request);
  const data = await registerSchoolDocument(response.locals.userId as string, input);

  response.status(201).json({ success: true, data });
});

meRouter.delete('/school/documents/:id', schoolOnly, async (request, response) => {
  const documentId = z.uuid().safeParse(request.params.id);

  if (!documentId.success) {
    throw ApiError.notFound('Document not found.');
  }

  await deleteSchoolDocument(response.locals.userId as string, documentId.data);

  response.status(204).send();
});

meRouter.post('/school/documents/:id/preview-url', schoolOnly, async (request, response) => {
  const documentId = z.uuid().safeParse(request.params.id);

  if (!documentId.success) {
    throw ApiError.notFound('Document not found.');
  }

  const data = await createSchoolDocumentPreviewUrl(
    response.locals.userId as string,
    'school',
    documentId.data,
  );

  response.status(200).json({ success: true, data });
});
