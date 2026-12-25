'use client';

import {
  Bell,
  Ellipsis,
  FileText,
  House,
  Inbox,
  KeyRound,
  MessageSquareText,
  ShieldCheck,
  Smartphone,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const primaryLinks: {
  href: string;
  label: string;
  icon: LucideIcon;
  matches: (pathname: string) => boolean;
}[] = [
  { href: '/teacher', label: 'Home', icon: House, matches: (pathname) => pathname === '/teacher' },
  {
    href: '/teacher/requests',
    label: 'Requests',
    icon: Inbox,
    matches: (pathname) => pathname.startsWith('/teacher/requests'),
  },
  {
    href: '/teacher/responses',
    label: 'Responses',
    icon: MessageSquareText,
    matches: (pathname) => pathname.startsWith('/teacher/responses'),
  },
];

const moreLinks: { href: string; label: string; description: string; icon: LucideIcon }[] = [
  {
    href: '/teacher/profile',
    label: 'Profile',
    description: 'Review your onboarding details',
    icon: UserRound,
  },
  {
    href: '/teacher/documents',
    label: 'Documents',
    description: 'Preview or replace your files',
    icon: FileText,
  },
  {
    href: '/teacher/agreement',
    label: 'Agreement',
    description: 'Commission terms and acceptance',
    icon: ShieldCheck,
  },
  {
    href: '/onboarding/teacher',
    label: 'Onboarding',
    description: 'Resume your profile steps',
    icon: KeyRound,
  },
  {
    href: '/teacher/notifications',
    label: 'Notifications',
    description: 'Read your updates and alerts',
    icon: Bell,
  },
];

export function TeacherMobileNav({
  pathname,
  email,
  whatsappVerified,
  signingOut,
  onSignOut,
}: {
  pathname: string;
  email: string;
  whatsappVerified: boolean;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useMemo(() => closeRef, []);

  useEffect(() => {
    if (!moreOpen) {
      return;
    }

    const desktop = window.matchMedia('(min-width: 768px)');
    const closeOnDesktop = () => {
      if (desktop.matches) {
        setMoreOpen(false);
      }
    };

    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);

    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [moreOpen]);

  return (
    <>
      <nav
        aria-label="Teacher mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/70 bg-surface/85 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgb(15_23_42/0.09)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-[720px] grid-cols-4">
          {primaryLinks.map((link) => {
            const active = link.matches(pathname);
            const Icon = link.icon;

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex min-h-16 min-w-11 flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors',
                  active ? 'text-primary' : 'text-ink-secondary hover:bg-subtle hover:text-primary',
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent"
                  />
                ) : null}
                <span
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full transition-colors',
                    active ? 'bg-primary-soft text-primary' : 'text-current',
                  )}
                >
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                {link.label}
              </Link>
            );
          })}

          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              'relative flex min-h-16 min-w-11 flex-col items-center justify-center gap-1 px-2 text-xs font-semibold transition-colors',
              moreOpen ? 'text-primary' : 'text-ink-secondary hover:bg-subtle hover:text-primary',
            )}
            onClick={() => setMoreOpen(true)}
          >
            {moreOpen ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-accent"
              />
            ) : null}
            <span
              className={cn(
                'flex size-8 items-center justify-center rounded-full transition-colors',
                moreOpen ? 'bg-primary-soft text-primary' : 'text-current',
              )}
            >
              <Ellipsis aria-hidden="true" className="size-5" />
            </span>
            More
          </button>
        </div>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent
          showCloseButton={false}
          initialFocus={initialFocus}
          className="inset-x-0 bottom-0 left-0 top-auto h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-t-card rounded-b-none border-x-0 border-b-0 p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-none"
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 pb-4 pt-5">
            <div className="space-y-1">
              <DialogTitle>More</DialogTitle>
              <DialogDescription>
                Profile, notifications, documents and account actions.
              </DialogDescription>
            </div>
            <DialogClose
              ref={closeRef}
              aria-label="Close more menu"
              className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden="true" className="size-4" />
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <nav aria-label="More navigation" className="p-3">
              <ul className="space-y-1">
                {moreLinks.map((link) => {
                  const Icon = link.icon;

                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="flex min-h-14 items-center gap-3 rounded-control px-3 py-2 text-sm hover:bg-subtle"
                        onClick={() => setMoreOpen(false)}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-soft text-primary">
                          <Icon aria-hidden="true" className="size-5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold text-ink">{link.label}</span>
                          <span className="block text-xs text-ink-secondary">
                            {link.description}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="space-y-3 border-t border-line px-5 py-4">
              <p className="break-all text-xs text-ink-secondary">{email}</p>
              <div className="grid gap-2">
                <Link
                  href="/auth/change-password"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline"
                  onClick={() => setMoreOpen(false)}
                >
                  <KeyRound aria-hidden="true" className="size-4" />
                  Change password
                </Link>
                {whatsappVerified ? null : (
                  <Link
                    href="/auth/verify-mobile"
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline"
                    onClick={() => setMoreOpen(false)}
                  >
                    <Smartphone aria-hidden="true" className="size-4" />
                    Verify mobile
                  </Link>
                )}
              </div>
            </div>

            <div className="border-t border-line p-5">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full"
                loading={signingOut}
                onClick={() => void onSignOut()}
              >
                Sign out
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
