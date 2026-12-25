'use client';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { NotificationTemplateForm } from '@/components/notifications/notification-template-form';

export default function NewNotificationTemplatePage() {
  return (
    <RoleGuard role="admin">
      <AppShell>
        <NotificationTemplateForm mode="create" />
      </AppShell>
    </RoleGuard>
  );
}
