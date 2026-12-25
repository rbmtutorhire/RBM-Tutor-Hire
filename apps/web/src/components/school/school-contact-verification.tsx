'use client';

import type { SchoolSummary } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Mail, MessageCircle } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';

function VerifiedBadge({ verified }: { verified: boolean }) {
  if (!verified) {
    return (
      <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
        Not verified
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
      <CheckCircle2 aria-hidden="true" className="size-3.5" />
      Verified
    </span>
  );
}

function useCountdown(): [number, (seconds: number) => void] {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (seconds <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setSeconds((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [seconds]);

  return [seconds, setSeconds];
}

export function SchoolContactVerification({ school }: { school: SchoolSummary }) {
  const queryClient = useQueryClient();
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const phoneSectionRef = useRef<HTMLElement>(null);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [watchingEmail, setWatchingEmail] = useState(false);
  const [phoneCooldown, startPhoneCooldown] = useCountdown();
  const [emailCooldown, startEmailCooldown] = useCountdown();

  const blocked = school.is_active === false;
  const verifiedFlow = school.onboarding_version === 2;
  const phone = school.phone?.trim() ?? '';
  const email = school.email?.trim() ?? '';

  const phoneRequest = useMutation({
    mutationFn: () => api.me.school.requestPhoneOtp(),
    onSuccess: () => {
      setPhoneNotice(`Code sent to ${phone} on WhatsApp. It expires in 10 minutes.`);
      startPhoneCooldown(60);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
        startPhoneCooldown(error.retryAfterSeconds);
      }
    },
  });

  const phoneVerify = useMutation({
    mutationFn: (code: string) => api.me.school.verifyPhoneOtp({ otp: code }),
    onSuccess: async () => {
      setOtp('');
      setOtpError(null);
      setPhoneNotice('Contact phone verified.');
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setOtpError(error.message);
      } else {
        setOtpError('The code could not be verified. Try again.');
      }
    },
  });

  useEffect(() => {
    if (!watchingEmail) {
      return;
    }

    if (school.contact_email_verified) {
      setWatchingEmail(false);
      return;
    }

    const poll = window.setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    }, 5000);
    const stopAfter = window.setTimeout(() => setWatchingEmail(false), 5 * 60 * 1000);

    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stopAfter);
    };
  }, [watchingEmail, school.contact_email_verified, queryClient]);

  const emailRequest = useMutation({
    mutationFn: () => api.me.school.requestEmailVerification(),
    onSuccess: async () => {
      setEmailNotice(
        `Verification link sent to ${email}. Open it within 24 hours to verify this contact email.`,
      );
      setWatchingEmail(true);
      startEmailCooldown(60);
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
        startEmailCooldown(error.retryAfterSeconds);
      }
    },
  });

  useEffect(() => {
    if (otpError !== null) {
      revealFirstError(phoneSectionRef.current);
      window.setTimeout(() => {
        document.getElementById('school-phone-otp')?.focus({ preventScroll: true });
      }, 0);
    }
  }, [otpError]);

  function handleVerifyOtp(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!/^\d{6}$/.test(otp)) {
      setOtpError('Enter the six-digit code from WhatsApp.');
      return;
    }

    phoneVerify.mutate(otp);
  }

  const phoneRequestError =
    phoneRequest.error instanceof ApiError ? phoneRequest.error.message : null;
  const emailRequestError =
    emailRequest.error instanceof ApiError ? emailRequest.error.message : null;

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold text-ink">Authorized contact</h2>
        <p className="text-sm text-ink-secondary">
          {verifiedFlow
            ? 'Both the contact phone and the contact email must be verified before you can submit for review.'
            : 'Verifying the contact details is optional for this account. Saving the profile is enough to submit.'}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {blocked ? (
          <Alert variant="warning" title="Verification is paused">
            A blocked school cannot request or confirm contact verification. Contact the admin team.
          </Alert>
        ) : null}

        <section
          ref={phoneSectionRef}
          className="space-y-4 rounded-card border border-line bg-canvas/35 p-4 sm:p-5"
          aria-labelledby="school-phone-verification"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                <MessageCircle aria-hidden="true" className="size-[1.15rem]" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 id="school-phone-verification" className="text-sm font-semibold text-ink">
                  Contact phone
                </h3>
                <p className="break-words text-sm text-ink-secondary">
                  {phone === '' ? 'Save a phone number in school details first.' : phone}
                </p>
              </div>
            </div>
            <VerifiedBadge verified={school.contact_phone_verified} />
          </div>

          {phoneNotice !== null ? (
            <Alert variant="success" title="Phone verification">
              {phoneNotice}
            </Alert>
          ) : null}

          {phoneRequestError !== null ? (
            <Alert variant="error" title="Could not send the code">
              {phoneRequestError}
            </Alert>
          ) : null}

          {school.contact_phone_verified ? null : (
            <div className="space-y-4 rounded-card border border-line bg-surface/70 p-4">
              <p className="text-sm text-ink-secondary">
                Send a six-digit code on WhatsApp, then enter it here to confirm this number.
              </p>
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                loading={phoneRequest.isPending}
                disabled={blocked || phone === '' || phoneCooldown > 0}
                onClick={() => phoneRequest.mutate()}
              >
                {phoneCooldown > 0 ? `Resend code in ${phoneCooldown}s` : 'Send code on WhatsApp'}
              </Button>

              <form
                className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_auto] sm:items-end"
                noValidate
                onSubmit={handleVerifyOtp}
              >
                <FormField
                  id="school-phone-otp"
                  label="Six-digit code"
                  error={otpError ?? undefined}
                  className="w-full"
                >
                  <Input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    disabled={blocked || phoneVerify.isPending}
                    onChange={(event) => {
                      setOtp(event.target.value.replace(/\D/g, '').slice(0, 6));
                      setOtpError(null);
                    }}
                    placeholder="123456"
                    className="tabular-nums tracking-[0.2em]"
                  />
                </FormField>
                <Button
                  type="submit"
                  className="w-full sm:w-auto"
                  loading={phoneVerify.isPending}
                  disabled={blocked || otp.length !== 6}
                >
                  Verify phone
                </Button>
              </form>
            </div>
          )}
        </section>

        <section
          className="space-y-4 rounded-card border border-line bg-canvas/35 p-4 sm:p-5"
          aria-labelledby="school-email-verification"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                <Mail aria-hidden="true" className="size-[1.15rem]" />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 id="school-email-verification" className="text-sm font-semibold text-ink">
                  Contact email
                </h3>
                <p className="break-all text-sm text-ink-secondary">
                  {email === '' ? 'Save a school email in school details first.' : email}
                </p>
              </div>
            </div>
            <VerifiedBadge verified={school.contact_email_verified} />
          </div>

          {emailNotice !== null && !school.contact_email_verified ? (
            <Alert variant="success" title="Check the school inbox">
              {emailNotice}
            </Alert>
          ) : null}

          {watchingEmail && !school.contact_email_verified ? (
            <Alert variant="info" title="Waiting for the link">
              This page checks automatically every few seconds. Open the link in this tab or another
              one and the status updates here.
            </Alert>
          ) : null}

          {emailRequestError !== null ? (
            <Alert variant="error" title="Could not send the email">
              {emailRequestError}
            </Alert>
          ) : null}

          {school.contact_email_verified ? null : (
            <div className="space-y-4 rounded-card border border-line bg-surface/70 p-4">
              <p className="text-sm text-ink-secondary">
                Send a secure link to this inbox. The link expires after 24 hours and can be used
                once.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  loading={emailRequest.isPending}
                  disabled={blocked || email === '' || emailCooldown > 0}
                  onClick={() => emailRequest.mutate()}
                >
                  {emailCooldown > 0
                    ? `Resend link in ${emailCooldown}s`
                    : 'Send verification email'}
                </Button>
                {watchingEmail ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full sm:w-auto"
                    onClick={() => setWatchingEmail(false)}
                  >
                    Stop waiting
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full sm:w-auto"
                    disabled={blocked}
                    onClick={() => void queryClient.invalidateQueries({ queryKey: ['me'] })}
                  >
                    Check now
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
