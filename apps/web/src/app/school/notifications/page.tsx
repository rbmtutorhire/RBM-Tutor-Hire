import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { NotificationHistory } from '@/components/notifications/notification-history';

export default function SchoolNotificationsPage() {
  return (
    <RoleGuard role="school">
      <AppShell>
        <NotificationHistory
          role="school"
          description="Updates about your requirements, candidates and account."
        />
      </AppShell>
    </RoleGuard>
  );
}
