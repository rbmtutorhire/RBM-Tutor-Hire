'use client';

import {
  notificationTypeCatalog,
  type NotificationChannel,
  type NotificationRole,
  type NotificationRoleSetting,
  type NotificationSettingsResponse,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageLoader } from '@/components/ui/page-loader';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError, fieldErrors } from '@/lib/api-client';

const roleOrder: readonly NotificationRole[] = ['admin', 'teacher', 'school'];
const channelOrder: readonly NotificationChannel[] = ['email', 'in_app', 'whatsapp'];

const channelLabels: Record<NotificationChannel, string> = {
  email: 'Email',
  in_app: 'In-app',
  whatsapp: 'WhatsApp',
};

const roleLabels: Record<NotificationRole, string> = {
  admin: 'Admin',
  teacher: 'Teacher',
  school: 'School / Academy',
};

const roleDescriptions: Record<NotificationRole, string> = {
  admin: 'Notifications sent to admin accounts.',
  teacher: 'Notifications sent to teacher accounts.',
  school: 'Notifications sent to school and academy accounts.',
};

const typeLabels = new Map<string, string>(
  notificationTypeCatalog.map((entry) => [entry.key, entry.label]),
);

type ChannelDraft = Record<NotificationChannel, boolean>;
type RoleDraft = Record<string, ChannelDraft>;

function channelValue(
  type: NotificationRoleSetting['types'][number],
  channel: NotificationChannel,
): boolean {
  const setting = type.channels.find((item) => item.channel === channel);

  if (setting === undefined) {
    return false;
  }

  if (type.is_protected) {
    return true;
  }

  return setting.is_available && setting.is_enabled;
}

function draftFromSetting(setting: NotificationRoleSetting): RoleDraft {
  const result: RoleDraft = {};

  for (const type of setting.types) {
    result[type.template_key] = {
      email: channelValue(type, 'email'),
      in_app: channelValue(type, 'in_app'),
      whatsapp: channelValue(type, 'whatsapp'),
    };
  }

  return result;
}

function typeLabel(key: string): string {
  return (
    typeLabels.get(key) ??
    key
      .split('_')
      .filter(Boolean)
      .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
      .join(' ')
  );
}

function messageFor(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Notification settings could not be saved.';
}

