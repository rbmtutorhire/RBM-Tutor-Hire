import type { ReactNode } from 'react';

import { Card, CardContent } from '@/components/ui/card';

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  return (
    <Card>
      <CardContent className="space-y-6 p-6 sm:p-8">
        <header className="space-y-2">
          <h1 className="font-serif text-3xl font-semibold leading-tight text-primary">{title}</h1>
          {description !== undefined ? (
            <div className="text-sm leading-6 text-ink-secondary">{description}</div>
          ) : null}
        </header>
        {children}
      </CardContent>
      {footer !== undefined ? (
        <div className="border-t border-line px-6 py-4 text-sm text-ink-secondary sm:px-8">
          {footer}
        </div>
      ) : null}
    </Card>
  );
}
