import { Suspense, type ReactNode } from 'react';

import { PageLoader } from '@/components/ui/page-loader';
import { WhatsappAccountProvider } from '@/components/whatsapp/whatsapp-account-provider';

export default function WhatsappLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<PageLoader label="Loading WhatsApp Marketing" />}>
      <WhatsappAccountProvider>{children}</WhatsappAccountProvider>
    </Suspense>
  );
}
