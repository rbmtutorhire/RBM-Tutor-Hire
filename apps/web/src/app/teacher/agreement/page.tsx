import { RoleGuard } from '@/components/auth-guard';
import { RedirectTo } from '@/components/redirect-to';

export default function TeacherAgreementPage() {
  return (
    <RoleGuard role="teacher">
      <RedirectTo to="/onboarding/teacher/agreement" />
    </RoleGuard>
  );
}
