'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';

import { AuthCard } from '@/components/auth-card';
import { AuthGuard } from '@/components/auth-guard';
import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { verifyMobileFormSchema, type VerifyMobileFormValues } from '@/lib/auth-schemas';
import { maskMobile, roleHome } from '@/lib/routes';

const devBypass = process.env.NODE_ENV !== 'production';

function VerifyMobileContent() {
  const { user, refreshUser } = useAuth();
  const mobile = user?.mobile ?? '';
  const sentOnce = useRef(false);
  const [cooldown, setCooldown] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [done, setDone] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<VerifyMobileFormValues>({
    resolver: zodResolver(verifyMobileFormSchema),
    defaultValues: { otp: devBypass ? '123456' : '' },
  });

  async function sendCode(auto = false): Promise<void> {
    if (mobile.length === 0 || sending) {
      return;
    }

    setSending(true);
    setApiError(null);
    setNotice(null);

    try {
      await api.auth.resendOtp({ channel: 'whatsapp', mobile });
      setCooldown(60);
      setNotice(`We sent a six-digit code to ${maskMobile(mobile)} on WhatsApp.`);
      reset({ otp: '' });
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not send the code. Try again.');

      if (auto && failure.code === 'RATE_LIMITED') {
        setNotice('A code was sent recently. Use it or wait for the resend timer.');
      } else {
        setApiError(failure);
      }

      if (failure.code === 'RATE_LIMITED' && failure.retryAfterSeconds !== undefined) {
        setCooldown(failure.retryAfterSeconds);
      }
    } finally {
      setSending(false);
    }
  }

  useEffect(() => {
    if (user?.whatsapp_verified === true || mobile.length === 0 || sentOnce.current) {
      return;
    }

    sentOnce.current = true;
    void sendCode(true);
  }, [mobile, user?.whatsapp_verified]);

  useEffect(() => {
    if (cooldown === 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setCooldown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [cooldown]);

  async function onSubmit(values: VerifyMobileFormValues): Promise<void> {
    setApiError(null);

    try {
      await api.auth.verifyMobile({ mobile, otp: values.otp });
      await refreshUser();
      setDone(true);
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'We could not verify the code. Try again.');

      setApiError(failure);

      const fields = fieldErrors(failure);
      if (fields.otp !== undefined) {
        setError('otp', { type: 'server', message: fields.otp });
      }
    }
  }

  if (user?.whatsapp_verified === true || done) {
    return (
      <AuthCard
        title="Mobile verified"
        description="Your WhatsApp number is confirmed. You can continue to your account."
      >
        <Link
          className="font-semibold text-primary underline"
            href={roleHome(user?.role ?? 'teacher', user?.admin)}
        >
          Continue to your account
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Verify your mobile"
      description={
        mobile.length === 0
          ? 'No mobile number is on this account. Contact support to add one.'
          : `Enter the six-digit code sent to ${maskMobile(mobile)} on WhatsApp.`
      }
      footer={
        <p>
          <Link
            className="font-semibold text-primary underline"
          href={roleHome(user?.role ?? 'teacher', user?.admin)}
          >
            Skip for now
          </Link>
        </p>
      }
    >
      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        {devBypass ? (
          <Alert variant="info" title="Development mode">
            Use <span className="font-semibold">123456</span> to verify the mobile number.
          </Alert>
        ) : null}
        {notice !== null ? <Alert variant="success">{notice}</Alert> : null}
        {apiError !== null ? <VerifyMobileAlert error={apiError} /> : null}

        <FormField id="otp" label="Six-digit code" error={errors.otp?.message}>
          <Input
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            pattern="[0-9]*"
            placeholder="000000"
            className="tracking-[0.35em]"
            disabled={mobile.length === 0}
            {...register('otp')}
          />
        </FormField>

        <Button
          className="w-full"
          size="lg"
          type="submit"
          loading={isSubmitting}
          disabled={mobile.length === 0}
        >
          Verify mobile
        </Button>

        <div className="flex items-center justify-between gap-3 text-sm">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void sendCode()}
            loading={sending}
            disabled={cooldown > 0 || mobile.length === 0}
          >
            Resend code
          </Button>
          <span className="text-ink-muted" aria-live="polite">
            {cooldown > 0 ? `Resend in ${cooldown}s` : 'You can resend now'}
          </span>
        </div>
      </form>
    </AuthCard>
  );
}

function VerifyMobileAlert({ error }: { error: ApiError }) {
  if (error.code === 'OTP_INVALID') {
    return (
      <Alert variant="error">That code is not correct. Check the message and try again.</Alert>
    );
  }

  if (error.code === 'OTP_EXPIRED') {
    return (
      <Alert variant="warning" title="Code expired">
        Request a new code below.
      </Alert>
    );
  }

  if (error.code === 'RATE_LIMITED') {
    return (
      <Alert variant="warning" title="Too many attempts">
        Wait a little before requesting another code.
      </Alert>
    );
  }

  if (error.code === 'FORBIDDEN') {
    return (
      <Alert variant="error" title="Mobile mismatch">
        This code is for a different mobile number than the one on your account.
      </Alert>
    );
  }

  return (
    <Alert variant="error" title="Could not verify the code">
      <p>{error.message}</p>
      {error.requestId !== undefined ? (
        <p className="mt-1 text-xs">Request ID: {error.requestId}</p>
      ) : null}
    </Alert>
  );
}

export default function VerifyMobilePage() {
  return (
    <AuthGuard>
      <VerifyMobileContent />
    </AuthGuard>
  );
}
