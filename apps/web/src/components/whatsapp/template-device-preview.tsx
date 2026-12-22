'use client';

import type { WhatsappTemplate } from '@rbm/contracts';
import {
  ArrowLeft,
  BatteryFull,
  Camera,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  List,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Signal,
  Smile,
  Video,
  Wifi,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type PreviewPlatform = 'android' | 'ios';
export type PreviewSection = 'header' | 'body' | 'footer' | 'buttons';

export const previewSectionLabels: Record<PreviewSection, string> = {
  header: 'Header',
  body: 'Body',
  footer: 'Footer',
  buttons: 'Buttons',
};

export interface TemplatePreviewButton {
  type: WhatsappTemplate['buttons'][number]['type'];
  text: string;
}

export interface TemplatePreviewContent {
  headerText: string;
  body: string;
  footer: string;
  buttons: TemplatePreviewButton[];
  hasMediaHeader?: boolean;
}

export function templatePreviewContent(template: WhatsappTemplate): TemplatePreviewContent {
  return {
    headerText: template.header?.text ?? '',
    body: template.body,
    footer: template.footer ?? '',
    hasMediaHeader: template.has_media_header,
    buttons: template.buttons.map((button) => ({
      type: button.type,
      text: 'text' in button ? button.text : '',
    })),
  };
}

function previewButtonLabel(button: TemplatePreviewButton, index: number): string {
  if (button.type === 'COPY_CODE') {
    return 'Copy code';
  }

  return button.text.trim().length === 0 ? `Button ${index + 1}` : button.text.trim();
}

function previewButtonIcon(button: TemplatePreviewButton) {
  if (button.type === 'COPY_CODE') {
    return Copy;
  }

  if (button.type === 'PHONE_NUMBER') {
    return Phone;
  }

  return ExternalLink;
}

export function PreviewPlatformTabs({
  value,
  onChange,
}: {
  value: PreviewPlatform;
  onChange: (platform: PreviewPlatform) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Preview device"
      className="inline-flex rounded-full border border-line bg-subtle p-1"
    >
      {(['android', 'ios'] as const).map((platform) => (
        <button
          key={platform}
          type="button"
          aria-pressed={value === platform}
          className={[
            'min-h-11 rounded-full px-3 text-xs font-semibold capitalize transition',
            value === platform ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
          ].join(' ')}
          onClick={() => onChange(platform)}
        >
          {platform === 'ios' ? 'iOS' : 'Android'}
        </button>
      ))}
    </div>
  );
}

const PREVIEW_DEVICES: Record<
  PreviewPlatform,
  { width: number; height: number; bezel: number; radius: number }
> = {
  android: { width: 360, height: 800, bezel: 6, radius: 28 },
  ios: { width: 390, height: 844, bezel: 9, radius: 48 },
};

function previewOuterSize(platform: PreviewPlatform): { width: number; height: number } {
  const device = PREVIEW_DEVICES[platform];

  return {
    width: device.width + device.bezel * 2,
    height: device.height + device.bezel * 2,
  };
}

export function TemplatePreviewScreen({
  content,
  platform,
  highlightSection,
  scrollSection,
  scrollSignal,
  className,
}: {
  content: TemplatePreviewContent;
  platform: PreviewPlatform;
  highlightSection: PreviewSection | null;
  scrollSection: PreviewSection | null;
  scrollSignal: number;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLParagraphElement>(null);
  const bodyRef = useRef<HTMLParagraphElement>(null);
  const footerRef = useRef<HTMLParagraphElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const body = content.body;
  const actionButtons = content.buttons.filter((button) => button.type !== 'QUICK_REPLY');
  const hasQuickReplies = content.buttons.some((button) => button.type === 'QUICK_REPLY');
  const isAndroid = platform === 'android';
  const highlightClass = (section: PreviewSection) =>
    highlightSection === section ? 'rounded-sm ring-2 ring-primary/70 ring-offset-2' : '';

  useEffect(() => {
    if (scrollSection === null || scrollSignal === 0) {
      return;
    }

    const container = scrollRef.current;
    const target =
      scrollSection === 'header'
        ? headerRef.current
        : scrollSection === 'body'
          ? bodyRef.current
          : scrollSection === 'footer'
            ? footerRef.current
            : buttonsRef.current;

    if (container === null || target === null) {
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const scale = containerRect.width / Math.max(1, container.clientWidth);
    const delta = (targetRect.top - containerRect.top) / (scale === 0 ? 1 : scale);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    container.scrollTo({
      top: Math.max(0, container.scrollTop + delta - 12),
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }, [scrollSection, scrollSignal]);

  return (
    <div
      className={['flex h-full w-full flex-col overflow-hidden bg-[#efeae2]', className].join(' ')}
    >
      <div className="shrink-0 bg-[#f7f5f3]">
        {isAndroid ? (
          <div className="flex h-7 items-center justify-between px-4 pt-1 text-[10px] font-semibold text-ink">
            <span>9:41</span>
            <div className="flex items-center gap-1">
              <Signal aria-hidden="true" className="size-3" />
              <Wifi aria-hidden="true" className="size-3" />
              <BatteryFull aria-hidden="true" className="size-3.5" />
            </div>
          </div>
        ) : (
          <div className="relative flex h-7 items-center justify-between px-5 pt-1 text-[10px] font-semibold text-ink">
            <span className="relative z-10">9:41</span>
            <span
              aria-hidden="true"
              className="absolute left-1/2 top-1 h-4 w-16 -translate-x-1/2 rounded-full bg-ink"
            />
            <div className="relative z-10 flex items-center gap-1">
              <Signal aria-hidden="true" className="size-3" />
              <Wifi aria-hidden="true" className="size-3" />
              <BatteryFull aria-hidden="true" className="size-3.5" />
            </div>
          </div>
        )}

        <div className="flex min-h-[60px] items-center gap-2.5 border-b border-black/5 px-3 py-2">
          <ArrowLeft aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
          <div className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white">
            R
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold leading-5 text-ink">RBMTutorHire</p>
            <p className="text-[10px] text-ink-secondary">online</p>
          </div>
          <Phone aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
          <Video aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
          <MoreVertical aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
        </div>
      </div>

      <div
        ref={scrollRef}
        role="region"
        aria-label="Message preview conversation"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex min-h-full flex-col justify-start px-3 py-3">
          <div className="mb-2 flex justify-center">
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
              Today
            </span>
          </div>

          <div className="mr-auto w-fit max-w-[88%] rounded-xl rounded-tl-sm border border-black/5 bg-white p-3 shadow-sm">
            {content.hasMediaHeader === true ? (
              <div className="mb-2 flex min-h-24 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong bg-disabled-bg text-xs font-semibold text-disabled-text">
                <ImageIcon aria-hidden="true" className="size-5" />
                Media header (not previewable)
              </div>
            ) : content.headerText.trim().length > 0 ? (
              <p
                ref={headerRef}
                className={`mb-1.5 text-[14px] font-semibold leading-5 text-ink ${highlightClass('header')}`}
              >
                {content.headerText}
              </p>
            ) : null}
            <p
              ref={bodyRef}
              className={`whitespace-pre-wrap break-words text-[14px] leading-5 text-ink ${highlightClass('body')}`}
            >
              {body.length === 0 ? 'Your message preview appears here.' : body}
            </p>
            {content.footer.trim().length > 0 ? (
              <p
                ref={footerRef}
                className={`mt-2 text-[11px] leading-4 text-ink-muted ${highlightClass('footer')}`}
              >
                {content.footer}
              </p>
            ) : null}
            {content.buttons.length > 0 ? (
              <div
                ref={buttonsRef}
                className={`mt-2.5 overflow-hidden rounded-lg border border-black/10 bg-white ${highlightClass('buttons')}`}
              >
                {actionButtons.map((button, index) => {
                  const Icon = previewButtonIcon(button);

                  return (
                    <div
                      key={`${button.type}-${index}`}
                      className="flex min-h-11 items-center justify-center gap-2 border-b border-black/10 px-3 py-2 text-[14px] font-semibold text-[#027eb5] last:border-b-0"
                    >
                      <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                      <span className="min-w-0 break-words">
                        {previewButtonLabel(button, index)}
                      </span>
                    </div>
                  );
                })}
                {hasQuickReplies ? (
                  <div className="flex min-h-11 items-center justify-center gap-2 px-3 py-2 text-[14px] font-semibold text-[#027eb5]">
                    <List aria-hidden="true" className="size-[18px] shrink-0" />
                    <span>See all options</span>
                  </div>
                ) : null}
              </div>
            ) : null}
            <p className="mt-1 text-right text-[10px] text-ink-muted">12:30</p>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-2.5 pb-2 pt-1.5">
        <div className="flex min-h-9 flex-1 items-center gap-2 rounded-full bg-white px-2.5 py-1.5 text-[11px] text-ink-muted">
          <Smile aria-hidden="true" className="size-[18px] shrink-0" />
          <span className="min-w-0 flex-1 truncate">Message</span>
          <Paperclip aria-hidden="true" className="size-[18px] shrink-0" />
          <Camera aria-hidden="true" className="size-[18px] shrink-0" />
        </div>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#008069] text-white">
          <Mic aria-hidden="true" className="size-[18px]" />
        </div>
      </div>
      {isAndroid ? null : (
        <div aria-hidden="true" className="mx-auto mb-1.5 h-1 w-28 rounded-full bg-ink/30" />
      )}
    </div>
  );
}

function TemplatePreviewFrame({
  content,
  platform,
  highlightSection,
  scrollSection,
  scrollSignal,
}: {
  content: TemplatePreviewContent;
  platform: PreviewPlatform;
  highlightSection: PreviewSection | null;
  scrollSection: PreviewSection | null;
  scrollSignal: number;
}) {
  const device = PREVIEW_DEVICES[platform];
  const outer = previewOuterSize(platform);

  return (
    <div
      data-testid="template-preview"
      className="overflow-hidden border-solid border-ink/85 bg-ink shadow-raised"
      style={{
        width: outer.width,
        height: outer.height,
        borderWidth: device.bezel,
        borderRadius: device.radius,
        boxSizing: 'border-box',
      }}
    >
      <div
        className="h-full w-full overflow-hidden"
        style={{ borderRadius: Math.max(0, device.radius - device.bezel) }}
      >
        <TemplatePreviewScreen
          content={content}
          platform={platform}
          highlightSection={highlightSection}
          scrollSection={scrollSection}
          scrollSignal={scrollSignal}
        />
      </div>
    </div>
  );
}

function usePreviewScale(targetWidth: number, targetHeight: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const node = containerRef.current;

    if (node === null) {
      return;
    }

    const element: HTMLDivElement = node;

    function updateScale(): void {
      const rect = element.getBoundingClientRect();

      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      const next = Math.min(1, rect.width / targetWidth, rect.height / targetHeight);
      setScale((current) => (Math.abs(current - next) < 0.001 ? current : next));
    }

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(element);

    return () => observer.disconnect();
  }, [targetHeight, targetWidth]);

  return { containerRef, scale };
}

export function ScaledTemplatePreview({
  content,
  platform,
  availableHeight,
  highlightSection,
  scrollSection,
  scrollSignal,
}: {
  content: TemplatePreviewContent;
  platform: PreviewPlatform;
  availableHeight: string;
  highlightSection: PreviewSection | null;
  scrollSection: PreviewSection | null;
  scrollSignal: number;
}) {
  const outer = previewOuterSize(platform);
  const { containerRef, scale } = usePreviewScale(outer.width, outer.height);
  const sizeNote = scale < 0.999 ? 'Scaled to fit.' : 'Actual size.';

  return (
    <div className="mx-auto w-full">
      <div
        ref={containerRef}
        className="relative w-full"
        style={{ height: `min(${outer.height}px, ${availableHeight})` }}
      >
        <div
          className="absolute left-1/2 top-0 -translate-x-1/2"
          style={{ width: outer.width * scale, height: outer.height * scale }}
        >
          <div
            style={{
              width: outer.width,
              height: outer.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <TemplatePreviewFrame
              content={content}
              platform={platform}
              highlightSection={highlightSection}
              scrollSection={scrollSection}
              scrollSignal={scrollSignal}
            />
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] leading-4 text-ink-muted">
        Recipient view. {sizeNote} Preview only; quick replies appear under “See all options”.
      </p>
    </div>
  );
}
