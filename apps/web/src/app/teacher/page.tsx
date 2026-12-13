import { RoleGuard } from '@/components/auth-guard';
import { RoleHome } from '@/components/role-home';

export default function TeacherHomePage() {
  return (
    <RoleGuard role="teacher">
      <RoleHome role="teacher" />
    </RoleGuard>
  );
}
