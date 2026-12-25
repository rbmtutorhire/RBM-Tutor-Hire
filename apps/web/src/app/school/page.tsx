import { RoleGuard } from '@/components/auth-guard';
import { SchoolDashboard } from '@/components/school/school-dashboard';

export default function SchoolHomePage() {
  return (
    <RoleGuard role="school">
      <SchoolDashboard />
    </RoleGuard>
  );
}
