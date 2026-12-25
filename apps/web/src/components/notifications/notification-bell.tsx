'use client';

import type { NotificationRole } from '@rbm/contracts';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useNotificationUnreadCount } from '@/components/notifications/use-notification-unread-count';
import { formatUnreadBadge } from '@/lib/notifications';
import { cn } from '@/lib/utils';

export function NotificationBellLink({
  role,
  href,
  className,
}: {
  role: NotificationRole;
  href: string;
  className?: string;
}) {
  const pathname = usePathname();
  const { unreadCount } = useNotificationUnreadCount(role);
  const badge = formatUnreadBadge(unreadCount);
  const active = pathname === href;
  const label =
    unreadCount !== undefined && unreadCount > 0
      ? `Notifications, ${unreadCount} unread`
      : 'Notifications';

  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative inline-flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-ink-secondary transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus',
        active && 'border-primary bg-primary-soft text-primary',
        className,
      )}
    >
      <Bell aria-hidden="true" className="size-5" />
      {badge === null ? null : (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold leading-none text-accent-contrast shadow-sm"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
