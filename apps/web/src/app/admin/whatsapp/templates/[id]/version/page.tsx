'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { TemplateBuilder } from '@/components/whatsapp/template-builder';
import { api, ApiError } from '@/lib/api-client';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';

export default function VersionWhatsappTemplatePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const templateId = typeof params.id === 'string' ? params.id : '';

  const templateQuery = useQuery({
    queryKey: whatsappQueryKey('templates', templateId),
    queryFn: () => api.admin.whatsapp.templates.get(templateId),
    enabled: templateId.length > 0,
    retry: false,
  });

  function backToTemplates(): void {
    router.push('/admin/whatsapp/templates');
  }

  const notFound =
    templateId.length === 0 ||
    (templateQuery.error instanceof ApiError && templateQuery.error.status === 404);
  const errorMessage =
    templateQuery.error instanceof ApiError && !notFound
      ? templateQuery.error.message
      : 'Check your connection and try again.';

  const canVersion =
    templateQuery.data !== undefined &&
    (templateQuery.data.status === 'approved' || templateQuery.data.status === 'rejected');

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="mx-auto w-full max-w-6xl space-y-4">
          {templateQuery.isLoading ? <PageLoader label="Loading template" /> : null}

          {templateQuery.isError || templateId.length === 0 ? (
            <div className="space-y-4">
              <Alert
                variant={notFound ? 'warning' : 'error'}
                title={notFound ? 'Template not found' : 'Template could not be loaded'}
              >
                {notFound
                  ? 'This template may have been removed. Return to the list and refresh it.'
                  : errorMessage}
              </Alert>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={backToTemplates}
                >
                  Back to templates
                </Button>
                {notFound ? null : (
                  <Button
                    type="button"
                    className="min-h-11"
                    loading={templateQuery.isFetching}
                    onClick={() => {
                      void templateQuery.refetch();
                    }}
                  >
                    Try again
                  </Button>
                )}
              </div>
            </div>
          ) : null}

          {templateQuery.data !== undefined && !canVersion ? (
            <div className="space-y-4">
              <Alert variant="warning" title="A new version is not available">
                Only approved or rejected templates can be versioned. Edit a draft template directly
                instead.
              </Alert>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={backToTemplates}
              >
                Back to templates
              </Button>
            </div>
          ) : null}

          {templateQuery.data !== undefined && canVersion ? (
            <TemplateBuilder
              mode="version"
              template={templateQuery.data}
              onClose={backToTemplates}
              onSaved={backToTemplates}
            />
          ) : null}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