function ChannelSwitch({
  id,
  label,
  available,
  templateApproved,
  isProtected,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  available: boolean;
  templateApproved: boolean;
  isProtected: boolean;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const status = !available
    ? isProtected
      ? 'No template'
      : 'Not configured'
    : !templateApproved
      ? 'No approved template'
      : isProtected
        ? 'Always on'
        : checked
          ? 'On'
          : 'Off';
  const statusClass = !available
    ? 'text-ink-muted'
    : !templateApproved
      ? 'text-warning'
      : isProtected
        ? 'text-primary'
        : checked
          ? 'text-ink-secondary'
          : 'text-ink-muted';
  const statusTitle = !available
    ? isProtected
      ? 'No template exists for this channel yet. This critical notification stays on.'
      : 'No template is configured for this channel.'
    : !templateApproved
      ? isProtected
        ? 'This critical notification stays on, but nothing will send until its template is approved.'
        : 'This channel will not send until its template is approved.'
      : isProtected
        ? 'This critical notification is always on.'
        : undefined;

  return (
    <label
      htmlFor={id}
      title={statusTitle}
      className="flex min-h-11 min-w-11 cursor-pointer flex-col items-center justify-center gap-1 has-disabled:cursor-not-allowed"
    >
      <span className="text-center text-xs font-medium text-ink-secondary md:sr-only">
        {label}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-line-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"
      />
      <span className={`text-center text-[10px] font-medium leading-tight ${statusClass}`}>
        {status}
      </span>
    </label>
  );
}

function RoleSettingsPanel({
  setting,
  hidden,
}: {
  setting: NotificationRoleSetting;
  hidden: boolean;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [draft, setDraft] = useState<RoleDraft>(() => draftFromSetting(setting));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(draftFromSetting(setting));
  }, [setting]);

  const serverDraft = draftFromSetting(setting);
  const dirtyKeys = setting.types
    .filter((type) => {
      if (type.is_protected) {
        return false;
      }

      const current = draft[type.template_key];

      if (current === undefined) {
        return false;
      }

      return channelOrder.some(
        (channel) => current[channel] !== serverDraft[type.template_key]?.[channel],
      );
    })
    .map((type) => type.template_key);
  const dirty = dirtyKeys.length > 0;

  const saveMutation = useMutation({
    mutationFn: () =>
      api.admin.notifications.updateSettings(setting.role, {
        items: dirtyKeys.map((templateKey) => ({
          template_key: templateKey,
          channels: channelOrder.map((channel) => ({
            channel,
            is_enabled: draft[templateKey]?.[channel] ?? false,
          })),
        })),
      }),
    onSuccess: (updated) => {
      setSaveError(null);
      setFieldError(null);
      setDraft(draftFromSetting(updated));
      queryClient.setQueryData<NotificationSettingsResponse>(
        ['admin', 'notification-settings'],
        (current) =>
          current === undefined
            ? current
            : {
                items: current.items.map((item) =>
                  item.role === updated.role ? updated : item,
                ),
              },
      );
      success('Settings saved.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'notification-settings'] });
    },
    onError: (error) => {
      setSaveError(messageFor(error));
      setFieldError(Object.values(fieldErrors(error)).join(' '));
    },
  });

  function toggle(templateKey: string, channel: NotificationChannel, isEnabled: boolean): void {
    setDraft((current) => ({
      ...current,
      [templateKey]: {
        ...(current[templateKey] ?? { email: true, in_app: true, whatsapp: true }),
        [channel]: isEnabled,
      },
    }));
    setSaveError(null);
    setFieldError(null);
  }

  return (
    <div
      id={`notification-role-panel-${setting.role}`}
      role="tabpanel"
      aria-labelledby={`notification-role-tab-${setting.role}`}
      hidden={hidden}
      className="space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-ink">{roleLabels[setting.role]}</h2>
          <p className="text-sm text-ink-secondary">{roleDescriptions[setting.role]}</p>
        </div>
        <Button
          type="button"
          className="min-h-11 shrink-0"
          loading={saveMutation.isPending}
          disabled={!dirty || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          Save changes
        </Button>
      </div>

      {saveError !== null ? (
        <Alert variant="error" title="Settings were not saved">
          {saveError}
          {fieldError === null || fieldError === '' ? null : (
            <p className="mt-1">{fieldError}</p>
          )}
        </Alert>
      ) : null}

      <div className="space-y-2">
        <div
          className="hidden px-3 md:grid md:grid-cols-[minmax(0,1fr)_5rem_5rem_5rem] md:items-center md:gap-3"
          aria-hidden="true"
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Notification
          </span>
          {channelOrder.map((channel) => (
            <span
              key={channel}
              className="text-center text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              {channelLabels[channel]}
            </span>
          ))}
        </div>

        {setting.types.map((type) => {
          const current = draft[type.template_key] ?? {
            email: true,
            in_app: true,
            whatsapp: true,
          };

          return (
            <div
              key={type.template_key}
              className="rounded-control border border-line px-3 py-2.5"
            >
              <div className="flex flex-col gap-2 md:grid md:grid-cols-[minmax(0,1fr)_5rem_5rem_5rem] md:items-center md:gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {typeLabel(type.template_key)}
                    </p>
                    {type.is_protected ? (
                      <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-medium text-ink-secondary">
                        Always on
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 md:contents">
                  {channelOrder.map((channel) => {
                    const channelSetting = type.channels.find(
                      (item) => item.channel === channel,
                    );
                    const available = channelSetting?.is_available ?? false;
                    const templateApproved = channelSetting?.is_template_approved ?? false;

                    return (
                      <ChannelSwitch
                        key={channel}
                        id={`notification-${setting.role}-${type.template_key}-${channel}`}
                        label={channelLabels[channel]}
                        available={available}
                        templateApproved={templateApproved}
                        isProtected={type.is_protected}
                        checked={
                          type.is_protected ? true : available && current[channel]
                        }
                        disabled={!available || type.is_protected || saveMutation.isPending}
                        onChange={(checked) => toggle(type.template_key, channel, checked)}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {dirty ? (
        <p className="text-sm text-ink-muted" role="status">
          Unsaved changes
        </p>
      ) : null}
    </div>
  );
}

export default function NotificationSettingsPage() {
  const [activeRole, setActiveRole] = useState<NotificationRole>('admin');
  const settingsQuery = useQuery({
    queryKey: ['admin', 'notification-settings'],
    queryFn: () => api.admin.notifications.getSettings(),
  });

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              Notifications
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-ink">Channel settings</h1>
            <p className="max-w-3xl text-sm text-ink-secondary">
              Choose which channels each notification type can use for each recipient role.
              Disabled channels are skipped for future notifications and pending ones are cancelled
              before delivery.
            </p>
          </div>

          <Alert variant="info" title="Switch status guide">
            <strong>On / Off</strong>: your saved delivery preference.{' '}
            <strong>Always on</strong>: critical notification that cannot be turned off.{' '}
            <strong>No approved template</strong>: the switch still works, but nothing sends until
            the template is approved. <strong>No template</strong>: a critical channel with no
            template yet stays on. <strong>Not configured</strong>: no template exists for that
            channel.
          </Alert>

          {settingsQuery.isPending ? (
            <PageLoader label="Loading notification settings" />
          ) : settingsQuery.isError ? (
            <Alert variant="error" title="Notification settings could not be loaded">
              <p>{settingsQuery.error.message}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void settingsQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : (
            <Card>
              <CardContent className="space-y-4 p-4 sm:p-6">
                <div
                  role="tablist"
                  aria-label="Notification recipient role"
                  className="grid grid-cols-3 gap-1 rounded-control bg-subtle p-1 sm:inline-flex"
                >
                  {roleOrder.map((role) => {
                    const selected = activeRole === role;

                    return (
                      <button
                        key={role}
                        id={`notification-role-tab-${role}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-controls={`notification-role-panel-${role}`}
                        className={`min-h-11 rounded-control px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                          selected
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-secondary hover:text-ink'
                        }`}
                        onClick={() => setActiveRole(role)}
                      >
                        {roleLabels[role]}
                      </button>
                    );
                  })}
                </div>

                {settingsQuery.data.items.map((setting) => (
                  <RoleSettingsPanel
                    key={setting.role}
                    setting={setting}
                    hidden={activeRole !== setting.role}
                  />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
