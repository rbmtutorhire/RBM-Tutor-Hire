import { RoleGuard } from '@/components/auth-guard';
import { RedirectTo } from '@/components/redirect-to';

export default function TeacherProfilePage() {
  return (
    <RoleGuard role="teacher">
      <RedirectTo to="/onboarding/teacher/review" />
    </RoleGuard>
  );
}
