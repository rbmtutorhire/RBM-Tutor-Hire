'use client';

import {
  Bell,
  BellRing,
  Building2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  FolderCog,
  FolderOpen,
  History,
  House,
  KeyRound,
  LayoutTemplate,
  ListFilter,
  LogOut,
  MailCheck,
  Menu,
  MessageCircle,
  MessageSquare,
  ReceiptText,
  ScrollText,
  Settings2,
  ShieldCheck,
  Smartphone,
  SquareKanban,
  TriangleAlert,
  UserCog,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';

import type { AdminAccess } from '@rbm/contracts';

import { AdminAccountMenu } from '@/components/admin/admin-account-menu';
import { NotificationBellLink } from '@/components/notifications/notification-bell';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Logo } from '@/components/ui/logo';
import { getAdminEnvironmentLabel } from '@/lib/admin-environment';
import {
  adminHasAccessKey,
  adminHasPermission,
  adminLandingPath,
  type AdminPermissionKey,
} from '@/lib/admin-permissions';
import { cn } from '@/lib/utils';

type AdminGroupKey = 'content' | 'notifications' | 'team';

interface AdminNavLinkItem {
  type: 'link';
  id: string;
  label: string;
  icon: LucideIcon;
  access: AdminPermissionKey;
  href?: string;
  active?: (pathname: string, searchView: string | null | undefined) => boolean;
}

interface AdminNavGroup {
  type: 'group';
  key: AdminGroupKey;
  label: string;
  icon: LucideIcon;
  items: AdminNavLinkItem[];
}

type AdminNavEntry = AdminNavLinkItem | AdminNavGroup;

interface AdminNavSection {
  label?: string;
  items: AdminNavEntry[];
}

function isPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function pendingTeachersActive(
  pathname: string,
  searchView: string | null | undefined,
): boolean {
  if (!isPath(pathname, '/admin/teachers')) {
    return false;
  }

  return searchView === null || searchView === undefined || searchView === 'pending';
}

function allTeachersActive(pathname: string, searchView: string | null | undefined): boolean {
  return isPath(pathname, '/admin/teachers') && !pendingTeachersActive(pathname, searchView);
}

