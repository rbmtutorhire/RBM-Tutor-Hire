import { Router } from 'express';
import { z } from 'zod';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { requireAuth, requireSchoolOrAdminPage } from '../middleware/auth.js';
import { recordAdminAudit } from '../services/audit.js';
import { createSchoolDocumentPreviewUrl } from '../services/school-documents.js';

export const schoolDocumentsRouter: ReturnType<typeof Router> = Router();

schoolDocumentsRouter.use(requireAuth, requireSchoolOrAdminPage('schools'));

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

  if (response.locals.role === 'admin') {
    await recordAdminAudit(getDb(), {
      action: 'schools.document_previewed',
      category: 'schools',
      entityType: 'school_document',
      entityId: documentId.data,
      summary: 'Viewed school document preview',
    });
    markRequestAudited();
  }

  response.status(200).json({ success: true, data });
});
