import { Router } from 'express';

export const healthRouter: ReturnType<typeof Router> = Router();

healthRouter.get('/healthz', (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.status(200).json({
    success: true,
    data: { status: 'ok' },
  });
});
