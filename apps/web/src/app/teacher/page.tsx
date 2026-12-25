import { RoleGuard } from '@/components/auth-guard';
import { TeacherDashboard } from '@/components/teacher/teacher-dashboard';

export default function TeacherHomePage() {
  return (
    <RoleGuard role="teacher">
      <TeacherDashboard />
    </RoleGuard>
  );
}
