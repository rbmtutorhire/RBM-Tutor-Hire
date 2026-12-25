import type { MouseEventHandler } from 'react';
import Link from 'next/link';

import { cn } from '@/lib/utils';

interface LogoProps {
  inverse?: boolean;
  href?: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export function Logo({ inverse = false, href = '/auth/login', className, onClick }: LogoProps) {
  return (
    <Link
      href={href}
      className={cn('inline-flex min-h-11 items-center gap-1', className)}
      aria-label="RBMTutorHire home"
      onClick={onClick}
    >
      <span
        className={cn(
          'font-serif text-2xl font-semibold tracking-tight',
          inverse ? 'text-ink-inverse' : 'text-primary',
        )}
      >
        RBM
      </span>
      <span
        className={cn(
          'text-2xl font-semibold tracking-tight',
          inverse ? 'text-ink-inverse' : 'text-primary',
        )}
      >
        TutorHire
      </span>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
    </Link>
  );
}
