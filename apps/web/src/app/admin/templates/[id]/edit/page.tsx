'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { NotificationTemplateForm } from '@/components/notifications/notification-template-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { api } from '@/lib/api-client';

export default function EditNotificationTemplatePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = typeof params.id === 'string' ? params.id : '';

  const templatesQuery = useQuery({
    queryKey: ['admin', 'notification-templates', 'list', { page: 1, limit: 200 }],
    queryFn: () => api.admin.notifications.listTemplates({ page: 1, limit: 200 }),
  });

  const template = templatesQuery.data?.items.find((item) => item.id === id);

  return (
    <RoleGuard role="admin">
      <AppShell>
        {templatesQuery.isPending ? (
          <div className="flex min-h-48 items-center justify-center gap-3">
            <Spinner className="size-6" />
            <span className="text-sm text-ink-secondary">Loading notification template</span>
          </div>
        ) : templatesQuery.isError ? (
          <Alert variant="error" title="Notification template could not be loaded">
            <p>{templatesQuery.error.message}</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={() => void templatesQuery.refetch()}
            >
              Retry
            </Button>
          </Alert>
        ) : template === undefined ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
              <h1 className="text-lg font-semibold text-ink">Template not found</h1>
              <p className="max-w-md text-sm text-ink-secondary">
                This template does not exist or is no longer available in the registry.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                leadingIcon={<ArrowLeft aria-hidden="true" className="size-4" />}
                onClick={() => router.push('/admin/templates')}
              >
                Back to templates
              </Button>
            </CardContent>
          </Card>
        ) : (
          <NotificationTemplateForm mode="edit" template={template} />
        )}
      </AppShell>
    </RoleGuard>
  );
}
