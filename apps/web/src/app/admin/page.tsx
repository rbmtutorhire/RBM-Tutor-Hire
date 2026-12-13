import { RoleGuard } from '@/components/auth-guard';
import { RoleHome } from '@/components/role-home';

export default function AdminHomePage() {
  return (
    <RoleGuard role="admin">
      <RoleHome role="admin" />
    </RoleGuard>
  );
}
