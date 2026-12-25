import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { NotificationHistory } from '@/components/notifications/notification-history';

export default function TeacherNotificationsPage() {
  return (
    <RoleGuard role="teacher">
      <AppShell>
        <NotificationHistory
          role="teacher"
          description="Updates about your requests, interviews and account."
        />
      </AppShell>
    </RoleGuard>
  );
}
