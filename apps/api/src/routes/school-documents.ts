import { Router } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { requireAuth, requireSchoolOrAdmin } from '../middleware/auth.js';
import { createSchoolDocumentPreviewUrl } from '../services/school-documents.js';

export const schoolDocumentsRouter: ReturnType<typeof Router> = Router();

schoolDocumentsRouter.use(requireAuth, requireSchoolOrAdmin);

schoolDocumentsRouter.get('/:id/preview-url', async (request, response) => {
  const documentId = z.uuid().safeParse(request.params.id);

  if (!documentId.success) {
    throw ApiError.notFound('Document not found.');
  }

  const data = await createSchoolDocumentPreviewUrl(
    response.locals.userId as string,
    response.locals.role === 'admin' ? 'admin' : 'school',
    documentId.data,
  );

  response.status(200).json({ success: true, data });
});
