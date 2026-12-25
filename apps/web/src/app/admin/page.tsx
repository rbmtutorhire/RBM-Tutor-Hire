import { AdminDashboard } from '@/components/admin/admin-dashboard';
import { RoleGuard } from '@/components/auth-guard';

export default function AdminHomePage() {
  return (
    <RoleGuard role="admin">
      <AdminDashboard />
    </RoleGuard>
  );
}
