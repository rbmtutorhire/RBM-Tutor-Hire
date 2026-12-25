import {
  whatsappAccountCreateSchema,
  whatsappAccountUpdateSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { getDb } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { parseBody } from '../../lib/validation.js';
import { requireAdmin, requireAuth, requirePagePermission } from '../../middleware/auth.js';
import {
  createWhatsappAccount,
  listWhatsappAccounts,
  updateWhatsappAccount,
} from '../../services/whatsapp/accounts.js';

export const whatsappAccountsRouter: ReturnType<typeof Router> = Router();

whatsappAccountsRouter.use(requireAuth, requireAdmin, requirePagePermission('whatsapp_marketing'));

const accountIdSchema = z.uuid();

whatsappAccountsRouter.get('/', async (_request, response) => {
  const accounts = await listWhatsappAccounts(getDb());
  response.status(200).json({ success: true, data: { accounts } });
});

whatsappAccountsRouter.post('/', async (request, response) => {
  const input = parseBody(whatsappAccountCreateSchema, request);
  const account = await createWhatsappAccount(getDb(), input);
  response.status(201).json({ success: true, data: account });
});

whatsappAccountsRouter.patch('/:id', async (request, response) => {
  const accountId = accountIdSchema.safeParse(request.params.id);

  if (!accountId.success) {
    throw new ApiError('ACCOUNT_NOT_FOUND', 'WhatsApp account not found.');
  }

  const input = parseBody(whatsappAccountUpdateSchema, request);
  const account = await updateWhatsappAccount(getDb(), accountId.data, input);
  response.status(200).json({ success: true, data: account });
});
