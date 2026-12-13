import type { ReactNode } from 'react';

import { Logo } from '@/components/ui/logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-primary p-12 lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 top-1/3 size-96 rounded-full border border-white/10" />
        <div className="absolute -right-10 top-1/2 size-64 rounded-full border border-white/10" />
        <div className="relative">
          <Logo inverse href="/auth/login" />
          <div className="mt-20 max-w-md">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">
              Managed teacher hiring
            </p>
            <h1 className="mt-4 font-serif text-4xl font-semibold leading-tight text-ink-inverse">
              The right teacher, with fewer blind spots.
            </h1>
            <p className="mt-5 text-base leading-7 text-white/75">
              RBMTutorHire brings school requirements, teacher profiles and the hiring pipeline into
              one accountable place.
            </p>
          </div>
        </div>
        <ul className="relative space-y-3 text-sm text-white/75">
          <li>Verified teachers and school requirements.</li>
          <li>One shared pipeline from request to joining.</li>
          <li>Clear status at every step, without invented actions.</li>
        </ul>
      </aside>
      <main className="flex min-h-dvh flex-col">
        <div className="flex items-center justify-between border-b border-line px-5 py-4 lg:hidden">
          <Logo href="/auth/login" />
        </div>
        <div className="flex flex-1 items-start justify-center px-5 py-8 sm:px-8 lg:items-center lg:py-12">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </main>
    </div>
  );
}
