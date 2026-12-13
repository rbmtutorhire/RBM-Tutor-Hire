import { RoleGuard } from '@/components/auth-guard';
import { RoleHome } from '@/components/role-home';

export default function SchoolHomePage() {
  return (
    <RoleGuard role="school">
      <RoleHome role="school" />
    </RoleGuard>
  );
}