const navSections: AdminNavSection[] = [
  {
    items: [
      {
        type: 'link',
        id: 'dashboard',
        href: '/admin',
        label: 'Dashboard',
        icon: House,
        access: 'dashboard',
        active: (pathname) => pathname === '/admin',
      },
    ],
  },
  {
    label: 'Approvals',
    items: [
      {
        type: 'link',
        id: 'pending-teachers',
        href: '/admin/teachers?view=pending',
        label: 'Pending teachers',
        icon: ClipboardCheck,
        access: 'teachers_pending',
        active: pendingTeachersActive,
      },
      {
        type: 'link',
        id: 'onboarding-funnel',
        href: '/admin/onboarding/funnel',
        label: 'Onboarding funnel',
        icon: ListFilter,
        access: 'onboarding_funnel',
        active: (pathname) => isPath(pathname, '/admin/onboarding/funnel'),
      },
    ],
  },
  {
    label: 'Marketplace',
    items: [
      {
        type: 'link',
        id: 'teachers',
        href: '/admin/teachers?view=all',
        label: 'Teachers',
        icon: UsersRound,
        access: 'teachers',
        active: allTeachersActive,
      },
      {
        type: 'link',
        id: 'schools',
        href: '/admin/schools',
        label: 'Schools',
        icon: Building2,
        access: 'schools',
        active: (pathname) => isPath(pathname, '/admin/schools'),
      },
      {
        type: 'link',
        id: 'requirements',
        href: '/admin/requirements',
        label: 'Requirements',
        icon: ClipboardList,
        access: 'requirements',
        active: (pathname) => isPath(pathname, '/admin/requirements'),
      },
      {
        type: 'link',
        id: 'pipeline',
        href: '/admin/requests',
        label: 'Pipeline',
        icon: SquareKanban,
        access: 'pipeline',
        active: (pathname) => isPath(pathname, '/admin/requests'),
      },
      {
        type: 'link',
        id: 'messages',
        href: '/admin/messages',
        label: 'Messages',
        icon: MessageSquare,
        access: 'admin_messages',
        active: (pathname) => isPath(pathname, '/admin/messages'),
      },
    ],
  },
  {
    label: 'Finance',
    items: [
      {
        type: 'link',
        id: 'commissions',
        label: 'Commissions',
        icon: Wallet,
        access: 'commissions',
      },
      {
        type: 'link',
        id: 'invoices',
        label: 'Invoices',
        icon: ReceiptText,
        access: 'invoices',
      },
    ],
  },
  {
    items: [
      {
        type: 'group',
        key: 'content',
        label: 'Content',
        icon: FolderOpen,
        items: [
          {
            type: 'link',
            id: 'masters',
            href: '/admin/masters',
            label: 'Master data',
            icon: FolderCog,
            access: 'master_data',
            active: (pathname) => isPath(pathname, '/admin/masters'),
          },
          {
            type: 'link',
            id: 'terms',
            label: 'Terms',
            icon: ScrollText,
            access: 'terms',
          },
        ],
      },
      {
        type: 'group',
        key: 'notifications',
        label: 'Notifications',
        icon: Bell,
        items: [
          {
            type: 'link',
            id: 'templates',
            href: '/admin/templates',
            label: 'Templates',
            icon: LayoutTemplate,
            access: 'templates',
            active: (pathname) => isPath(pathname, '/admin/templates'),
          },
          {
            type: 'link',
            id: 'notification-settings',
            href: '/admin/notifications/settings',
            label: 'Channel settings',
            icon: Settings2,
            access: 'channel_settings',
            active: (pathname) => isPath(pathname, '/admin/notifications/settings'),
          },
          {
            type: 'link',
            id: 'email-delivery',
            href: '/admin/notifications/email-delivery',
            label: 'Email delivery',
            icon: MailCheck,
            access: 'email_delivery',
            active: (pathname) => isPath(pathname, '/admin/notifications/email-delivery'),
          },
          {
            type: 'link',
            id: 'delivery-failures',
            href: '/admin/notifications/deliveries',
            label: 'Delivery failures',
            icon: TriangleAlert,
            access: 'delivery_failures',
            active: (pathname) => isPath(pathname, '/admin/notifications/deliveries'),
          },
          {
            type: 'link',
            id: 'my-notifications',
            href: '/admin/notifications',
            label: 'My notifications',
            icon: BellRing,
            access: 'admin_notifications',
            active: (pathname) => pathname === '/admin/notifications',
          },
        ],
      },
      {
        type: 'group',
        key: 'team',
        label: 'Team & Access',
        icon: UserCog,
        items: [
          {
            type: 'link',
            id: 'team-members',
            href: '/admin/team',
            label: 'Members',
            icon: UsersRound,
            access: 'team_access',
            active: (pathname) => pathname === '/admin/team',
          },
          {
            type: 'link',
            id: 'team-roles',
            href: '/admin/team/roles',
            label: 'Roles & permissions',
            icon: ShieldCheck,
            access: 'team_access',
            active: (pathname) => isPath(pathname, '/admin/team/roles'),
          },
        ],
      },
      {
        type: 'link',
        id: 'audit-log',
        href: '/admin/audit-logs',
        label: 'Audit log',
        icon: History,
        access: 'audit_log',
        active: (pathname) => isPath(pathname, '/admin/audit-logs'),
      },
      {
        type: 'link',
        id: 'whatsapp-marketing',
        href: '/admin/whatsapp',
        label: 'WhatsApp Marketing',
        icon: MessageCircle,
        access: 'whatsapp_marketing',
        active: (pathname) => isPath(pathname, '/admin/whatsapp'),
      },
    ],
  },
];

function buildNavSections(admin: AdminAccess | undefined): AdminNavSection[] {
  const result: AdminNavSection[] = [];

  for (const section of navSections) {
    const items: AdminNavEntry[] = [];

    for (const entry of section.items) {
      if (entry.type === 'link') {
        if (adminHasAccessKey(admin, entry.access)) {
          items.push(entry);
        }

        continue;
      }

      const groupItems = entry.items.filter((item) => adminHasAccessKey(admin, item.access));

      if (groupItems.length > 0) {
        items.push({ ...entry, items: groupItems });
      }
    }

    if (items.length > 0) {
      result.push({ ...section, items });
    }
  }

  return result;
}

