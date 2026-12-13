import { Router } from 'express';

import { getDb } from '../lib/db.js';
import { getCurrentLegalDocuments, serializeLegalDocuments } from '../lib/legal.js';

export const legalRouter: ReturnType<typeof Router> = Router();

legalRouter.get('/current', async (_request, response) => {
  const documents = await getCurrentLegalDocuments(getDb());
  const data = serializeLegalDocuments(documents);

  response.setHeader('Cache-Control', 'public, max-age=300');
  response.status(200).json({
    success: true,
    data,
  });
});
