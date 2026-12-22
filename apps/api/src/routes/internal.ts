import { Router } from 'express';

import { requireInternalToken } from '../middleware/internal.js';
import { runDailyJob, runHourlyJob } from '../services/jobs.js';

export const internalRouter: ReturnType<typeof Router> = Router();

internalRouter.post('/jobs/daily', requireInternalToken, async (_request, response) => {
  const result = await runDailyJob();

  response.status(200).json({
    success: true,
    data: result,
  });
});

internalRouter.post('/jobs/hourly', requireInternalToken, async (_request, response) => {
  const result = await runHourlyJob();

  response.status(200).json({
    success: true,
    data: result,
  });
});
