import { cn } from '@/lib/utils';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Tabs({ className, ...props }: { className?: string; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLDivElement>, 'children'>) {
  return <div className={cn('flex flex-wrap gap-1 border-b border-line', className)} role="tablist" {...props} />;
}

export function Tab({
  active,
  className,
  children,
  ...props
}: {
  active: boolean;
  className?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        'inline-flex min-h-9 items-center border-b-2 px-3 py-2 text-sm font-semibold transition-colors',
        active
          ? 'border-accent text-primary'
          : 'border-transparent text-ink-secondary hover:text-primary',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
