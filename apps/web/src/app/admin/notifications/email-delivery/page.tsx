'use client';

import type {
  EmailDeliverySettings,
  EmailDeliverySettingsUpdate,
  EmailProvider,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';

const emailDeliverySettingsQueryKey = ['admin', 'email-delivery-settings'] as const;

type CredentialKey = 'resend_api_key' | 'ses_access_key_id' | 'ses_secret_access_key';

type ClearedCredentials = Record<CredentialKey, boolean>;

const noCredentialsCleared: ClearedCredentials = {
  resend_api_key: false,
  ses_access_key_id: false,
  ses_secret_access_key: false,
};

type EmailDeliveryForm = {
  provider: EmailProvider;
  from_address: string;
  resend_api_key: string;
  ses_region: string;
  ses_access_key_id: string;
  ses_secret_access_key: string;
};

const providerLabels: Record<EmailProvider, string> = {
  resend: 'Resend',
  ses: 'Amazon SES',
};

function settingsToForm(settings: EmailDeliverySettings): EmailDeliveryForm {
  return {
    provider: settings.provider,
    from_address: settings.from_address ?? '',
    resend_api_key: '',
    ses_region: settings.ses_region ?? '',
    ses_access_key_id: '',
    ses_secret_access_key: '',
  };
}

function sourceLabel(settings: EmailDeliverySettings, key: string): string {
  return `Source: ${settings.sources[key] ?? 'default'}`;
}

function apiMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Email delivery settings could not be saved.';
}

function credentialAvailable(
  configured: boolean,
  cleared: boolean,
  value: string,
  source: EmailDeliverySettings['sources'][string] | undefined,
): boolean {
  if (value.trim().length > 0) {
    return true;
  }

  if (!configured) {
    return false;
  }

  return !cleared || source === 'env';
}

function CredentialField({
  id,
  label,
  configured,
  masked,
  source,
  value,
  cleared,
  error,
  disabled,
  onChange,
  onClearChange,
}: {
  id: string;
  label: string;
  configured: boolean;
  masked: string | null;
  source: string;
  value: string;
  cleared: boolean;
  error?: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onClearChange: (cleared: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      <FormField
        id={id}
        label={label}
        error={error}
        hint={
          cleared
            ? `Will be cleared on save and fall back to env or remain unset. ${source}`
            : configured
              ? `Configured as ${masked ?? 'a hidden value'}. Leave blank to keep it. ${source}`
              : `Not configured. Enter a value to configure it. ${source}`
        }
      >
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          maxLength={500}
          value={cleared ? '' : value}
          disabled={disabled || cleared}
          placeholder={
            cleared
              ? 'Stored value will be cleared'
              : configured
                ? 'Leave blank to keep current value'
                : 'Not configured'
          }
          onChange={(event) => onChange(event.target.value)}
        />
      </FormField>
      {configured ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink-secondary">
          <input
            type="checkbox"
            className="size-5 rounded border-line-strong"
            checked={cleared}
            disabled={disabled}
            onChange={(event) => {
              if (event.target.checked) {
                onChange('');
              }

              onClearChange(event.target.checked);
            }}
          />
          Clear stored credential
        </label>
      ) : null}
    </div>
  );
}

