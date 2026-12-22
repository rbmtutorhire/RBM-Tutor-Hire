'use client';

import { mobileSchema } from '@rbm/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';

import { useAuth } from '@/components/auth-provider';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiError, api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { maskMobile } from '@/lib/routes';
import { nextTeacherOnboardingStep, teacherOnboardingPath } from '@/lib/teacher-onboarding';

import { OnboardingActions } from './onboarding-actions';
import { useOnboardingSaveExit } from './onboarding-save-exit';

const devBypass = process.env.NODE_ENV !== 'production';
const next = nextTeacherOnboardingStep('mobile');

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function OtpInput({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] ?? '');

  function setDigit(index: number, raw: string): void {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const nextValue = [...digits];
    nextValue[index] = digit;
    onChange(nextValue.join(''));

    if (digit !== '' && index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>): void {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);

    if (pasted.length === 0) {
      return;
    }

    event.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, 5)]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>, index: number): void {
    if (event.key === 'Backspace' && digits[index] === '' && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    }

    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    }

    if (event.key === 'ArrowRight' && index < 5) {
      event.preventDefault();
      refs.current[index + 1]?.focus();
    }
  }

  return (
    <div className="space-y-1.5">
      <p id={`${id}-label`} className="text-sm font-semibold text-ink">
        {label}
      </p>
      <div role="group" aria-labelledby={`${id}-label`} className="flex gap-2">
        {digits.map((digit, index) => (
          <Input
            key={index}
            ref={(node) => {
              refs.current[index] = node;
            }}
            id={`${id}-${index}`}
            aria-label={`Digit ${index + 1} of 6`}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            inputMode="numeric"
            maxLength={1}
            pattern="[0-9]*"
            className="h-12 min-w-0 px-0 text-center text-lg font-semibold"
            disabled={disabled}
            value={digit}
            onChange={(event) => setDigit(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onPaste={handlePaste}
          />
        ))}
      </div>
    </div>
  );
}

export function MobileStep() {
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const mobile = user?.mobile ?? '';
  const verified = user?.whatsapp_verified === true;
  const autoSent = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [otp, setOtp] = useState(devBypass ? '123456' : '');
  const [newMobile, setNewMobile] = useState('');
  const [pendingMobile, setPendingMobile] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showChange, setShowChange] = useState(false);

  useEffect(() => {
    if (error !== null) {
      revealFirstError(rootRef.current);
    }
  }, [error]);

  useOnboardingSaveExit(async () => {
    if (!verified) {
      setError('Verify your mobile number before saving and exiting.');
      return;
    }

    router.push('/teacher');
  });

  async function sendCode(target: string, auto = false): Promise<void> {
    if (target.length === 0 || busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await api.auth.resendOtp({ channel: 'whatsapp', mobile: target });
      setCooldown(60);
      setNotice(`We sent a six-digit code to ${maskMobile(target)} on WhatsApp.`);
      setOtp(devBypass ? '123456' : '');
    } catch (sendError) {
      if (auto && sendError instanceof ApiError && sendError.code === 'RATE_LIMITED') {
        setNotice('A code was sent recently. Use it or wait for the resend timer.');
        if (sendError.retryAfterSeconds !== undefined) {
          setCooldown(sendError.retryAfterSeconds);
        }
      } else {
        setError(errorMessage(sendError, 'We could not send the code. Try again.'));
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (verified || mobile.length === 0 || autoSent.current) {
      return;
    }

    autoSent.current = true;
    void sendCode(mobile, true);
  }, [mobile, verified]);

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

  async function verifyInitial(): Promise<void> {
    if (mobile.length === 0 || !/^\d{6}$/.test(otp)) {
      setError('Enter the six-digit code.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await api.auth.verifyMobile({ mobile, otp });
      await refreshUser();
      if (next !== null) {
        router.push(teacherOnboardingPath(next));
      }
    } catch (verifyError) {
      setError(errorMessage(verifyError, 'We could not verify the code. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function requestChange(): Promise<void> {
    const parsed = mobileSchema.safeParse(newMobile);

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid mobile number.');
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const result = await api.auth.changeMobile({ mobile: parsed.data });
      setPendingMobile(result.pending_mobile);
      setOtp(devBypass ? '123456' : '');
      setNotice(`We sent a six-digit code to ${maskMobile(result.pending_mobile)} on WhatsApp.`);
    } catch (changeError) {
      setError(errorMessage(changeError, 'Could not start the change.'));
    } finally {
      setBusy(false);
    }
  }

  async function verifyChange(): Promise<void> {
    if (pendingMobile === null || !/^\d{6}$/.test(otp)) {
      setError('Enter the six-digit code.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await api.auth.verifyMobile({ mobile: pendingMobile, otp });
      await refreshUser();
      setPendingMobile(null);
      setNewMobile('');
      setOtp(devBypass ? '123456' : '');
      setShowChange(false);
      setNotice('Your mobile number is updated and verified.');
    } catch (verifyError) {
      setError(errorMessage(verifyError, 'We could not verify the code. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (!verified) {
    return (
      <div ref={rootRef} className="space-y-6">
        {devBypass ? (
          <Alert variant="info" title="Development mode">
            Use <span className="font-semibold">123456</span> to verify the mobile number.
          </Alert>
        ) : null}
        {notice !== null ? <Alert variant="success">{notice}</Alert> : null}
        {error !== null ? <Alert variant="error">{error}</Alert> : null}

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Current number</h2>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-ink-secondary">
              {mobile.length === 0 ? 'No mobile number is on this account.' : maskMobile(mobile)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Enter the code</h2>
            <p className="text-sm text-ink-secondary">
              We sent a six-digit code to your WhatsApp number.
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            <OtpInput
              id="otp"
              label="Six-digit code"
              value={otp}
              disabled={mobile.length === 0}
              onChange={setOtp}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={busy}
                disabled={cooldown > 0 || mobile.length === 0}
                onClick={() => void sendCode(mobile)}
              >
                Resend code
              </Button>
              <span className="text-ink-muted" aria-live="polite">
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'You can resend now'}
              </span>
            </div>
          </CardContent>
        </Card>

        <OnboardingActions
          previous={null}
          primaryLabel="Verify and continue"
          primaryLoading={busy}
          primaryDisabled={mobile.length === 0}
          hint={
            mobile.length === 0
              ? 'No mobile number is attached to this account.'
              : 'The code expires shortly. Use the newest code if you resend.'
          }
          onPrimary={() => void verifyInitial()}
        />
      </div>
    );
  }

  return (
    <div ref={rootRef} className="space-y-6">
      <Alert variant="success" title="Mobile verified">
        Your WhatsApp number is confirmed.
      </Alert>
      {notice !== null ? <Alert variant="success">{notice}</Alert> : null}
      {error !== null ? <Alert variant="error">{error}</Alert> : null}

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold text-ink">Current number</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-ink-secondary">{maskMobile(mobile)}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowChange((current) => !current)}
          >
            {showChange ? 'Hide mobile change' : 'Change mobile number'}
          </Button>
        </CardContent>
      </Card>

      {showChange ? (
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Change mobile</h2>
            <p className="text-sm text-ink-secondary">
              The new number is not shown as your verified contact until the code is confirmed.
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            {pendingMobile === null ? (
              <>
                <label
                  className="block space-y-1.5 text-sm font-semibold text-ink"
                  htmlFor="new_mobile"
                >
                  New mobile number
                </label>
                <Input
                  id="new_mobile"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={10}
                  value={newMobile}
                  onChange={(event) => setNewMobile(event.target.value.replace(/\D/g, ''))}
                />
                <Button
                  type="button"
                  variant="outline"
                  loading={busy}
                  onClick={() => void requestChange()}
                >
                  Send code
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm text-ink-secondary">
                  Enter the code sent to {maskMobile(pendingMobile)}.
                </p>
                <OtpInput
                  id="change_otp"
                  label="Six-digit code"
                  value={otp}
                  disabled={busy}
                  onChange={setOtp}
                />
                <div className="flex flex-wrap gap-3">
                  <Button type="button" loading={busy} onClick={() => void verifyChange()}>
                    Verify new number
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setPendingMobile(null);
                      setOtp(devBypass ? '123456' : '');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      <OnboardingActions
        previous={null}
        primaryLabel="Continue"
        primaryLoading={busy}
        hint="You can change your number later from your profile."
        onPrimary={() => {
          if (next !== null) {
            router.push(teacherOnboardingPath(next));
          }
        }}
      />
    </div>
  );
}
