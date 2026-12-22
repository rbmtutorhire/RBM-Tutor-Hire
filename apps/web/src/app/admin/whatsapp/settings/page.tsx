'use client';

import type {
  WhatsappSettings,
  WhatsappSettingsUpdate,
  WhatsappTemplateListQuery,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { WhatsappAudienceManager } from '@/components/whatsapp/whatsapp-audience-manager';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { whatsappAccountQueryKey, whatsappQueryKey } from '@/lib/whatsapp-query-keys';
import { revealFirstError } from '@/lib/form-feedback';

const numericFields = [
  { key: 'send_rate_per_second', label: 'Send rate per second', min: 1, max: 80 },
  { key: 'send_burst', label: 'Burst', min: 1, max: 80 },
  { key: 'drip_interval_ms', label: 'Drip interval (ms)', min: 1000, max: 30000 },
  { key: 'window_hours', label: 'Customer-service window (hours)', min: 1, max: 168 },
  { key: 'same_number_min_gap_seconds', label: 'Same-number gap (seconds)', min: 1, max: 300 },
  { key: 'marketing_cap_hours', label: 'Marketing cap (hours)', min: 1, max: 168 },
  { key: 'warmup_day1_cap', label: 'Warm-up day 1 cap', min: 1, max: 100000 },
  { key: 'warmup_day2_cap', label: 'Warm-up day 2 cap', min: 1, max: 100000 },
  { key: 'warmup_mid_cap', label: 'Warm-up mid cap', min: 1, max: 100000 },
] as const;

type NumericKey = (typeof numericFields)[number]['key'];

type SettingsForm = {
  promotional_words: string[];
  short_link_domains: string[];
  optout_words: string[];
  optin_words: string[];
  optout_template_id: string;
  optin_template_id: string;
  warmup_started_at: string;
  whatsapp_phone_number_id: string;
  whatsapp_waba_id: string;
  whatsapp_access_token: string;
  whatsapp_app_secret: string;
  whatsapp_verify_token: string;
  meta_graph_version: string;
} & Record<NumericKey, string>;

type CredentialKey = 'whatsapp_access_token' | 'whatsapp_app_secret' | 'whatsapp_verify_token';

type ClearedCredentials = Record<CredentialKey, boolean>;

const noCredentialsCleared: ClearedCredentials = {
  whatsapp_access_token: false,
  whatsapp_app_secret: false,
  whatsapp_verify_token: false,
};

const templateQuery: WhatsappTemplateListQuery = {
  status: 'approved',
  category: 'UTILITY',
  page: 1,
  limit: 200,
};

function istDatePart(iso: string | null): string {
  if (iso === null) {
    return '';
  }

  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const values = new Map(parts.map((part) => [part.type, part.value]));

  return `${values.get('year') ?? '0000'}-${values.get('month') ?? '01'}-${values.get('day') ?? '01'}`;
}

function settingsToForm(settings: WhatsappSettings): SettingsForm {
  return {
    promotional_words: settings.promotional_words,
    short_link_domains: settings.short_link_domains,
    optout_words: settings.optout_words,
    optin_words: settings.optin_words,
    optout_template_id: settings.optout_template_id ?? '',
    optin_template_id: settings.optin_template_id ?? '',
    send_rate_per_second: String(settings.send_rate_per_second),
    send_burst: String(settings.send_burst),
    drip_interval_ms: String(settings.drip_interval_ms),
    window_hours: String(settings.window_hours),
    same_number_min_gap_seconds: String(settings.same_number_min_gap_seconds),
    marketing_cap_hours: String(settings.marketing_cap_hours),
    warmup_day1_cap: String(settings.warmup_day1_cap),
    warmup_day2_cap: String(settings.warmup_day2_cap),
    warmup_mid_cap: String(settings.warmup_mid_cap),
    warmup_started_at: istDatePart(settings.warmup_started_at),
    whatsapp_phone_number_id: settings.whatsapp_phone_number_id ?? '',
    whatsapp_waba_id: settings.whatsapp_waba_id ?? '',
    whatsapp_access_token: '',
    whatsapp_app_secret: '',
    whatsapp_verify_token: '',
    meta_graph_version: settings.meta_graph_version,
  };
}

function sourceLabel(settings: WhatsappSettings, key: string): string {
  return `Source: ${settings.sources[key] ?? 'default'}`;
}

function apiMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The settings could not be saved.';
}

