'use client';

import { useRouter } from 'next/navigation';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { TemplateBuilder } from '@/components/whatsapp/template-builder';

export default function NewWhatsappTemplatePage() {
  const router = useRouter();

  function backToTemplates(): void {
    router.push('/admin/whatsapp/templates');
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="mx-auto w-full max-w-6xl">
          <TemplateBuilder mode="create" onClose={backToTemplates} onSaved={backToTemplates} />
        </div>
      </AppShell>
    </RoleGuard>
  );
}
