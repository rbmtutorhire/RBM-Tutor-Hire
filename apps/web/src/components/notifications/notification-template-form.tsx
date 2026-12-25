'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  notificationTypeCatalog,
  notificationTemplateProviderSchema,
  type AdminNotificationTemplate,
  type AdminNotificationTemplateCreateRequest,
  type AdminNotificationTemplateUpdateRequest,
  type NotificationApprovalStatus,
  type NotificationChannel,
  type NotificationTemplateProvider,
} from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { useSnackbar } from '@/components/ui/snackbar';
import { Textarea } from '@/components/ui/textarea';
import { api, ApiError, fieldErrors } from '@/lib/api-client';

const channelLabels: Record<NotificationChannel, string> = {
  email: 'Email',
  in_app: 'In-app',
  whatsapp: 'WhatsApp',
};

const providerLabels: Record<NotificationTemplateProvider, string> = {
  meta: 'Meta',
  resend: 'Resend',
  internal: 'Internal',
};

const approvalLabels: Record<NotificationApprovalStatus, string> = {
  draft: 'Draft',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  not_required: 'Not required',
};

const keyOptions = [...notificationTypeCatalog]
  .sort((left, right) => left.label.localeCompare(right.label))
  .map((entry) => ({
    value: entry.key,
    label: `${entry.label} (${entry.key})`,
  }));

const templateFormSchema = z
  .object({
    key: z.string().trim().min(1, 'Choose a notification type.'),
    channel: z.enum(['email', 'in_app', 'whatsapp']),
    subject: z.string(),
    body: z.string().trim().min(1, 'Message body is required.'),
    provider: z.union([notificationTemplateProviderSchema, z.literal('')]),
    provider_ref: z.string().trim(),
    is_active: z.boolean(),
    approval_status: z.enum(['draft', 'pending', 'approved', 'rejected', 'not_required']),
    rejection_reason: z.string().trim(),
  })
  .superRefine((values, context) => {
    if (values.channel === 'email' && values.subject.trim() === '') {
      context.addIssue({
        code: 'custom',
        path: ['subject'],
        message: 'Subject is required for email templates.',
      });
    }

    if (values.channel === 'whatsapp' && values.approval_status === 'not_required') {
      context.addIssue({
        code: 'custom',
        path: ['approval_status'],
        message: 'WhatsApp templates cannot use Not required.',
      });
    }

    if (
      values.channel !== 'whatsapp' &&
      values.approval_status !== 'not_required'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['approval_status'],
        message: 'Email and In-app templates use Not required.',
      });
    }

    if (values.approval_status === 'rejected' && values.rejection_reason.trim() === '') {
      context.addIssue({
        code: 'custom',
        path: ['rejection_reason'],
        message: 'Rejection reason is required when the template is rejected.',
      });
    }
  });

type TemplateFormValues = z.infer<typeof templateFormSchema>;

const knownFields = new Set(Object.keys(templateFormSchema.shape));

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function formatTimestamp(value: string | null): string {
  return value === null ? 'Not yet' : dateFormatter.format(new Date(value));
}

interface NotificationTemplateFormProps {
  mode: 'create' | 'edit';
  template?: AdminNotificationTemplate;
}