function isLinkActive(
  item: AdminNavLinkItem,
  pathname: string,
  searchView: string | null | undefined,
): boolean {
  return item.active?.(pathname, searchView) === true;
}

function AdminNavLinks({
  admin,
  pathname,
  searchView,
  openGroups,
  onToggleGroup,
  onNavigate,
}: {
  admin: AdminAccess | undefined;
  pathname: string;
  searchView: string | null | undefined;
  openGroups: Record<AdminGroupKey, boolean>;
  onToggleGroup: (key: AdminGroupKey) => void;
  onNavigate?: () => void;
}) {
  const baseId = useId();
  const sections = buildNavSections(admin);

  function renderLink(item: AdminNavLinkItem) {
    const Icon = item.icon;

    if (item.href === undefined) {
      return (
        <span
          aria-disabled="true"
          title={`${item.label} is coming later`}
          className="flex min-h-11 items-start gap-2.5 rounded-control px-3 py-2 text-ink-muted"
        >
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{item.label}</span>
            <span className="mt-0.5 inline-flex rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
              Coming later
            </span>
          </span>
        </span>
      );
    }

    const isActive = isLinkActive(item, pathname, searchView);

    return (
      <Link
        href={item.href}
        aria-current={isActive ? 'page' : undefined}
        className={cn(
          'group relative flex min-h-11 items-center gap-2.5 rounded-control px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-primary text-ink-inverse shadow-[0_8px_20px_rgb(18_59_102/0.18)]'
            : 'text-ink-secondary hover:bg-primary-soft/70 hover:text-primary',
        )}
        onClick={onNavigate}
      >
        {isActive ? (
          <span
            aria-hidden="true"
            className="absolute inset-y-2.5 -left-3 w-1 rounded-r-full bg-accent"
          />
        ) : null}
        <Icon
          aria-hidden="true"
          className={cn(
            'size-4 shrink-0',
            isActive ? 'text-ink-inverse' : 'text-ink-muted group-hover:text-primary',
          )}
        />
        <span className="min-w-0 flex-1">{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="space-y-4">
      {sections.map((section, sectionIndex) => (
        <div key={section.label ?? `section-${sectionIndex}`}>
          {section.label !== undefined ? (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              {section.label}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {section.items.map((entry) => {
              if (entry.type === 'link') {
                return <li key={entry.id}>{renderLink(entry)}</li>;
              }

              const Icon = entry.icon;
              const isOpen = openGroups[entry.key];
              const containsActive = entry.items.some((item) =>
                isLinkActive(item, pathname, searchView),
              );
              const panelId = `${baseId}-${entry.key}`;

              return (
                <li key={entry.key}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm font-medium text-ink-secondary transition-colors hover:bg-primary-soft/70 hover:text-primary"
                    onClick={() => onToggleGroup(entry.key)}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span className="min-w-0 flex-1">{entry.label}</span>
                    {containsActive && !isOpen ? (
                      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
                    ) : null}
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none',
                        isOpen && 'rotate-180',
                      )}
                    />
                  </button>
                  <ul
                    id={panelId}
                    hidden={!isOpen}
                    className="ml-4 mt-0.5 space-y-0.5 border-l border-line pl-2"
                  >
                    {entry.items.map((item) => (
                      <li key={item.id}>{renderLink(item)}</li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function AdminNavWithSearch({
  admin,
  pathname,
  openGroups,
  onToggleGroup,
  onNavigate,
}: {
  admin: AdminAccess | undefined;
  pathname: string;
  openGroups: Record<AdminGroupKey, boolean>;
  onToggleGroup: (key: AdminGroupKey) => void;
  onNavigate?: () => void;
}) {
  const searchParams = useSearchParams();

  return (
    <AdminNavLinks
      admin={admin}
      pathname={pathname}
      searchView={searchParams.get('view')}
      openGroups={openGroups}
      onToggleGroup={onToggleGroup}
      onNavigate={onNavigate}
    />
  );
}

function AdminNav({
  admin,
  pathname,
  openGroups,
  onToggleGroup,
  onNavigate,
}: {
  admin: AdminAccess | undefined;
  pathname: string;
  openGroups: Record<AdminGroupKey, boolean>;
  onToggleGroup: (key: AdminGroupKey) => void;
  onNavigate?: () => void;
}) {
  return (
    <Suspense
      fallback={
        <AdminNavLinks
          admin={admin}
          pathname={pathname}
          searchView={undefined}
          openGroups={openGroups}
          onToggleGroup={onToggleGroup}
          onNavigate={onNavigate}
        />
      }
    >
      <AdminNavWithSearch
        admin={admin}
        pathname={pathname}
        openGroups={openGroups}
        onToggleGroup={onToggleGroup}
        onNavigate={onNavigate}
      />
    </Suspense>
  );
}

export function AdminShell({
  children,
  admin,
  pathname,
  email,
  whatsappVerified,
  signingOut,
  onSignOut,
}: {
  children: ReactNode;
  admin: AdminAccess | undefined;
  pathname: string;
  email: string;
  whatsappVerified: boolean;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const environmentLabel = getAdminEnvironmentLabel();
  const closeRef = useRef<HTMLButtonElement>(null);
  const initialFocus = useMemo(() => closeRef, []);
  const homeHref = useMemo(() => adminLandingPath(admin) ?? '/admin', [admin]);
  const contentActive = isPath(pathname, '/admin/masters');
  const notificationsActive =
    isPath(pathname, '/admin/templates') || isPath(pathname, '/admin/notifications');
  const teamActive = isPath(pathname, '/admin/team');
  const [openGroups, setOpenGroups] = useState<Record<AdminGroupKey, boolean>>(() => ({
    content: contentActive,
    notifications: notificationsActive,
    team: teamActive,
  }));

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    setOpenGroups((current) => {
      const next = { ...current };

      if (contentActive) {
        next.content = true;
      }

      if (notificationsActive) {
        next.notifications = true;
      }

      if (teamActive) {
        next.team = true;
      }

      return next.content === current.content &&
        next.notifications === current.notifications &&
        next.team === current.team
        ? current
        : next;
    });
  }, [contentActive, notificationsActive, teamActive]);

  useEffect(() => {
    if (!navOpen) {
      return;
    }

    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => {
      if (desktop.matches) {
        setNavOpen(false);
      }
    };

    closeOnDesktop();
    desktop.addEventListener('change', closeOnDesktop);

    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [navOpen]);

  function toggleGroup(key: AdminGroupKey): void {
    setOpenGroups((current) => ({ ...current, [key]: !current[key] }));
  }

  return (
    <div className="admin-app admin-ambient flex min-h-dvh bg-canvas">
      <a
        href="#admin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-control focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink-inverse"
      >
        Skip to main content
      </a>

      <aside className="admin-sidebar sticky top-0 z-40 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-white/70 lg:flex">
        <div className="px-5 pb-5 pt-5">
          <Logo href={homeHref} />
          <p className="mt-1 pl-0.5 text-xs font-medium text-ink-muted">Marketplace operations</p>
        </div>

        <nav aria-label="Admin navigation" className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          <AdminNav
            admin={admin}
            pathname={pathname}
            openGroups={openGroups}
            onToggleGroup={toggleGroup}
          />
        </nav>

        <div className="space-y-2 border-t border-white/80 px-5 py-4">
          <p className="break-all text-xs text-ink-muted">{email}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link
              href="/auth/change-password"
              className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <KeyRound aria-hidden="true" className="size-3.5" />
              Change password
            </Link>
            {whatsappVerified ? null : (
              <Link
                href="/auth/verify-mobile"
                className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Smartphone aria-hidden="true" className="size-3.5" />
                Verify mobile
              </Link>
            )}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="admin-topbar sticky top-0 z-30 border-b">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              className="size-11 min-h-11 shrink-0 rounded-full px-0 lg:hidden"
              onClick={() => setNavOpen(true)}
            >
              <Menu aria-hidden="true" className="size-5" />
            </Button>

            <Logo href={homeHref} className="shrink-0 lg:hidden" />

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span
                className="hidden items-center gap-1.5 rounded-full border border-primary/10 bg-primary-soft/80 px-2.5 py-1 text-xs font-semibold text-primary sm:inline-flex"
                title={`Environment: ${environmentLabel}`}
              >
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                {environmentLabel}
              </span>
              <span className="hidden truncate text-sm font-medium text-ink-secondary xl:inline">
                Marketplace operations
              </span>
            </div>

            {adminHasPermission(admin, 'admin_notifications') ? (
              <NotificationBellLink role="admin" href="/admin/notifications" />
            ) : null}

            <AdminAccountMenu
              email={email}
              whatsappVerified={whatsappVerified}
              canUseWhatsApp={adminHasPermission(admin, 'whatsapp_marketing')}
              signingOut={signingOut}
              onSignOut={onSignOut}
            />
          </div>
        </header>

        <main
          id="admin-main-content"
          className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:px-8 lg:pb-16 lg:pt-10"
        >
          {children}
        </main>

        <footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 pb-8 text-xs text-ink-muted sm:px-6 lg:px-8">
          <span>RBMTutorHire · Admin console</span>
          <nav aria-label="Account links" className="flex flex-wrap items-center gap-4">
            <Link className="underline" href="/auth/change-password">
              Change password
            </Link>
            {whatsappVerified ? null : (
              <Link className="underline" href="/auth/verify-mobile">
                Verify mobile
              </Link>
            )}
          </nav>
        </footer>
      </div>

      <Dialog open={navOpen} onOpenChange={setNavOpen}>
        <DialogContent
          showCloseButton={false}
          initialFocus={initialFocus}
          className="left-0 top-0 h-dvh max-h-dvh w-[20rem] max-w-[calc(100vw-3rem)] translate-x-0 translate-y-0 gap-0 rounded-none border-y-0 border-l-0 p-0 sm:max-w-[20rem]"
        >
          <DialogTitle className="sr-only">Admin navigation</DialogTitle>
          <DialogDescription className="sr-only">
            Move between admin workspace sections and manage your account.
          </DialogDescription>

          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 pb-4 pt-5">
            <div className="min-w-0 flex-1 space-y-1">
              <Logo href={homeHref} onClick={() => setNavOpen(false)} />
              <p className="pl-0.5 text-xs font-medium text-ink-muted">Marketplace operations</p>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/10 bg-primary-soft/80 px-2.5 py-1 text-xs font-semibold text-primary sm:hidden"
                title={`Environment: ${environmentLabel}`}
              >
                <ShieldCheck aria-hidden="true" className="size-3.5" />
                {environmentLabel}
              </span>
            </div>
            <DialogClose
              ref={closeRef}
              aria-label="Close navigation"
              className="-mr-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden="true" className="size-5" />
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <nav aria-label="Admin navigation" className="p-3">
              <AdminNav
                admin={admin}
                pathname={pathname}
                openGroups={openGroups}
                onToggleGroup={toggleGroup}
                onNavigate={() => setNavOpen(false)}
              />
            </nav>

            <div className="space-y-2 border-t border-line px-5 py-4">
              <p className="text-xs font-medium text-ink-muted">Signed in as</p>
              <p className="break-all text-sm font-semibold text-ink">{email}</p>
              <div className="grid gap-1 pt-1">
                <Link
                  href="/auth/change-password"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
                  onClick={() => setNavOpen(false)}
                >
                  <KeyRound aria-hidden="true" className="size-4" />
                  Change password
                </Link>
                {whatsappVerified ? null : (
                  <Link
                    href="/auth/verify-mobile"
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary hover:underline"
                    onClick={() => setNavOpen(false)}
                  >
                    <Smartphone aria-hidden="true" className="size-4" />
                    Verify mobile
                  </Link>
                )}
              </div>
            </div>
          </div>

          <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full"
              loading={signingOut}
              leadingIcon={<LogOut aria-hidden="true" className="size-4" />}
              onClick={() => void onSignOut()}
            >
              Sign out
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