function normalizeList(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const trimmed = value.trim();
    const key = trimmed.toLowerCase();

    if (trimmed !== '' && !seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }

  return result;
}

function TagListEditor({
  id,
  label,
  source,
  values,
  placeholder,
  maxLength,
  error,
  onChange,
}: {
  id: string;
  label: string;
  source: string;
  values: string[];
  placeholder: string;
  maxLength: number;
  error?: string;
  onChange: (values: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const helpId = `${id}-help`;

  function addDraft(): void {
    const value = draft.trim();

    if (value === '') {
      return;
    }

    if (value.length > maxLength) {
      return;
    }

    if (!values.some((item) => item.toLowerCase() === value.toLowerCase())) {
      onChange([...values, value]);
    }

    setDraft('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      addDraft();
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-ink-muted">{source}</span>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          value={draft}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-describedby={helpId}
          aria-invalid={error === undefined ? undefined : true}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={addDraft}
        />
        <Button type="button" variant="outline" className="min-h-11 shrink-0" onClick={addDraft}>
          <Plus aria-hidden="true" className="size-4" />
          Add
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {values.length === 0 ? (
          <span className="text-sm text-ink-muted">Empty</span>
        ) : (
          values.map((value) => (
            <span
              key={value}
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-subtle pl-3 text-sm text-ink-secondary"
            >
              {value}
              <button
                type="button"
                aria-label={`Remove ${value}`}
                className="inline-flex size-11 items-center justify-center rounded-full hover:bg-line"
                onClick={() => onChange(values.filter((item) => item !== value))}
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))
        )}
      </div>
      <p id={helpId} className="text-xs text-ink-muted">
        Press Enter or Add. Values are trimmed and duplicates are ignored.
      </p>
      {error !== undefined ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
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
            ? `Will be cleared on save. The value falls back to env or remains unset. ${source}`
            : configured
              ? `Configured as ${masked ?? 'a hidden value'}. Leave blank to keep it. ${source}`
              : `Not configured. Leave blank to use env or remain unset. ${source}`
        }
      >
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          value={cleared ? '' : value}
          disabled={cleared}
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

export default function WhatsAppSettingsPage() {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [baseline, setBaseline] = useState<SettingsForm | null>(null);
  const [clearedCredentials, setClearedCredentials] =
    useState<ClearedCredentials>(noCredentialsCleared);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const settingsQuery = useQuery({
    queryKey: whatsappAccountQueryKey('settings'),
    queryFn: () => api.admin.whatsapp.settings.get(),
  });

  const templatesQuery = useQuery({
    queryKey: whatsappQueryKey('templates', templateQuery),
    queryFn: () => api.admin.whatsapp.templates.list(templateQuery),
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
    mutationFn: (body: WhatsappSettingsUpdate) => api.admin.whatsapp.settings.update(body),
    onSuccess: async (settings) => {
      const next = settingsToForm(settings);
      setSaveError(null);
      setErrors({});
      setForm(next);
      setBaseline(next);
      setClearedCredentials(noCredentialsCleared);
      success('Settings saved');
      await queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'settings'] });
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

  function setField<K extends keyof SettingsForm>(key: K, value: SettingsForm[K]): void {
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

  function buildUpdate(settingsForm: SettingsForm): WhatsappSettingsUpdate | null {
    const nextErrors: Record<string, string> = {};

    for (const field of numericFields) {
      const raw = settingsForm[field.key].trim();
      const value = Number(raw);

      if (raw === '' || !Number.isInteger(value) || value < field.min || value > field.max) {
        nextErrors[field.key] = `Enter a whole number from ${field.min} to ${field.max}.`;
      }
    }

    if (normalizeList(settingsForm.optout_words).length === 0) {
      nextErrors.optout_words = 'Add at least one opt-out word.';
    }

    if (normalizeList(settingsForm.optin_words).length === 0) {
      nextErrors.optin_words = 'Add at least one opt-in word.';
    }

    const graphVersion = settingsForm.meta_graph_version.trim();

    if (!/^v[0-9]+\.[0-9]+$/.test(graphVersion)) {
      nextErrors.meta_graph_version = 'Use a version such as v21.0.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSaveError('Fix the highlighted fields before saving.');
      return null;
    }

    const numbers = Object.fromEntries(
      numericFields.map((field) => [field.key, Number(settingsForm[field.key])]),
    ) as Record<NumericKey, number>;

    const body: WhatsappSettingsUpdate = {
      ...numbers,
      promotional_words: normalizeList(settingsForm.promotional_words),
      short_link_domains: normalizeList(settingsForm.short_link_domains),
      optout_words: normalizeList(settingsForm.optout_words),
      optin_words: normalizeList(settingsForm.optin_words),
      optout_template_id:
        settingsForm.optout_template_id === '' ? null : settingsForm.optout_template_id,
      optin_template_id:
        settingsForm.optin_template_id === '' ? null : settingsForm.optin_template_id,
      warmup_started_at:
        settingsForm.warmup_started_at === ''
          ? null
          : `${settingsForm.warmup_started_at}T00:00:00+05:30`,
      whatsapp_phone_number_id:
        settingsForm.whatsapp_phone_number_id.trim() === ''
          ? null
          : settingsForm.whatsapp_phone_number_id.trim(),
      whatsapp_waba_id:
        settingsForm.whatsapp_waba_id.trim() === '' ? null : settingsForm.whatsapp_waba_id.trim(),
      meta_graph_version: graphVersion,
    };

    if (clearedCredentials.whatsapp_access_token) {
      body.whatsapp_access_token = null;
    } else if (settingsForm.whatsapp_access_token.trim() !== '') {
      body.whatsapp_access_token = settingsForm.whatsapp_access_token.trim();
    }

    if (clearedCredentials.whatsapp_app_secret) {
      body.whatsapp_app_secret = null;
    } else if (settingsForm.whatsapp_app_secret.trim() !== '') {
      body.whatsapp_app_secret = settingsForm.whatsapp_app_secret.trim();
    }

    if (clearedCredentials.whatsapp_verify_token) {
      body.whatsapp_verify_token = null;
    } else if (settingsForm.whatsapp_verify_token.trim() !== '') {
      body.whatsapp_verify_token = settingsForm.whatsapp_verify_token.trim();
    }

    return body;
  }

  function handleSubmit(): void {
    if (form === null) {
      return;
    }

    const body = buildUpdate(form);

    if (body !== null) {
      setSaveError(null);
      saveMutation.mutate(body);
    }
  }

  const settings = settingsQuery.data;
  const templateOptions = [
    { value: '', label: 'No acknowledgement template' },
    ...(templatesQuery.data?.items ?? []).map((template) => ({
      value: template.template_id,
      label: `${template.name} (${template.language})`,
    })),
  ];

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <header className="space-y-1">
            <h1 className="text-2xl font-semibold text-ink">WhatsApp settings</h1>
            <p className="text-sm text-ink-secondary">
              Each resolved value shows whether it comes from saved settings, environment or the
              built-in default.
            </p>
          </header>

          <WhatsappAudienceManager />

          {settingsQuery.isPending ? (
            <div className="space-y-4" aria-busy="true" aria-label="Loading settings">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="h-44 animate-pulse rounded-card bg-subtle" />
              ))}
            </div>
          ) : settingsQuery.isError ? (
            <Alert variant="error" title="Settings could not be loaded">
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
            <form
              ref={formRef}
              className="space-y-6 pb-24"
              onSubmit={(event) => {
                event.preventDefault();
                handleSubmit();
              }}
            >
              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Acknowledgement templates</h2>
                  <p className="text-sm text-ink-secondary">
                    Only approved UTILITY templates in the selected audience can be used for STOP
                    and START replies.
                  </p>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="settings-optout-template"
                    label="Opt-out acknowledgement"
                    hint={sourceLabel(settings, 'optout_template_id')}
                    error={errors.optout_template_id}
                  >
                    <SearchableSelect
                      id="settings-optout-template"
                      value={form.optout_template_id}
                      onChange={(value) => setField('optout_template_id', value)}
                      options={templateOptions}
                      placeholder="Choose an approved template"
                      searchPlaceholder="Search approved templates"
                      emptyMessage="No approved UTILITY templates."
                      disabled={templatesQuery.isPending}
                    />
                  </FormField>
                  <FormField
                    id="settings-optin-template"
                    label="Opt-in acknowledgement"
                    hint={sourceLabel(settings, 'optin_template_id')}
                    error={errors.optin_template_id}
                  >
                    <SearchableSelect
                      id="settings-optin-template"
                      value={form.optin_template_id}
                      onChange={(value) => setField('optin_template_id', value)}
                      options={templateOptions}
                      placeholder="Choose an approved template"
                      searchPlaceholder="Search approved templates"
                      emptyMessage="No approved UTILITY templates."
                      disabled={templatesQuery.isPending}
                    />
                  </FormField>
                  {templatesQuery.isError ? (
                    <Alert variant="error" title="Templates could not be loaded">
                      <p>{apiMessage(templatesQuery.error)}</p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11"
                        onClick={() => void templatesQuery.refetch()}
                      >
                        Retry
                      </Button>
                    </Alert>
                  ) : null}
                  {templatesQuery.data?.items.length === 0 ? (
                    <Alert variant="info">
                      No approved UTILITY templates are available yet. Acknowledgements stay off
                      until one is approved.
                    </Alert>
                  ) : null}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Opt-out and opt-in words</h2>
                  <p className="text-sm text-ink-secondary">
                    Matching is the whole trimmed message, case-insensitive, without stripping
                    punctuation.
                  </p>
                </CardHeader>
                <CardContent className="space-y-6">
                  <TagListEditor
                    id="settings-optout-words"
                    label="Opt-out words"
                    source={sourceLabel(settings, 'optout_words')}
                    values={form.optout_words}
                    placeholder="e.g. STOP"
                    maxLength={100}
                    error={errors.optout_words}
                    onChange={(values) => setField('optout_words', values)}
                  />
                  <TagListEditor
                    id="settings-optin-words"
                    label="Opt-in words"
                    source={sourceLabel(settings, 'optin_words')}
                    values={form.optin_words}
                    placeholder="e.g. START"
                    maxLength={100}
                    error={errors.optin_words}
                    onChange={(values) => setField('optin_words', values)}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Content warnings</h2>
                  <p className="text-sm text-ink-secondary">
                    These words and domains only trigger template advice. Empty means no warning.
                  </p>
                </CardHeader>
                <CardContent className="space-y-6">
                  <TagListEditor
                    id="settings-promotional-words"
                    label="Promotional words"
                    source={sourceLabel(settings, 'promotional_words')}
                    values={form.promotional_words}
                    placeholder="e.g. sale"
                    maxLength={100}
                    error={errors.promotional_words}
                    onChange={(values) => setField('promotional_words', values)}
                  />
                  <TagListEditor
                    id="settings-short-link-domains"
                    label="Short-link domains"
                    source={sourceLabel(settings, 'short_link_domains')}
                    values={form.short_link_domains}
                    placeholder="e.g. bit.ly"
                    maxLength={255}
                    error={errors.short_link_domains}
                    onChange={(values) => setField('short_link_domains', values)}
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Sending limits</h2>
                  <p className="text-sm text-ink-secondary">
                    Limits apply to outbound delivery. There is no batch-size setting.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {numericFields.map((field) => (
                      <FormField
                        key={field.key}
                        id={`settings-${field.key}`}
                        label={field.label}
                        hint={sourceLabel(settings, field.key)}
                        error={errors[field.key]}
                      >
                        <Input
                          id={`settings-${field.key}`}
                          type="number"
                          inputMode="numeric"
                          min={field.min}
                          max={field.max}
                          step={1}
                          value={form[field.key]}
                          onChange={(event) => setField(field.key, event.target.value)}
                        />
                      </FormField>
                    ))}
                    <FormField
                      id="settings-warmup-started-at"
                      label="Warm-up start date (IST)"
                      optional
                      hint={sourceLabel(settings, 'warmup_started_at')}
                      error={errors.warmup_started_at}
                    >
                      <Input
                        id="settings-warmup-started-at"
                        type="date"
                        value={form.warmup_started_at}
                        onChange={(event) => setField('warmup_started_at', event.target.value)}
                      />
                    </FormField>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Meta configuration</h2>
                  <p className="text-sm text-ink-secondary">
                    Stored credentials are masked after saving and are never rendered in full.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="settings-phone-number-id"
                      label="Phone number ID"
                      optional
                      hint={sourceLabel(settings, 'whatsapp_phone_number_id')}
                      error={errors.whatsapp_phone_number_id}
                    >
                      <Input
                        id="settings-phone-number-id"
                        value={form.whatsapp_phone_number_id}
                        maxLength={100}
                        onChange={(event) =>
                          setField('whatsapp_phone_number_id', event.target.value)
                        }
                      />
                    </FormField>
                    <FormField
                      id="settings-waba-id"
                      label="WABA ID"
                      optional
                      hint={sourceLabel(settings, 'whatsapp_waba_id')}
                      error={errors.whatsapp_waba_id}
                    >
                      <Input
                        id="settings-waba-id"
                        value={form.whatsapp_waba_id}
                        maxLength={100}
                        onChange={(event) => setField('whatsapp_waba_id', event.target.value)}
                      />
                    </FormField>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <CredentialField
                      id="settings-access-token"
                      label="Access token"
                      configured={settings.whatsapp_access_token.configured}
                      masked={settings.whatsapp_access_token.masked}
                      source={sourceLabel(settings, 'whatsapp_access_token')}
                      value={form.whatsapp_access_token}
                      cleared={clearedCredentials.whatsapp_access_token}
                      error={errors.whatsapp_access_token}
                      onChange={(value) => setField('whatsapp_access_token', value)}
                      onClearChange={(cleared) =>
                        setCredentialCleared('whatsapp_access_token', cleared)
                      }
                    />
                    <CredentialField
                      id="settings-app-secret"
                      label="App secret"
                      configured={settings.whatsapp_app_secret.configured}
                      masked={settings.whatsapp_app_secret.masked}
                      source={sourceLabel(settings, 'whatsapp_app_secret')}
                      value={form.whatsapp_app_secret}
                      cleared={clearedCredentials.whatsapp_app_secret}
                      error={errors.whatsapp_app_secret}
                      onChange={(value) => setField('whatsapp_app_secret', value)}
                      onClearChange={(cleared) =>
                        setCredentialCleared('whatsapp_app_secret', cleared)
                      }
                    />
                    <CredentialField
                      id="settings-verify-token"
                      label="Webhook verify token"
                      configured={settings.whatsapp_verify_token.configured}
                      masked={settings.whatsapp_verify_token.masked}
                      source={sourceLabel(settings, 'whatsapp_verify_token')}
                      value={form.whatsapp_verify_token}
                      cleared={clearedCredentials.whatsapp_verify_token}
                      error={errors.whatsapp_verify_token}
                      onChange={(value) => setField('whatsapp_verify_token', value)}
                      onClearChange={(cleared) =>
                        setCredentialCleared('whatsapp_verify_token', cleared)
                      }
                    />
                    <FormField
                      id="settings-graph-version"
                      label="Graph version"
                      hint={sourceLabel(settings, 'meta_graph_version')}
                      error={errors.meta_graph_version}
                    >
                      <Input
                        id="settings-graph-version"
                        value={form.meta_graph_version}
                        placeholder="v21.0"
                        onChange={(event) => setField('meta_graph_version', event.target.value)}
                      />
                    </FormField>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2">
                  <h2 className="text-base font-semibold text-ink">Permanent token</h2>
                  <p className="text-sm text-ink-secondary">
                    Tokens generated in Meta&apos;s API Setup expire after 24 hours. For production,
                    create a System User token in Meta Business Settings.
                  </p>
                  <a
                    href="https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-sm text-sm font-semibold text-primary underline hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <span className="min-w-0">Learn how to create a permanent token</span>
                    <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                  </a>
                </CardContent>
              </Card>

              {saveError !== null ? (
                <Alert variant="error" title="Settings were not saved" className="mb-4">
                  {saveError}
                </Alert>
              ) : null}

              <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface/95 py-3 backdrop-blur">
                <p className="text-xs text-ink-muted" aria-live="polite">
                  {dirty
                    ? 'Unsaved changes.'
                    : settings.updated_at === null
                      ? 'Not saved in settings yet; values resolve from env and defaults.'
                      : `Last saved ${new Intl.DateTimeFormat('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                          timeZone: 'Asia/Kolkata',
                        }).format(new Date(settings.updated_at))} IST`}
                </p>
                <Button
                  type="submit"
                  className="min-h-11"
                  loading={saveMutation.isPending}
                  disabled={saveMutation.isPending || !dirty}
                >
                  Save changes
                </Button>
              </div>
            </form>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
