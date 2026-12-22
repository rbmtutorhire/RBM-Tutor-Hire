import type { WhatsappTemplate } from '@rbm/contracts';
import { Copy, CornerUpLeft, ExternalLink, Image, List, Phone } from 'lucide-react';

import { cn } from '@/lib/utils';

type TemplateButton = WhatsappTemplate['buttons'][number];

function buttonIcon(type: TemplateButton['type']) {
  switch (type) {
    case 'QUICK_REPLY':
      return CornerUpLeft;
    case 'URL':
      return ExternalLink;
    case 'PHONE_NUMBER':
      return Phone;
    case 'COPY_CODE':
      return Copy;
  }
}

function buttonLabel(button: TemplateButton): string {
  return button.type === 'COPY_CODE' ? 'Copy code' : button.text;
}

export function CampaignMessagePreview({
  template,
  body,
  recipientName,
  className,
}: {
  template: WhatsappTemplate;
  body?: string;
  recipientName: string;
  className?: string;
}) {
  const actionButtons = template.buttons.filter((button) => button.type !== 'QUICK_REPLY');
  const hasQuickReplies = template.buttons.some((button) => button.type === 'QUICK_REPLY');

  return (
    <figure
      className={cn(
        'overflow-hidden rounded-card border border-line bg-[#efeae2]',
        className,
      )}
    >
      <figcaption className="sr-only">Message preview for {recipientName}</figcaption>

      <div className="flex items-center gap-2.5 border-b border-black/5 bg-[#f7f5f3] px-3 py-2">
        <div
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white"
        >
          R
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-5 text-ink">RBMTutorHire</p>
          <p className="text-[10px] text-ink-secondary">online</p>
        </div>
      </div>

      <div className="px-3 py-3">
        <div className="mb-2 flex justify-center">
          <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
            Today
          </span>
        </div>

        <div className="mr-auto w-fit max-w-[92%] rounded-xl rounded-tl-sm border border-black/5 bg-white p-3 shadow-sm">
          {template.has_media_header ? (
            <div className="mb-2 flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-disabled-bg px-4 text-center text-xs font-semibold text-disabled-text">
              <Image aria-hidden="true" className="size-5" />
              Media header (not previewable)
            </div>
          ) : template.header === null ? null : (
            <p className="mb-1.5 break-words text-sm font-semibold leading-5 text-ink">
              {template.header.text}
            </p>
          )}

          <p className="whitespace-pre-wrap break-words text-sm leading-5 text-ink">
            {body ?? template.body}
          </p>

          {template.footer === null ? null : (
            <p className="mt-2 break-words text-xs leading-4 text-ink-muted">
              {template.footer}
            </p>
          )}

          {template.buttons.length === 0 ? null : (
            <div className="mt-2.5 overflow-hidden rounded-lg border border-black/10 bg-[#f7f9fa]">
              {actionButtons.map((button, index) => {
                const Icon = buttonIcon(button.type);

                return (
                  <div
                    key={`${button.type}-${index}`}
                    className={cn(
                      'flex min-h-11 items-center justify-center gap-2 px-3 py-2 text-sm font-semibold text-[#026b9c]',
                      (index < actionButtons.length - 1 || hasQuickReplies) &&
                        'border-b border-black/10',
                    )}
                  >
                    <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                    <span className="min-w-0 break-words">{buttonLabel(button)}</span>
                  </div>
                );
              })}

              {hasQuickReplies ? (
                <div className="flex min-h-11 items-center justify-center gap-2 px-3 py-2 text-sm font-semibold text-[#026b9c]">
                  <List aria-hidden="true" className="size-[18px] shrink-0" />
                  <span>See all options</span>
                </div>
              ) : null}
            </div>
          )}

          <p className="mt-1 text-right text-[10px] text-ink-muted">12:30</p>
        </div>
      </div>
    </figure>
  );
}
