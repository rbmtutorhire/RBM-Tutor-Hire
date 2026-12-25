import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { NotificationHistory } from '@/components/notifications/notification-history';

export default function AdminNotificationsPage() {
  return (
    <RoleGuard role="admin">
      <AppShell>
        <NotificationHistory
          role="admin"
          description="Updates about your admin account and marketplace activity."
        />
      </AppShell>
    </RoleGuard>
  );
}