export function NotificationTemplateForm({ mode, template }: NotificationTemplateFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const [apiError, setApiError] = useState<string | null>(null);

  const defaults: TemplateFormValues =
    mode === 'edit' && template !== undefined
      ? {
          key: template.key,
          channel: template.channel,
          subject: template.subject ?? '',
          body: template.body,
          provider: template.provider,
          provider_ref: template.provider_ref ?? '',
          is_active: template.is_active,
          approval_status: template.approval_status,
          rejection_reason: template.rejection_reason ?? '',
        }
      : {
          key: '',
          channel: 'email',
          subject: '',
          body: '',
          provider: '',
          provider_ref: '',
          is_active: true,
          approval_status: 'not_required',
          rejection_reason: '',
        };

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TemplateFormValues>({
    resolver: zodResolver(templateFormSchema),
    defaultValues: defaults,
  });

  const channel = watch('channel');
  const provider = watch('provider');
  const approvalStatus = watch('approval_status');
  const isActive = watch('is_active');

  const createMutation = useMutation({
    mutationFn: (body: AdminNotificationTemplateCreateRequest) =>
      api.admin.notifications.createTemplate(body),
  });

  const updateMutation = useMutation({
    mutationFn: (body: AdminNotificationTemplateUpdateRequest) => {
      if (template === undefined) {
        throw new Error('Template is required for update.');
      }
      return api.admin.notifications.updateTemplate(template.id, body);
    },
  });

  const saving = createMutation.isPending || updateMutation.isPending || isSubmitting;

  function changeChannel(nextChannel: NotificationChannel): void {
    setValue('channel', nextChannel, { shouldValidate: true });
    setValue('subject', '');
    clearErrors(['subject', 'approval_status', 'rejection_reason']);

    if (nextChannel === 'whatsapp') {
      setValue('approval_status', 'draft');
      setValue('rejection_reason', '');
    } else {
      setValue('approval_status', 'not_required');
      setValue('rejection_reason', '');
    }

    if (mode === 'create') {
      setValue('provider', '');
    }
  }

  function changeApprovalStatus(nextStatus: NotificationApprovalStatus): void {
    setValue('approval_status', nextStatus, { shouldValidate: true });

    if (nextStatus !== 'rejected') {
      setValue('rejection_reason', '');
      clearErrors('rejection_reason');
    }
  }

  function goBack(): void {
    router.push('/admin/templates');
  }

  async function onSubmit(values: TemplateFormValues): Promise<void> {
    setApiError(null);

    const providerRef = values.provider_ref.trim() === '' ? null : values.provider_ref.trim();
    const subject = values.channel === 'email' ? values.subject.trim() : null;
    const body = values.body.trim();

    try {
      if (mode === 'create') {
        const payload: AdminNotificationTemplateCreateRequest = {
          key: values.key.trim(),
          channel: values.channel,
          subject,
          body,
          provider_ref: providerRef,
          ...(values.provider === '' ? {} : { provider: values.provider }),
        };
        const created = await createMutation.mutateAsync(payload);
        success(
          'Template created.',
          `${channelLabels[created.channel]} template saved for ${created.key}.`,
        );
      } else {
        const payload: AdminNotificationTemplateUpdateRequest = {
          subject,
          body,
          is_active: values.is_active,
          provider: values.provider === '' ? undefined : values.provider,
          provider_ref: providerRef,
          ...(values.channel === 'whatsapp'
            ? {
                approval_status: values.approval_status,
                rejection_reason:
                  values.approval_status === 'rejected' ? values.rejection_reason.trim() : null,
              }
            : {}),
        };
        await updateMutation.mutateAsync(payload);
        success('Template saved.');
      }

      await queryClient.invalidateQueries({ queryKey: ['admin', 'notification-templates'] });
      await queryClient.invalidateQueries({ queryKey: ['admin', 'notification-settings'] });
      router.push('/admin/templates');
    } catch (error) {
      const failure =
        error instanceof ApiError
          ? error
          : new ApiError('UNKNOWN_ERROR', 0, 'The template could not be saved.');
      setApiError(failure.message);

      const fields = fieldErrors(failure);
      for (const [field, message] of Object.entries(fields)) {
        if (knownFields.has(field)) {
          setError(field as keyof TemplateFormValues, { type: 'server', message });
        }
      }
    }
  }

  const title = mode === 'create' ? 'New notification template' : 'Edit notification template';
  const description =
    mode === 'create'
      ? 'Create one template for a notification type and channel. A key and channel pair can only have one template.'
      : 'Update template content, active state and WhatsApp approval details. The notification type and channel cannot be changed.';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Notification templates
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
          <p className="max-w-3xl text-sm text-ink-secondary">{description}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
          onClick={goBack}
        >
          Back to templates
        </Button>
      </div>

      {apiError === null ? null : (
        <Alert variant="error" title="Template could not be saved">
          <p>{apiError}</p>
        </Alert>
      )}

      <form className="space-y-5" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Template details</h2>
          </CardHeader>
          <CardContent className="grid gap-5 md:grid-cols-2">
            {mode === 'create' ? (
              <FormField id="template-key" label="Notification type" error={errors.key?.message}>
                <SearchableSelect
                  id="template-key"
                  value={watch('key')}
                  options={keyOptions}
                  onChange={(value) => {
                    setValue('key', value, { shouldValidate: true });
                    clearErrors('key');
                  }}
                  placeholder="Choose a notification type"
                  searchPlaceholder="Search notification types"
                  emptyMessage="No matching notification types."
                />
              </FormField>
            ) : (
              <FormField id="template-key" label="Notification type">
                <Input id="template-key" value={template?.key ?? ''} disabled readOnly />
              </FormField>
            )}

            {mode === 'create' ? (
              <FormField
                id="template-channel"
                label="Channel"
                error={errors.channel?.message}
                hint="The channel and notification type cannot be changed after creation."
              >
                <Select
                  id="template-channel"
                  value={channel}
                  onChange={(event) => changeChannel(event.target.value as NotificationChannel)}
                >
                  {(['email', 'in_app', 'whatsapp'] as const).map((item) => (
                    <option key={item} value={item}>
                      {channelLabels[item]}
                    </option>
                  ))}
                </Select>
              </FormField>
            ) : (
              <FormField id="template-channel" label="Channel">
                <Input
                  id="template-channel"
                  value={template === undefined ? '' : channelLabels[template.channel]}
                  disabled
                  readOnly
                />
              </FormField>
            )}

            {channel === 'email' ? (
              <FormField
                id="template-subject"
                label="Subject"
                error={errors.subject?.message}
                hint="Shown in the email inbox preview."
                className="md:col-span-2"
              >
                <Input
                  id="template-subject"
                  autoComplete="off"
                  placeholder="Enter the email subject"
                  {...register('subject')}
                />
              </FormField>
            ) : null}

            <FormField
              id="template-body"
              label="Message body"
              error={errors.body?.message}
              hint="Plain text. Use the placeholders required for this notification type."
              className="md:col-span-2"
            >
              <Textarea
                id="template-body"
                rows={8}
                placeholder="Enter the notification message"
                {...register('body')}
              />
            </FormField>

            <FormField
              id="template-provider"
              label="Provider"
              error={errors.provider?.message}
              hint={
                mode === 'create'
                  ? 'Leave as channel default unless a specific provider is required.'
                  : 'Delivery provider stored on this template.'
              }
            >
              <Select
                id="template-provider"
                value={provider}
                onChange={(event) => {
                  setValue('provider', event.target.value as TemplateFormValues['provider'], {
                    shouldValidate: true,
                  });
                }}
              >
                {mode === 'create' ? <option value="">Channel default</option> : null}
                {(['meta', 'resend', 'internal'] as const).map((item) => (
                  <option key={item} value={item}>
                    {providerLabels[item]}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField
              id="template-provider-ref"
              label="Provider reference"
              optional
              error={errors.provider_ref?.message}
              hint="For WhatsApp, the Meta template name. Not a per-send message id."
            >
              <Input
                id="template-provider-ref"
                autoComplete="off"
                placeholder="Optional provider reference"
                {...register('provider_ref')}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold text-ink">Availability and approval</h2>
          </CardHeader>
          <CardContent className="space-y-5">
            {channel === 'whatsapp' ? (
              <>
                {mode === 'create' ? (
                  <Alert variant="info" title="WhatsApp approval starts as Draft">
                    <p>
                      Create the template first. You can update its approval status, rejection
                      reason and active state from the edit page.
                    </p>
                  </Alert>
                ) : (
                  <>
                    <FormField
                      id="template-approval-status"
                      label="WhatsApp approval status"
                      error={errors.approval_status?.message}
                      hint="Approval state is stored locally. An approved template also needs a review timestamp."
                    >
                      <Select
                        id="template-approval-status"
                        value={approvalStatus}
                        onChange={(event) =>
                          changeApprovalStatus(
                            event.target.value as NotificationApprovalStatus,
                          )
                        }
                      >
                        {(['draft', 'pending', 'approved', 'rejected'] as const).map((item) => (
                          <option key={item} value={item}>
                            {approvalLabels[item]}
                          </option>
                        ))}
                      </Select>
                    </FormField>

                    {approvalStatus === 'rejected' ? (
                      <FormField
                        id="template-rejection-reason"
                        label="Rejection reason"
                        error={errors.rejection_reason?.message}
                      >
                        <Textarea
                          id="template-rejection-reason"
                          rows={4}
                          placeholder="Explain why this template was rejected"
                          {...register('rejection_reason')}
                        />
                      </FormField>
                    ) : null}

                    {approvalStatus === 'approved' ? (
                      <p className="text-sm text-ink-secondary">
                        Reviewed: {formatTimestamp(template?.reviewed_at ?? null)}. If no review
                        timestamp exists yet, saving as Approved records the current time.
                      </p>
                    ) : null}
                  </>
                )}
              </>
            ) : (
              <Alert variant="info" title="Approval is not required">
                <p>
                  {channelLabels[channel]} templates do not go through Meta approval. They are
                  stored with the Not required approval status.
                </p>
              </Alert>
            )}

            {mode === 'edit' ? (
              <label
                htmlFor="template-is-active"
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-card border border-line p-4"
              >
                <input
                  id="template-is-active"
                  type="checkbox"
                  className="mt-1 size-5 shrink-0 rounded border-line-strong accent-primary"
                  aria-describedby="template-is-active-hint"
                  {...register('is_active')}
                />
                <span className="space-y-1">
                  <span className="block text-base font-semibold leading-none text-ink">
                    Active template
                  </span>
                  <span id="template-is-active-hint" className="block text-sm text-ink-secondary">
                    {isActive
                      ? 'Active templates can be used for future sends when the channel and approval requirements are met.'
                      : 'Inactive templates are not sent for new notifications. Delivery history is kept and the template can be reactivated later.'}
                  </span>
                </span>
              </label>
            ) : (
              <p className="text-sm text-ink-secondary">
                New templates are active by default.
              </p>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={goBack}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="min-h-11"
            loading={saving}
            disabled={saving}
            leadingIcon={<Save aria-hidden="true" className="size-4" />}
          >
            {mode === 'create' ? 'Create template' : 'Save changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}
