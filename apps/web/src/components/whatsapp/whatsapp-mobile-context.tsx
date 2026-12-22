'use client';

import { Building2, ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { WhatsappAccountSwitcher } from '@/components/whatsapp/whatsapp-account-switcher';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { WhatsappAudienceSwitcher } from '@/components/whatsapp/whatsapp-audience-switcher';

export function WhatsappMobileContext({ audienceScoped }: { audienceScoped: boolean }) {
  const titleId = useId();
  const descriptionId = useId();
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const { selectedAccount, selectedAudience } = useWhatsappAccount();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const title = audienceScoped ? 'Account and audience' : 'Account';
  const description = audienceScoped
    ? 'Choose the brand account and audience. Switching reloads this page.'
    : 'Choose the brand account. Switching reloads this page.';
  const summary = [
    selectedAccount?.name ?? 'Select account',
    audienceScoped ? (selectedAudience?.name ?? 'Select audience') : null,
  ]
    .filter((value): value is string => value !== null)
    .join(' · ');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    const desktopQuery = window.matchMedia('(min-width: 640px)');
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }

      if (event.key !== 'Tab' || panelRef.current === null) {
        return;
      }

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null);

      if (focusable.length === 0) {
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (first === undefined || last === undefined) {
        return;
      }

      const active = document.activeElement;

      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    function handleBreakpointChange(event: MediaQueryListEvent): void {
      if (event.matches) {
        setOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    desktopQuery.addEventListener('change', handleBreakpointChange);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      desktopQuery.removeEventListener('change', handleBreakpointChange);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [open]);

  const sheet =
    mounted && open
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setOpen(false);
              }
            }}
          >
            <div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              aria-describedby={descriptionId}
              className="flex h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-card border border-line bg-surface shadow-raised"
            >
              <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-5">
                <div className="space-y-1">
                  <h2 id={titleId} className="text-lg font-semibold text-ink">
                    {title}
                  </h2>
                  <p id={descriptionId} className="text-sm text-ink-secondary">
                    {description}
                  </p>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  aria-label="Close context"
                  className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
                  onClick={() => setOpen(false)}
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                <WhatsappAccountSwitcher />
                {audienceScoped ? <WhatsappAudienceSwitcher /> : null}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={audienceScoped ? 'Change account and audience' : 'Change account'}
        aria-controls={open ? panelId : undefined}
        className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-control border border-line-strong bg-surface px-3 py-2 text-left text-ink hover:border-primary"
        onClick={() => setOpen(true)}
      >
        <Building2 aria-hidden="true" className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
            {title}
          </span>
          <span className="block truncate text-sm font-semibold text-ink">{summary}</span>
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      </button>
      {sheet}
    </>
  );
}