export default function EmailDeliverySettingsPage() {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [form, setForm] = useState<EmailDeliveryForm | null>(null);
  const [baseline, setBaseline] = useState<EmailDeliveryForm | null>(null);
  const [clearedCredentials, setClearedCredentials] =
    useState<ClearedCredentials>(noCredentialsCleared);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const settingsQuery = useQuery({
    queryKey: emailDeliverySettingsQueryKey,
    queryFn: () => api.admin.notifications.getEmailDeliverySettings(),
  });

  useEffect(() => {
    if (settingsQuery.data !== undefined && form === null) {
      const next = settingsToForm(settingsQuery.data);
      setForm(next);
      setBaseline(next);
      setErrors({});
    }
  }, [settingsQuery.data, form]);

  const dirty =
    form !== null &&
    baseline !== null &&
    (JSON.stringify(form) !== JSON.stringify(baseline) ||
      Object.values(clearedCredentials).some(Boolean));

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const saveMutation = useMutation({
    mutationFn: (body: EmailDeliverySettingsUpdate) =>
      api.admin.notifications.updateEmailDeliverySettings(body),
    onSuccess: async (settings) => {
      const next = settingsToForm(settings);
      setSaveError(null);
      setErrors({});
      setForm(next);
      setBaseline(next);
      setClearedCredentials(noCredentialsCleared);
      success('Email delivery settings saved');
      await queryClient.invalidateQueries({ queryKey: emailDeliverySettingsQueryKey });
    },
    onError: (error) => {
      setErrors(fieldErrors(error));
      setSaveError(apiMessage(error));
    },
  });

  useEffect(() => {
    if (saveError !== null) {
      revealFirstError(formRef.current);
    }
  }, [saveError, errors]);

  function setField<K extends keyof EmailDeliveryForm>(
    key: K,
    value: EmailDeliveryForm[K],
  ): void {
    setForm((current) => (current === null ? current : { ...current, [key]: value }));
    setSaveError(null);
    setErrors((current) => {
      if (current[key] === undefined) {
        return current;
      }

      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function setCredentialCleared(key: CredentialKey, cleared: boolean): void {
    setClearedCredentials((current) => ({ ...current, [key]: cleared }));
    setSaveError(null);
  }

  function buildUpdate(settingsForm: EmailDeliveryForm): EmailDeliverySettingsUpdate | null {
    const nextErrors: Record<string, string> = {};
    const fromAddress = settingsForm.from_address.trim();

    if (fromAddress.length < 3) {
      nextErrors.from_address = 'Enter the sender From address.';
    }

    const sesRegion = settingsForm.ses_region.trim();

    if (
      sesRegion !== '' &&
      (sesRegion.length < 3 ||
        sesRegion.length > 32 ||
        !/^[a-z0-9-]+$/.test(sesRegion))
    ) {
      nextErrors.ses_region = 'Use an AWS region such as ap-south-1.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSaveError('Fix the highlighted fields before saving.');
      return null;
    }

    const body: EmailDeliverySettingsUpdate = {
      provider: settingsForm.provider,
      from_address: fromAddress,
      ses_region: sesRegion === '' ? null : sesRegion,
    };

    for (const key of [
      'resend_api_key',
      'ses_access_key_id',
      'ses_secret_access_key',
    ] as const) {
      if (clearedCredentials[key]) {
        body[key] = null;
        continue;
      }

      const value = settingsForm[key].trim();

      if (value !== '') {
        body[key] = value;
      }
    }

    return body;
  }

  function handleSubmit(): void {
    if (form === null || saveMutation.isPending) {
      return;
    }

    const body = buildUpdate(form);

    if (body !== null) {
      setSaveError(null);
      saveMutation.mutate(body);
    }
  }

  const settings = settingsQuery.data;
  const saving = saveMutation.isPending;
  const selectedProvider = form?.provider ?? settings?.provider ?? 'resend';
  const draftFromReady = (form?.from_address.trim().length ?? 0) >= 3;
  const draftResendReady =
    form !== null &&
    draftFromReady &&
    credentialAvailable(
      settings?.resend_api_key.configured ?? false,
      clearedCredentials.resend_api_key,
      form.resend_api_key,
      settings?.sources.resend_api_key,
    );
  const draftSesReady =
    form !== null &&
    draftFromReady &&
    form.ses_region.trim() !== '' &&
    credentialAvailable(
      settings?.ses_access_key_id.configured ?? false,
      clearedCredentials.ses_access_key_id,
      form.ses_access_key_id,
      settings?.sources.ses_access_key_id,
    ) &&
    credentialAvailable(
      settings?.ses_secret_access_key.configured ?? false,
      clearedCredentials.ses_secret_access_key,
      form.ses_secret_access_key,
      settings?.sources.ses_secret_access_key,
    );
  const draftReady = selectedProvider === 'ses' ? draftSesReady : draftResendReady;

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <header className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              Notifications
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-ink">Email delivery</h1>
            <p className="max-w-3xl text-sm text-ink-secondary">
              Choose the global provider used for all transactional email. New attempts, pending
              rows and manual retries use the active provider; switching does not requeue failed
              emails.
            </p>
          </header>

          <Alert variant="info" title="How delivery readiness works">
            Email requires an active template with a subject and body. If the selected provider
            is not fully configured, no provider call is made and pending email rows wait. There
            is no automatic fallback to the other provider. Credentials are encrypted at rest and
            only masked values are shown.
          </Alert>

          {settingsQuery.isPending ? (
            <PageLoader label="Loading email delivery settings" />
          ) : settingsQuery.isError ? (
            <Alert variant="error" title="Email delivery settings could not be loaded">
              <p>{apiMessage(settingsQuery.error)}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void settingsQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : settings === undefined || form === null ? null : (
            <>
              <Alert
                variant={settings.is_configured ? 'success' : 'warning'}
                title={
                  settings.is_configured
                    ? `${providerLabels[settings.provider]} is configured`
                    : `${providerLabels[settings.provider]} is not configured`
                }
              >
                {settings.is_configured
                  ? 'Pending emails and retries can use the active provider.'
                  : 'No provider call will be made. Pending email rows remain pending until the active provider is configured.'}
              </Alert>

              <form
                ref={formRef}
                className="space-y-6"
                onSubmit={(event) => {
                  event.preventDefault();
                  handleSubmit();
                }}
              >
                {saveError !== null ? (
                  <Alert variant="error" title="Email delivery settings were not saved">
                    {saveError}
                  </Alert>
                ) : null}

                <Card>
                  <CardHeader>
                    <h2 className="text-base font-semibold text-ink">Provider</h2>
                    <p className="text-sm text-ink-secondary">
                      The active provider applies to every transactional email. Existing failed
                      notifications are not retried automatically when the provider changes.
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <FormField
                      id="email-delivery-provider"
                      label="Email provider"
                      error={errors.provider}
                      hint="Resend or Amazon SES. Only the selected provider is called."
                    >
                      <Select
                        id="email-delivery-provider"
                        value={form.provider}
                        disabled={saving}
                        onChange={(event) =>
                          setField('provider', event.target.value as EmailProvider)
                        }
                      >
                        <option value="resend">Resend</option>
                        <option value="ses">Amazon SES</option>
                      </Select>
                    </FormField>

                    <FormField
                      id="email-delivery-from-address"
                      label="From address"
                      error={errors.from_address}
                      hint={`Sender used by both providers. ${sourceLabel(settings, 'from_address')}`}
                    >
                      <Input
                        id="email-delivery-from-address"
                        type="text"
                        inputMode="email"
                        autoComplete="email"
                        maxLength={320}
                        value={form.from_address}
                        disabled={saving}
                        placeholder="RBMTutorHire <no-reply@example.com>"
                        onChange={(event) => setField('from_address', event.target.value)}
                      />
                    </FormField>
                  </CardContent>
                </Card>

                <div className="grid gap-6 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <h2 className="text-base font-semibold text-ink">Resend</h2>
                      <p className="text-sm text-ink-secondary">
                        API key used when Resend is the active provider.
                      </p>
                    </CardHeader>
                    <CardContent>
                      <CredentialField
                        id="email-delivery-resend-api-key"
                        label="Resend API key"
                        configured={settings.resend_api_key.configured}
                        masked={settings.resend_api_key.masked}
                        source={sourceLabel(settings, 'resend_api_key')}
                        value={form.resend_api_key}
                        cleared={clearedCredentials.resend_api_key}
                        error={errors.resend_api_key}
                        disabled={saving}
                        onChange={(value) => setField('resend_api_key', value)}
                        onClearChange={(cleared) =>
                          setCredentialCleared('resend_api_key', cleared)
                        }
                      />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <h2 className="text-base font-semibold text-ink">Amazon SES</h2>
                      <p className="text-sm text-ink-secondary">
                        AWS credentials used when Amazon SES is the active provider.
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <FormField
                        id="email-delivery-ses-region"
                        label="AWS region"
                        error={errors.ses_region}
                        hint={`Region for the SES API endpoint. ${sourceLabel(settings, 'ses_region')}`}
                      >
                        <Input
                          id="email-delivery-ses-region"
                          type="text"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={32}
                          value={form.ses_region}
                          disabled={saving}
                          placeholder="ap-south-1"
                          onChange={(event) => setField('ses_region', event.target.value)}
                        />
                      </FormField>

                      <CredentialField
                        id="email-delivery-ses-access-key-id"
                        label="AWS access key ID"
                        configured={settings.ses_access_key_id.configured}
                        masked={settings.ses_access_key_id.masked}
                        source={sourceLabel(settings, 'ses_access_key_id')}
                        value={form.ses_access_key_id}
                        cleared={clearedCredentials.ses_access_key_id}
                        error={errors.ses_access_key_id}
                        disabled={saving}
                        onChange={(value) => setField('ses_access_key_id', value)}
                        onClearChange={(cleared) =>
                          setCredentialCleared('ses_access_key_id', cleared)
                        }
                      />

                      <CredentialField
                        id="email-delivery-ses-secret-access-key"
                        label="AWS secret access key"
                        configured={settings.ses_secret_access_key.configured}
                        masked={settings.ses_secret_access_key.masked}
                        source={sourceLabel(settings, 'ses_secret_access_key')}
                        value={form.ses_secret_access_key}
                        cleared={clearedCredentials.ses_secret_access_key}
                        error={errors.ses_secret_access_key}
                        disabled={saving}
                        onChange={(value) => setField('ses_secret_access_key', value)}
                        onClearChange={(cleared) =>
                          setCredentialCleared('ses_secret_access_key', cleared)
                        }
                      />
                    </CardContent>
                  </Card>
                </div>

                {dirty && !draftReady ? (
                  <Alert
                    variant="warning"
                    title={`${providerLabels[selectedProvider]} may be unconfigured`}
                  >
                    If the selected provider is not fully configured after saving, no provider
                    call will be made for email. Pending email rows will remain pending until it
                    is fully configured.
                  </Alert>
                ) : null}

                <div className="flex flex-col gap-3 border-t border-line bg-surface pt-4 md:sticky md:bottom-0 md:z-10 md:-mx-1 md:px-1 md:py-4">
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-ink-muted" role="status">
                      {dirty ? 'Unsaved changes' : 'All changes saved'}
                    </p>
                    <Button
                      type="submit"
                      className="min-h-11 w-full sm:w-auto"
                      loading={saving}
                      disabled={!dirty || saving}
                    >
                      Save changes
                    </Button>
                  </div>
                </div>
              </form>
            </>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
