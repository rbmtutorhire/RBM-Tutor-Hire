'use client';

import type { WhatsappTemplate } from '@rbm/contracts';
import { Copy, ExternalLink, FileText, Image as ImageIcon, List, Phone, X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

import { Button } from '@/components/ui/button';

import {
  PreviewPlatformTabs,
  ScaledTemplatePreview,
  templatePreviewContent,
  type PreviewPlatform,
} from './template-device-preview';

const languageLabels: Record<string, string> = {
  en: 'English (en)',
  en_US: 'English (United States) (en_US)',
  hi: 'Hindi (hi)',
};

const categoryLabels: Record<WhatsappTemplate['category'], string> = {
  MARKETING: 'Marketing',
  UTILITY: 'Utility',
  AUTHENTICATION: 'Authentication',
};

type TemplateButton = WhatsappTemplate['buttons'][number];

const buttonTypeLabels: Record<TemplateButton['type'], string> = {
  QUICK_REPLY: 'Quick reply',
  URL: 'Website URL',
  PHONE_NUMBER: 'Phone number',
  COPY_CODE: 'Copy code',
};

const buttonIcons: Record<TemplateButton['type'], typeof List> = {
  QUICK_REPLY: List,
  URL: ExternalLink,
  PHONE_NUMBER: Phone,
  COPY_CODE: Copy,
};

function ReadOnlyField({
  label,
  children,
  preserveWhitespace = false,
}: {
  label: string;
  children: ReactNode;
  preserveWhitespace?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold text-ink">{label}</p>
      <div
        className={[
          'rounded-control border border-line bg-subtle/50 px-3 py-2.5 text-sm text-ink',
          preserveWhitespace ? 'whitespace-pre-wrap break-words' : 'break-words',
        ].join(' ')}
      >
        {children}
      </div>
    </div>
  );
}

function TemplateButtonPreview({
  button,
  title,
}: {
  button: TemplateButton;
  title: string;
}) {
  const Icon = buttonIcons[button.type];

  return (
    <div className="space-y-3 rounded-lg border border-line bg-subtle/40 p-3">
      <div className="flex items-center gap-2">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
        <p className="text-sm font-semibold text-ink">{title}</p>
      </div>

      {button.type === 'QUICK_REPLY' ? (
        <ReadOnlyField label="Button text">{button.text}</ReadOnlyField>
      ) : null}

      {button.type === 'URL' ? (
        <>
          <ReadOnlyField label="Button text">{button.text}</ReadOnlyField>
          <ReadOnlyField label="URL">{button.url}</ReadOnlyField>
          {button.example !== undefined && button.example.trim().length > 0 ? (
            <ReadOnlyField label="Example value for {{1}}">{button.example}</ReadOnlyField>
          ) : null}
        </>
      ) : null}

      {button.type === 'PHONE_NUMBER' ? (
        <>
          <ReadOnlyField label="Button text">{button.text}</ReadOnlyField>
          <ReadOnlyField label="Phone number">{button.phone_number}</ReadOnlyField>
        </>
      ) : null}

      {button.type === 'COPY_CODE' ? (
        <ReadOnlyField label="Sample code">{button.example}</ReadOnlyField>
      ) : null}
    </div>
  );
}

export function TemplateBuilderPreviewDialog({
  template,
  platform,
  onPlatformChange,
  onClose,
}: {
  template: WhatsappTemplate;
  platform: PreviewPlatform;
  onPlatformChange: (platform: PreviewPlatform) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const contentHeadingId = useId();
  const previewHeadingId = useId();
  const content = templatePreviewContent(template);
  const categoryLabel = categoryLabels[template.category];
  const typeLabel = template.buttons.length > 0 ? 'With buttons' : 'Simple';
  const languageLabel = languageLabels[template.language] ?? template.language;

  const header =
    template.has_media_header === true
      ? {
          title: 'Media header',
          description: 'Media header sent with the template.',
          icon: ImageIcon,
        }
      : template.header !== null
        ? {
            title: 'Text header',
            description: 'A short plain-text title.',
            icon: FileText,
          }
        : {
            title: 'No header',
            description: 'Starts the message with the body.',
            icon: FileText,
          };
  const HeaderIcon = header.icon;

  const buttonCounts = new Map<TemplateButton['type'], number>();
  const buttons = template.buttons.map((button, index) => {
    const count = (buttonCounts.get(button.type) ?? 0) + 1;
    buttonCounts.set(button.type, count);

    return {
      key: `${button.type}-${index}`,
      button,
      title:
        button.type === 'COPY_CODE'
          ? 'Copy code'
          : `${buttonTypeLabels[button.type]} ${count}`,
    };
  });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      const focusRoot = panelRef.current;

      if (event.key !== 'Tab' || focusRoot === null) {
        return;
      }

      const focusable = Array.from(
        focusRoot.querySelectorAll<HTMLElement>(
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

      if (event.shiftKey && (active === first || !focusRoot.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !focusRoot.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-canvas">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="min-h-full"
      >
        <header className="sticky top-0 z-10 border-b border-line bg-surface">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                WhatsApp templates
              </p>
              <h2 id={titleId} className="break-words text-lg font-semibold text-ink sm:text-xl">
                Preview: {template.name}
              </h2>
            </div>
            <Button
              ref={closeRef}
              type="button"
              variant="outline"
              className="min-h-11 shrink-0 self-start sm:self-auto"
              onClick={onClose}
            >
              <X aria-hidden="true" className="size-4" />
              Close preview
            </Button>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_430px] xl:items-start">
            <section
              aria-labelledby={contentHeadingId}
              className="min-w-0 rounded-card border border-line bg-surface shadow-card"
            >
              <div className="border-b border-line p-4 sm:p-5">
                <h3 id={contentHeadingId} className="text-base font-semibold text-ink">
                  Draft your template
                </h3>
                <p className="mt-1 text-sm text-ink-secondary">
                  Category: {categoryLabel}. Type: {typeLabel}.
                </p>
              </div>

              <div className="space-y-6 p-4 sm:p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <ReadOnlyField label="Name">{template.name}</ReadOnlyField>
                  <ReadOnlyField label="Language">{languageLabel}</ReadOnlyField>
                </div>

                <div className="space-y-3">
                  <p className="text-sm font-semibold text-ink">Header</p>
                  <div className="flex items-start gap-3 rounded-card border border-primary/30 bg-primary-soft/50 p-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-control border border-line bg-surface text-primary">
                      <HeaderIcon aria-hidden="true" className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{header.title}</p>
                      <p className="mt-0.5 text-xs text-ink-secondary">{header.description}</p>
                    </div>
                  </div>
                  {template.header !== null ? (
                    <ReadOnlyField label="Header text">{template.header.text}</ReadOnlyField>
                  ) : null}
                </div>

                <ReadOnlyField label="Body" preserveWhitespace>
                  {template.body}
                </ReadOnlyField>

                <ReadOnlyField label="Footer">
                  {template.footer !== null && template.footer.trim().length > 0 ? (
                    template.footer
                  ) : (
                    <span className="text-ink-secondary">No footer</span>
                  )}
                </ReadOnlyField>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-ink">Buttons</h4>
                    <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink-secondary">
                      {template.buttons.length}/10
                    </span>
                  </div>
                  {buttons.length === 0 ? (
                    <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-secondary">
                      This template has no buttons.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {buttons.map(({ key, button, title }) => (
                        <TemplateButtonPreview key={key} button={button} title={title} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <aside
              aria-labelledby={previewHeadingId}
              className="min-w-0 rounded-card border border-line bg-surface p-4 shadow-card xl:sticky xl:top-24"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h3 id={previewHeadingId} className="text-sm font-semibold text-ink">
                  Live preview
                </h3>
                <span className="rounded-full border border-line bg-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-secondary">
                  Read-only preview
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-secondary">
                Shows the saved template. Placeholders stay literal.
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <PreviewPlatformTabs value={platform} onChange={onPlatformChange} />
              </div>

              <div className="mt-3">
                <ScaledTemplatePreview
                  content={content}
                  platform={platform}
                  availableHeight="max(420px, calc(100dvh - 16rem))"
                  highlightSection={null}
                  scrollSection={null}
                  scrollSignal={0}
                />
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
