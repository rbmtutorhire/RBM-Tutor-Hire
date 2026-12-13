import { RoleGuard } from '@/components/auth-guard';
import { RedirectTo } from '@/components/redirect-to';

export default function TeacherMobilePage() {
  return (
    <RoleGuard role="teacher">
      <RedirectTo to="/onboarding/teacher/mobile" />
    </RoleGuard>
  );
}
