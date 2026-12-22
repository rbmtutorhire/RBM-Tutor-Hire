'use client';

import { ArrowLeft, LogOut, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';

interface WhatsappAccountMenuProps {
  email: string;
  signingOut: boolean;
  onSignOut: () => Promise<void>;
}

export function WhatsappAccountMenu({ email, signingOut, onSignOut }: WhatsappAccountMenuProps) {
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent): void {
      if (!(event.target instanceof Node)) {
        return;
      }

      if (
        panelRef.current?.contains(event.target) === true ||
        triggerRef.current?.contains(event.target) === true
      ) {
        return;
      }

      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'Escape') {
        return;
      }

      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        aria-label="Account menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title="Account menu"
        className="size-11 min-h-11 rounded-full px-0"
        onClick={() => setOpen((current) => !current)}
      >
        <UserRound aria-hidden="true" className="size-5" />
      </Button>
      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="group"
          aria-label="Account"
          className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-card border border-line bg-surface p-2 shadow-raised"
        >
          <div className="px-3 pb-2 pt-1">
            <p className="text-xs font-medium text-ink-muted">Signed in as</p>
            <p className="break-all text-sm font-semibold text-ink">{email}</p>
          </div>
          <div className="my-1 h-px bg-line" />
          <Link
            href="/admin"
            className="flex min-h-11 items-center gap-2 rounded-control px-3 text-sm font-medium text-primary hover:bg-primary-soft"
            onClick={() => setOpen(false)}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
            Back to Marketplace
          </Link>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={signingOut}
            leadingIcon={<LogOut aria-hidden="true" className="size-4 shrink-0" />}
            className="min-h-11 w-full justify-start px-3 font-medium text-ink hover:bg-subtle"
            onClick={() => void onSignOut()}
          >
            Sign out
          </Button>
        </div>
      ) : null}
    </div>
  );
}
