import type { WhatsappTemplate } from '@rbm/contracts';
import { Copy, CornerUpLeft, ExternalLink, Image, Phone } from 'lucide-react';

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

export function TemplateMessagePreview({
  template,
  body,
  className,
}: {
  template: WhatsappTemplate;
  body?: string;
  className?: string;
}) {
  return (
    <div className={cn('rounded-card border border-line bg-subtle p-3 sm:p-4', className)}>
      <div className="ml-auto max-w-sm">
        <div className="rounded-2xl rounded-tr-sm border border-line bg-success-soft px-3 py-2.5 shadow-none">
          {template.has_media_header ? (
            <div className="mb-2 flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-disabled-bg text-xs font-semibold text-disabled-text">
              <Image aria-hidden="true" className="size-5" />
              Media header (not previewable)
            </div>
          ) : template.header === null ? null : (
            <p className="mb-1.5 break-words text-sm font-semibold text-ink">
              {template.header.text}
            </p>
          )}
          <p className="whitespace-pre-wrap break-words text-sm text-ink">
            {body ?? template.body}
          </p>
          {template.footer === null ? null : (
            <p className="mt-2 break-words text-xs text-ink-muted">{template.footer}</p>
          )}
          <p className="mt-1 text-right text-[10px] text-ink-muted">Preview</p>
        </div>

        {template.buttons.length === 0 ? null : (
          <div className="overflow-hidden rounded-2xl rounded-tr-sm border border-line bg-surface">
            {template.buttons.map((button, index) => {
              const Icon = buttonIcon(button.type);

              return (
                <div
                  key={`${button.type}-${index}`}
                  className={cn(
                    'flex min-h-11 items-center justify-center gap-2 px-3 py-2 text-sm font-semibold text-primary',
                    index > 0 && 'border-t border-line',
                  )}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="break-words">{buttonLabel(button)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
