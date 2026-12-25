'use client';

import { ArrowRight, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

import type { AdminAccess } from '@rbm/contracts';

import { adminLandingPath, normalizeAdminPath } from '@/lib/admin-permissions';
import { Card, CardContent } from '@/components/ui/card';

export function AdminForbidden({
  admin,
  pathname,
}: {
  admin: AdminAccess | null | undefined;
  pathname: string;
}) {
  const landing = adminLandingPath(admin);
  const showLanding = landing !== null && normalizeAdminPath(landing.split('?')[0] ?? '') !== normalizeAdminPath(pathname);

  return (
    <section aria-labelledby="admin-forbidden-title" className="mx-auto max-w-2xl">
      <Card className="bg-surface">
        <CardContent className="space-y-4 p-6 sm:p-8">
          <span className="flex size-11 items-center justify-center rounded-control bg-danger-soft text-danger">
            <ShieldAlert aria-hidden="true" className="size-5" />
          </span>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-danger">
              403 FORBIDDEN
            </p>
            <h1 id="admin-forbidden-title" className="font-serif text-2xl font-semibold text-primary">
              You do not have access to this page
            </h1>
            <p className="text-sm leading-6 text-ink-secondary">
              Your admin role does not include permission to open this screen. No data from this
              page was loaded. Ask an Owner if your role should include it.
            </p>
          </div>
          {showLanding && landing !== null ? (
            <Link
              href={landing}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-primary px-4 text-sm font-semibold text-ink-inverse shadow-sm transition-colors hover:bg-primary-hover"
            >
              Open your permitted page
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
