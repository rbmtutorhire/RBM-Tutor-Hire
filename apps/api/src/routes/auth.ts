import {
  acceptInviteRequestSchema,
  changeMobileRequestSchema,
  changePasswordRequestSchema,
  emailTokenRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendOtpRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  verifyMobileRequestSchema,
} from '@rbm/contracts';
import { Router, type Request } from 'express';

import { config } from '../config.js';
import {
  assertAllowedOrigin,
  clearRefreshCookie,
  readCookie,
  setRefreshCookie,
} from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { parseBody } from '../lib/validation.js';
import { requireAuth } from '../middleware/auth.js';
import { recordAdminAudit } from '../services/audit.js';
import {
  acceptAdminInvite,
  changePassword,
  loginAccount,
  logoutSession,
  refreshSession,
  registerAccount,
  requestPasswordReset,
  resendVerificationEmail,
  resetPassword,
  sessionUser,
  verifyEmailToken,
  type RequestContext,
} from '../services/auth.js';
import { changeMobile, resendOtp, verifyMobileOtp } from '../services/otp.js';

export const authRouter: ReturnType<typeof Router> = Router();

function requestContext(request: Request): RequestContext {
  return {
    ip: request.ip ?? null,
    userAgent: request.get('user-agent') ?? null,
  };
}

authRouter.post('/register', async (request, response) => {
  const input = parseBody(registerRequestSchema, request);
  const result = await registerAccount(input, requestContext(request));

  response.status(201).json({
    success: true,
    data: result,
  });
});

authRouter.post('/login', async (request, response) => {
  assertAllowedOrigin(request);
  const input = parseBody(loginRequestSchema, request);
  const result = await loginAccount(input, requestContext(request));

  setRefreshCookie(response, result.refreshToken);
  response.status(200).json({
    success: true,
    data: result.response,
  });
});

authRouter.post('/refresh', async (request, response) => {
  assertAllowedOrigin(request);
  const refreshToken = readCookie(request, config.AUTH_COOKIE_NAME);

  if (refreshToken === undefined) {
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }

  try {
    const result = await refreshSession(refreshToken, requestContext(request));
    setRefreshCookie(response, result.refreshToken, result.cookieMaxAgeMs);
    response.status(200).json({
      success: true,
      data: result.response,
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === 'AUTH_INVALID') {
      clearRefreshCookie(response);
    }

    throw error;
  }
});

authRouter.post('/logout', async (request, response) => {
  assertAllowedOrigin(request);
  const refreshToken = readCookie(request, config.AUTH_COOKIE_NAME);
  const loggedOut = await logoutSession(refreshToken);

  if (loggedOut !== null && loggedOut.role === 'admin') {
    await recordAdminAudit(getDb(), {
      action: 'auth.logout',
      category: 'security',
      entityType: 'admin_user',
      entityId: loggedOut.userId,
      summary: 'Admin signed out',
      actor: {
        userId: loggedOut.userId,
        email: loggedOut.email,
        full_name: loggedOut.full_name,
      },
    });
    markRequestAudited();
  }

  clearRefreshCookie(response);
  response.status(204).send();
});

authRouter.get('/session', requireAuth, async (_request, response) => {
  const user = await sessionUser(response.locals.userId as string);

  response.status(200).json({
    success: true,
    data: user,
  });
});

authRouter.post('/resend-verification', async (request, response) => {
  const input = parseBody(resendVerificationRequestSchema, request);
  const result = await resendVerificationEmail(input.email);

  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/verify-email', async (request, response) => {
  assertAllowedOrigin(request);
  const input = parseBody(emailTokenRequestSchema, request);
  const result = await verifyEmailToken(input.token, requestContext(request));

  setRefreshCookie(response, result.refreshToken);
  response.status(200).json({
    success: true,
    data: result.response,
  });
});

authRouter.post('/forgot-password', async (request, response) => {
  const input = parseBody(forgotPasswordRequestSchema, request);
  const result = await requestPasswordReset(input.email);

  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/reset-password', async (request, response) => {
  const input = parseBody(resetPasswordRequestSchema, request);
  const result = await resetPassword(input, requestContext(request));

  clearRefreshCookie(response);
  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/change-password', requireAuth, async (request, response) => {
  const input = parseBody(changePasswordRequestSchema, request);
  const result = await changePassword(response.locals.userId as string, input);

  clearRefreshCookie(response);
  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/invite/accept', async (request, response) => {
  const input = parseBody(acceptInviteRequestSchema, request);
  const result = await acceptAdminInvite(input, requestContext(request));

  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/change-mobile', requireAuth, async (request, response) => {
  const input = parseBody(changeMobileRequestSchema, request);
  const result = await changeMobile(response.locals.userId as string, input);

  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/resend-otp', requireAuth, async (request, response) => {
  const input = parseBody(resendOtpRequestSchema, request);
  const result = await resendOtp(response.locals.userId as string, input);

  response.status(200).json({
    success: true,
    data: result,
  });
});

authRouter.post('/verify-mobile', requireAuth, async (request, response) => {
  const input = parseBody(verifyMobileRequestSchema, request);
  const result = await verifyMobileOtp(
    response.locals.userId as string,
    input,
    readCookie(request, config.AUTH_COOKIE_NAME),
  );

  response.status(200).json({
    success: true,
    data: result,
  });
});
