'use client';

import type {
  WhatsappSettings,
  WhatsappTemplate,
  WhatsappTemplateCreate,
  WhatsappTemplateUpdate,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BatteryFull,
  Camera,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  GalleryHorizontal,
  Image as ImageIcon,
  KeyRound,
  List,
  Megaphone,
  Mic,
  MoreVertical,
  MousePointerClick,
  Paperclip,
  Phone,
  Plus,
  Signal,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  Video,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSnackbar } from '@/components/ui/snackbar';
import { api, ApiError, fieldErrors } from '@/lib/api-client';

export type TemplateBuilderMode = 'create' | 'edit' | 'version';
type TemplateType = 'buttons' | 'simple';
type BuilderStep = 'type' | 'content';

type TemplateFormButtonType = 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE';
type UrlMode = 'static' | 'dynamic';
type PreviewPlatform = 'android' | 'ios';

interface TemplateFormButton {
  type: TemplateFormButtonType;
  text: string;
  url: string;
  urlMode: UrlMode;
  example: string;
  phoneNumber: string;
}

function newButton(type: TemplateFormButtonType, text = ''): TemplateFormButton {
  return {
    type,
    text,
    url: '',
    urlMode: 'static',
    example: '',
    phoneNumber: '',
  };
}

function orderButtons(buttons: TemplateFormButton[]): TemplateFormButton[] {
  return [
    ...buttons.filter((button) => button.type !== 'QUICK_REPLY'),
    ...buttons.filter((button) => button.type === 'QUICK_REPLY'),
  ];
}

function withDynamicToken(value: string): string {
  const url = value.trim();

  if (url.length === 0) {
    return '';
  }

  if (url.includes('{{1}}')) {
    return url;
  }

  return /[=/?&]$/.test(url) ? `${url}{{1}}` : `${url}/{{1}}`;
}

type TemplateLanguage = WhatsappTemplateCreate['language'];

interface TemplateForm {
  name: string;
  language: TemplateLanguage;
  category: WhatsappTemplate['category'];
  templateType: TemplateType;
  headerEnabled: boolean;
  headerText: string;
  body: string;
  footer: string;
  buttons: TemplateFormButton[];
}

const languageOptions = [
  { value: 'en', label: 'English (en)' },
  { value: 'en_US', label: 'English (United States) (en_US)' },
  { value: 'hi', label: 'Hindi (hi)' },
];

const sampleValues = ['Asha Sharma', '12345', 'Noida', '18 Dec'];

function initialForm(template: WhatsappTemplate | undefined): TemplateForm {
  return {
    name: template?.name ?? '',
    language: (template?.language as TemplateLanguage | undefined) ?? 'en_US',
    category: template?.category ?? 'MARKETING',
    templateType: template === undefined || template.buttons.length > 0 ? 'buttons' : 'simple',
    headerEnabled: template?.header != null,
    headerText: template?.header?.text ?? '',
    body: template?.body ?? '',
    footer: template?.footer ?? '',
    buttons: orderButtons(
      template?.buttons.map((button) => ({
        type: button.type,
        text: 'text' in button ? button.text : '',
        url: button.type === 'URL' ? button.url : '',
        urlMode: button.type === 'URL' && button.url.includes('{{1}}') ? 'dynamic' : 'static',
        example: 'example' in button ? (button.example ?? '') : '',
        phoneNumber: button.type === 'PHONE_NUMBER' ? button.phone_number : '',
      })) ?? [],
    ),
  };
}

function hasTemplateToken(value: string): boolean {
  return /\{\{|\}\}/.test(value);
}

function variablePositions(body: string): number[] {
  return [
    ...new Set(
      Array.from(body.matchAll(/\{\{([0-9]+)\}\}/g))
        .map((match) => Number(match[1]))
        .filter((position) => Number.isInteger(position) && position > 0),
    ),
  ].sort((left, right) => left - right);
}

function validateForm(form: TemplateForm): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!/^[a-z0-9_]{1,100}$/.test(form.name)) {
    errors.name = 'Use lowercase letters, numbers and underscores, up to 100 characters.';
  }

  if (form.body.trim().length === 0) {
    errors.body = 'Add a message body.';
  } else if (form.body.length > 1024) {
    errors.body = 'Keep the body at 1024 characters or fewer.';
  } else {
    const positions = variablePositions(form.body);
    const remainder = form.body.replace(/\{\{[0-9]+\}\}/g, '');

    if (hasTemplateToken(remainder)) {
      errors.body = 'Fix the malformed placeholder. Use {{1}}, {{2}} and so on.';
    } else if (positions.length > 0) {
      const highest = Math.max(...positions);

      for (let position = 1; position <= highest; position += 1) {
        if (!positions.includes(position)) {
          errors.body = `Placeholders must run from {{1}} to {{${highest}}}.`;
          break;
        }
      }
    }
  }

  if (form.headerEnabled) {
    if (form.headerText.trim().length === 0) {
      errors['header.text'] = 'Add header text or choose no header.';
    } else if (form.headerText.trim().length > 60) {
      errors['header.text'] = 'Keep the header at 60 characters or fewer.';
    } else if (hasTemplateToken(form.headerText)) {
      errors['header.text'] = 'Header text cannot contain placeholders.';
    }
  }

  if (form.footer.trim().length > 60) {
    errors.footer = 'Keep the footer at 60 characters or fewer.';
  }

  if (form.templateType === 'buttons') {
    const urlCount = form.buttons.filter((button) => button.type === 'URL').length;
    const phoneCount = form.buttons.filter((button) => button.type === 'PHONE_NUMBER').length;
    const copyCount = form.buttons.filter((button) => button.type === 'COPY_CODE').length;

    if (form.buttons.length > 10) {
      errors.buttons = 'Use at most 10 buttons.';
    }

    if (urlCount > 2) {
      errors.buttons = 'Use at most 2 website buttons.';
    }

    if (phoneCount > 1) {
      errors.buttons = 'Use at most 1 phone number button.';
    }

    if (copyCount > 1) {
      errors.buttons = 'Use at most 1 copy code button.';
    }

    let groups = 0;
    let lastGroup: 'quick' | 'action' | null = null;

    form.buttons.forEach((button, index) => {
      const group = button.type === 'QUICK_REPLY' ? 'quick' : 'action';

      if (group !== lastGroup) {
        groups += 1;
        lastGroup = group;

        if (groups > 2) {
          errors[`buttons.${index}.type`] =
            'Keep all quick replies together and all action buttons together.';
        }
      }

      if (button.type === 'COPY_CODE') {
        if (button.example.trim().length === 0) {
          errors[`buttons.${index}.example`] = 'Add a sample code.';
        } else if (button.example.trim().length > 20) {
          errors[`buttons.${index}.example`] = 'Keep the sample code at 20 characters or fewer.';
        }

        return;
      }

      if (button.text.trim().length === 0) {
        errors[`buttons.${index}.text`] = 'Add button text.';
      } else if (button.text.trim().length > 25) {
        errors[`buttons.${index}.text`] = 'Keep button text at 25 characters or fewer.';
      }

      if (button.type === 'PHONE_NUMBER') {
        if (button.phoneNumber.trim().length === 0) {
          errors[`buttons.${index}.phone_number`] = 'Add the phone number to call.';
        } else if (!/^\+?[0-9]{8,20}$/.test(button.phoneNumber.trim())) {
          errors[`buttons.${index}.phone_number`] = 'Use 8-20 digits, with an optional leading +.';
        }

        return;
      }

      if (button.type !== 'URL') {
        return;
      }

      const url = button.url.trim();

      if (url.length === 0) {
        errors[`buttons.${index}.url`] = 'Add a URL.';
        return;
      }

      const tokenCount = url.match(/\{\{1\}\}/g)?.length ?? 0;
      const prefix = url.endsWith('{{1}}') ? url.slice(0, -6) : '';

      if (hasTemplateToken(url)) {
        if (
          tokenCount !== 1 ||
          !url.endsWith('{{1}}') ||
          hasTemplateToken(prefix) ||
          !/^https?:\/\/[^\s{}]+$/i.test(prefix)
        ) {
          errors[`buttons.${index}.url`] =
            'Use a valid URL with one {{1}} variable at the very end.';
          return;
        }

        if (button.example.trim().length === 0) {
          errors[`buttons.${index}.example`] = 'Add an example value for {{1}}.';
        } else if (/\s/.test(button.example.trim())) {
          errors[`buttons.${index}.example`] = 'The example value cannot contain spaces.';
        }

        return;
      }

      if (!/^https?:\/\/[^\s{}]+$/i.test(url)) {
        errors[`buttons.${index}.url`] = 'Use a valid http:// or https:// URL.';
      }
    });
  }

  return errors;
}

function contentFrom(form: TemplateForm): WhatsappTemplateUpdate {
  return {
    header:
      form.headerEnabled && form.headerText.trim().length > 0
        ? { type: 'text', text: form.headerText.trim() }
        : null,
    body: form.body,
    footer: form.footer.trim().length > 0 ? form.footer.trim() : null,
    buttons:
      form.templateType === 'buttons'
        ? orderButtons(form.buttons).map((button) => {
            if (button.type === 'COPY_CODE') {
              return { type: 'COPY_CODE' as const, example: button.example.trim() };
            }

            if (button.type === 'PHONE_NUMBER') {
              return {
                type: 'PHONE_NUMBER' as const,
                text: button.text.trim(),
                phone_number: button.phoneNumber.trim(),
              };
            }

            if (button.type === 'URL') {
              return {
                type: 'URL' as const,
                text: button.text.trim(),
                url: button.url.trim(),
                ...(button.url.includes('{{1}}') ? { example: button.example.trim() } : {}),
              };
            }

            return { type: 'QUICK_REPLY' as const, text: button.text.trim() };
          })
        : [],
  };
}

function replaceVariables(body: string, samples: Record<number, string>): string {
  return body.replace(/\{\{([0-9]+)\}\}/g, (token, rawPosition: string) => {
    const position = Number(rawPosition);
    const sample = samples[position]?.trim();

    return sample === undefined || sample.length === 0 ? token : sample;
  });
}

function apiMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The template could not be saved.';
}

function warningList(settings: WhatsappSettings | undefined, form: TemplateForm): string[] {
  const warnings: string[] = [];
  const body = form.body.toLocaleLowerCase();
  const links = [
    ...(form.templateType === 'buttons'
      ? form.buttons.filter((button) => button.type === 'URL').map((button) => button.url)
      : []),
    ...form.body.matchAll(/https?:\/\/[^\s]+/gi),
  ]
    .map((value) => (typeof value === 'string' ? value : value[0]))
    .join(' ')
    .toLocaleLowerCase();

  const promotional = (settings?.promotional_words ?? []).filter(
    (word) => word.trim().length > 0 && body.includes(word.toLocaleLowerCase()),
  );

  if (form.category === 'UTILITY' && promotional.length > 0) {
    warnings.push(
      `This utility template mentions promotional wording (${promotional.join(', ')}). Meta may treat it as marketing.`,
    );
  }

  const shortLinks = (settings?.short_link_domains ?? []).filter(
    (domain) => domain.trim().length > 0 && links.includes(domain.toLocaleLowerCase()),
  );

  if (shortLinks.length > 0) {
    warnings.push(
      `A link uses a shortener (${shortLinks.join(', ')}). Meta may reject or flag shortened links.`,
    );
  }

  return warnings;
}

function previewButtonLabel(button: TemplateFormButton, index: number): string {
  if (button.type === 'COPY_CODE') {
    return 'Copy code';
  }

  return button.text.trim().length === 0 ? `Button ${index + 1}` : button.text.trim();
}

function previewButtonIcon(button: TemplateFormButton) {
  if (button.type === 'COPY_CODE') {
    return Copy;
  }

  if (button.type === 'PHONE_NUMBER') {
    return Phone;
  }

  return ExternalLink;
}

function PreviewPlatformTabs({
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
            'min-h-9 rounded-full px-3 text-xs font-semibold capitalize transition',
            value === platform
              ? 'bg-surface text-ink shadow-sm'
              : 'text-ink-muted hover:text-ink',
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

function TemplatePreviewScreen({
  form,
  samples,
  platform,
  className,
}: {
  form: TemplateForm;
  samples: Record<number, string>;
  platform: PreviewPlatform;
  className?: string;
}) {
  const body = replaceVariables(form.body, samples);
  const actionButtons = form.buttons.filter((button) => button.type !== 'QUICK_REPLY');
  const hasQuickReplies = form.buttons.some((button) => button.type === 'QUICK_REPLY');
  const isAndroid = platform === 'android';

  return (
    <div
      className={[
        'flex h-full w-full flex-col overflow-hidden bg-[#efeae2]',
        className,
      ].join(' ')}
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
            <p className="text-[10px] text-ink-muted">online</p>
          </div>
          <Phone aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
          <Video aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
          <MoreVertical aria-hidden="true" className="size-[18px] shrink-0 text-ink" />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-h-full flex-col justify-start px-3 py-3">
          <div className="mb-2 flex justify-center">
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
              Today
            </span>
          </div>

          <div className="mr-auto w-fit max-w-[88%] rounded-xl rounded-tl-sm border border-black/5 bg-white p-3 shadow-sm">
            {form.headerEnabled && form.headerText.trim().length > 0 ? (
              <p className="mb-1.5 text-[14px] font-semibold leading-5 text-ink">
                {form.headerText}
              </p>
            ) : null}
            <p className="whitespace-pre-wrap break-words text-[14px] leading-5 text-ink">
              {body.length === 0 ? 'Your message preview appears here.' : body}
            </p>
            {form.footer.trim().length > 0 ? (
              <p className="mt-2 text-[11px] leading-4 text-ink-muted">{form.footer}</p>
            ) : null}
            {form.templateType === 'buttons' && form.buttons.length > 0 ? (
              <div className="mt-2.5 overflow-hidden rounded-lg border border-black/10 bg-[#f7f9fa]">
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
  form,
  samples,
  platform,
}: {
  form: TemplateForm;
  samples: Record<number, string>;
  platform: PreviewPlatform;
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
        <TemplatePreviewScreen form={form} samples={samples} platform={platform} />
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

function ScaledTemplatePreview({
  form,
  samples,
  platform,
  availableHeight,
}: {
  form: TemplateForm;
  samples: Record<number, string>;
  platform: PreviewPlatform;
  availableHeight: string;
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
            <TemplatePreviewFrame form={form} samples={samples} platform={platform} />
          </div>
        </div>
      </div>
      <p className="mt-2 text-center text-[11px] leading-4 text-ink-muted">
        Recipient view. {sizeNote} Preview only; quick replies appear under “See all options”.
      </p>
    </div>
  );
}

function FieldError({ id, children }: { id?: string; children?: string }) {
  return children === undefined ? null : (
    <p id={id} className="text-sm text-danger">
      {children}
    </p>
  );
}

function ButtonGroup({
  title,
  description,
  count,
  limit,
  addLabel,
  onAdd,
  addDisabled,
  children,
}: {
  title: string;
  description: string;
  count: number;
  limit: number;
  addLabel: string;
  onAdd: () => void;
  addDisabled: boolean;
  children: ReactNode;
}) {
  return (
    <div className="rounded-card border border-line p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="text-xs text-ink-muted">{description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs tabular-nums text-ink-muted">
            {count}/{limit}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={addDisabled}
            onClick={onAdd}
          >
            <Plus aria-hidden="true" className="size-4" />
            {addLabel}
          </Button>
        </div>
      </div>
      {count > 0 ? <div className="mt-3 space-y-3">{children}</div> : null}
    </div>
  );
}

function SampleValuesForm({
  body,
  samples,
  idPrefix,
  onFillSamples,
  onSampleChange,
  onClose,
}: {
  body: string;
  samples: Record<number, string>;
  idPrefix: string;
  onFillSamples: () => void;
  onSampleChange: (position: number, value: string) => void;
  onClose: () => void;
}) {
  const positions = variablePositions(body);
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstInputRef.current?.focus();
  }, []);

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink">Sample values</p>
          <p className="text-xs text-ink-muted">
            {positions.length === 0
              ? 'This template has no variables.'
              : `${positions.length} variable${positions.length === 1 ? '' : 's'}. Preview only; samples are not saved.`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close sample values"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      {positions.length === 0 ? null : (
        <>
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={onFillSamples}
            >
              <Sparkles aria-hidden="true" className="size-4" />
              Fill samples
            </Button>
          </div>
          <div className="max-h-[min(60dvh,26rem)] overflow-y-auto overscroll-contain pr-1">
            <div className="grid grid-cols-2 gap-3">
              {positions.map((position, index) => {
                const inputId = `${idPrefix}-${position}`;

                return (
                  <FormField key={position} id={inputId} label={`Variable ${position}`}>
                    <Input
                      ref={index === 0 ? firstInputRef : undefined}
                      id={inputId}
                      value={samples[position] ?? ''}
                      placeholder={`Sample ${position}`}
                      onChange={(event) => onSampleChange(position, event.target.value)}
                    />
                  </FormField>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function PreviewPanel({
  form,
  samples,
  warnings,
  platform,
  onPlatformChange,
  onFillSamples,
  onSampleChange,
}: {
  form: TemplateForm;
  samples: Record<number, string>;
  warnings: string[];
  platform: PreviewPlatform;
  onPlatformChange: (platform: PreviewPlatform) => void;
  onFillSamples: () => void;
  onSampleChange: (position: number, value: string) => void;
}) {
  const positions = variablePositions(form.body);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const samplesButtonRef = useRef<HTMLButtonElement>(null);
  const samplesPopoverRef = useRef<HTMLDivElement>(null);
  const samplesPanelId = useId();

  useEffect(() => {
    if (positions.length === 0) {
      setSamplesOpen(false);
    }
  }, [positions.length]);

  useEffect(() => {
    if (!samplesOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent): void {
      const target = event.target;

      if (!(target instanceof Node)) {
        return;
      }

      if (
        samplesButtonRef.current?.contains(target) === true ||
        samplesPopoverRef.current?.contains(target) === true
      ) {
        return;
      }

      setSamplesOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSamplesOpen(false);
        window.setTimeout(() => samplesButtonRef.current?.focus(), 0);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [samplesOpen]);

  return (
    <aside className="space-y-4 xl:sticky xl:top-4 xl:max-h-[calc(100dvh-2rem)] xl:self-start xl:overflow-y-auto xl:overscroll-contain xl:pr-1">
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">Live preview</h3>
          <p className="text-xs text-ink-muted">
            Recipient view. Sample values replace each placeholder. Action buttons use their own
            icons; quick replies sit behind See all options.
          </p>
        </div>
        <div className="hidden flex-wrap items-center justify-between gap-2 xl:flex">
          <PreviewPlatformTabs value={platform} onChange={onPlatformChange} />
          {positions.length > 0 ? (
            <span className="relative inline-flex">
              <Button
                ref={samplesButtonRef}
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                aria-expanded={samplesOpen}
                aria-controls={samplesPanelId}
                onClick={() => setSamplesOpen((current) => !current)}
              >
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                Samples
              </Button>
              {samplesOpen ? (
                <div
                  ref={samplesPopoverRef}
                  id={samplesPanelId}
                  role="dialog"
                  aria-label="Sample values"
                  className="absolute right-0 top-full z-20 mt-2 max-h-[calc(100dvh-12rem)] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-card border border-line bg-surface p-4 shadow-xl"
                >
                  <SampleValuesForm
                    body={form.body}
                    samples={samples}
                    idPrefix="sample-desktop"
                    onFillSamples={onFillSamples}
                    onSampleChange={onSampleChange}
                    onClose={() => {
                      setSamplesOpen(false);
                      window.setTimeout(() => samplesButtonRef.current?.focus(), 0);
                    }}
                  />
                </div>
              ) : null}
            </span>
          ) : null}
        </div>
        <p className="text-xs text-ink-muted xl:hidden">
          Use <span className="font-semibold text-ink">Preview</span> in the step header to open the
          device preview and edit sample values.
        </p>
      </div>

      {warnings.length > 0 ? (
        <Alert
          variant="warning"
          title={warnings.length === 1 ? 'Content warning' : 'Content warnings'}
          className="p-3 text-xs"
        >
          <ul className="list-disc space-y-1 pl-4">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <div className="hidden xl:block">
        <ScaledTemplatePreview
          form={form}
          samples={samples}
          platform={platform}
          availableHeight="calc(100dvh - 8rem)"
        />
      </div>

    </aside>
  );
}

function TemplatePreviewSheet({
  open,
  form,
  samples,
  platform,
  onPlatformChange,
  onFillSamples,
  onSampleChange,
  onClose,
}: {
  open: boolean;
  form: TemplateForm;
  samples: Record<number, string>;
  platform: PreviewPlatform;
  onPlatformChange: (platform: PreviewPlatform) => void;
  onFillSamples: () => void;
  onSampleChange: (position: number, value: string) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const samplesButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const samplesPanelId = useId();
  const positions = variablePositions(form.body);
  const [samplesOpen, setSamplesOpen] = useState(false);
  const samplesOpenRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    samplesOpenRef.current = samplesOpen;
  }, [samplesOpen]);

  useEffect(() => {
    if (!open) {
      setSamplesOpen(false);
    }
  }, [open]);

  function closeSamples(): void {
    setSamplesOpen(false);
    window.setTimeout(() => samplesButtonRef.current?.focus(), 0);
  }

  useEffect(() => {
    if (!open) {
      return;
    }

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault();

        if (samplesOpenRef.current) {
          setSamplesOpen(false);
          window.setTimeout(() => samplesButtonRef.current?.focus(), 0);
          return;
        }

        onCloseRef.current();
        return;
      }

      const focusRoot = samplesOpenRef.current ? drawerRef.current : panelRef.current;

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
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex h-[100dvh] w-full flex-col rounded-none bg-surface shadow-xl sm:h-auto sm:max-h-[92dvh] sm:max-w-lg sm:rounded-card"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 sm:px-4 sm:py-3">
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-sm font-semibold text-ink sm:text-base">
              Message preview
            </h2>
            <p className="hidden text-xs text-ink-muted sm:block">
              Recipient view. Preview only; nothing is sent from here.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close message preview"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-secondary hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 sm:px-4">
          <PreviewPlatformTabs value={platform} onChange={onPlatformChange} />
          {positions.length > 0 ? (
            <Button
              ref={samplesButtonRef}
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              aria-expanded={samplesOpen}
              aria-controls={samplesPanelId}
              onClick={() => setSamplesOpen((current) => !current)}
            >
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              Samples
            </Button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 bg-surface sm:p-4">
          <div data-testid="template-preview-mobile" className="h-full sm:hidden">
            <TemplatePreviewScreen form={form} samples={samples} platform={platform} />
          </div>
          <div className="hidden h-full items-center justify-center sm:flex">
            <ScaledTemplatePreview
              form={form}
              samples={samples}
              platform={platform}
              availableHeight="calc(92dvh - 11rem)"
            />
          </div>
        </div>

        {samplesOpen ? (
          <div
            className="absolute inset-0 z-20 flex items-end bg-ink/50 sm:p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeSamples();
              }
            }}
          >
            <div
              ref={drawerRef}
              id={samplesPanelId}
              role="dialog"
              aria-modal="true"
              aria-label="Sample values"
              tabIndex={-1}
              className="max-h-[80dvh] w-full overflow-y-auto overscroll-contain rounded-t-card bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-card"
            >
              <SampleValuesForm
                body={form.body}
                samples={samples}
                idPrefix="sample-mobile"
                onFillSamples={onFillSamples}
                onSampleChange={onSampleChange}
                onClose={closeSamples}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SelectionCard({
  selected,
  disabled,
  title,
  description,
  icon,
  badge,
  onClick,
}: {
  selected: boolean;
  disabled?: boolean;
  title: string;
  description: string;
  icon: ReactNode;
  badge?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={[
        'relative flex min-h-11 w-full items-start gap-3 rounded-card border p-4 text-left transition',
        selected ? 'border-primary bg-primary/5 ring-2 ring-primary/30' : 'border-line bg-surface',
        disabled
          ? 'cursor-not-allowed opacity-55'
          : 'hover:border-primary/50 hover:bg-subtle/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
      ].join(' ')}
    >
      <span
        aria-hidden="true"
        className={[
          'mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-control',
          selected ? 'bg-primary text-white' : 'bg-subtle text-ink-secondary',
        ].join(' ')}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-ink">{title}</span>
          {badge === undefined ? null : (
            <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
              {badge}
            </span>
          )}
        </span>
        <span className="block text-xs leading-5 text-ink-muted">{description}</span>
      </span>
      {selected ? <Check aria-hidden="true" className="size-5 shrink-0 text-primary" /> : null}
    </button>
  );
}

function BuilderStepHeader({
  step,
  title,
  description,
  summary,
  headingId,
  onChange,
  actions,
}: {
  step: string;
  title: string;
  description: string;
  summary?: string;
  headingId?: string;
  onChange?: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
          {step}
        </span>
        <div className="space-y-1">
          <h2 id={headingId} className="text-base font-semibold text-ink">
            {title}
          </h2>
          <p className="text-sm text-ink-secondary">{description}</p>
          {summary === undefined ? null : (
            <p className="text-xs font-medium text-primary">{summary}</p>
          )}
        </div>
      </div>
      {onChange === undefined && actions === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2 self-start">
          {onChange === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-11"
              onClick={onChange}
            >
              Change
            </Button>
          )}
          {actions}
        </div>
      )}
    </div>
  );
}

export function TemplateBuilder({
  mode,
  template,
  onClose,
  onSaved,
}: {
  mode: TemplateBuilderMode;
  template?: WhatsappTemplate;
  onClose: () => void;
  onSaved: (template: WhatsappTemplate) => void;
}) {
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const formRef = useRef<HTMLFormElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [form, setForm] = useState<TemplateForm>(() => initialForm(template));
  const [initialFingerprint] = useState(() => JSON.stringify(initialForm(template)));
  const [step, setStep] = useState<BuilderStep>(mode === 'edit' ? 'content' : 'type');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [samples, setSamples] = useState<Record<number, string>>({});
  const [previewPlatform, setPreviewPlatform] = useState<PreviewPlatform>('android');
  const [previewOpen, setPreviewOpen] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'settings'],
    queryFn: () => api.admin.whatsapp.settings.get(),
    staleTime: 60_000,
  });

  const positions = variablePositions(form.body);
  const warnings = useMemo(() => warningList(settingsQuery.data, form), [form, settingsQuery.data]);
  const dirty = JSON.stringify(form) !== initialFingerprint;
  const title =
    mode === 'edit'
      ? 'Edit draft template'
      : mode === 'version'
        ? 'New template version'
        : 'New template draft';

  useEffect(() => {
    setSamples((current) => {
      let changed = false;
      const next = { ...current };

      for (const position of variablePositions(form.body)) {
        if (next[position] === undefined) {
          next[position] = `Sample ${position}`;
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [form.body]);

  function revealFirstError(): void {
    window.setTimeout(() => {
      const invalid = formRef.current?.querySelector<HTMLElement>(
        '[aria-invalid="true"]:not([disabled])',
      );

      if (invalid !== undefined && invalid !== null) {
        invalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        invalid.focus({ preventScroll: true });
        return;
      }

      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  }

  function continueToContent(): void {
    setStep('content');
    window.setTimeout(() => {
      contentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  }

  function changeType(): void {
    setStep('type');
    window.setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 0);
  }

  const saveMutation = useMutation({
    mutationFn: (input: {
      form: TemplateForm;
      content: WhatsappTemplateUpdate;
    }): Promise<WhatsappTemplate> => {
      if (mode === 'edit' && template !== undefined) {
        return api.admin.whatsapp.templates.update(template.template_id, input.content);
      }

      const body: WhatsappTemplateCreate = {
        name: input.form.name,
        language: input.form.language,
        category: input.form.category,
        ...input.content,
        ...(mode === 'version' && template !== undefined
          ? { based_on_template_id: template.template_id }
          : {}),
      };

      return api.admin.whatsapp.templates.create(body);
    },
    onSuccess: async (saved) => {
      success(
        mode === 'version'
          ? 'New version created'
          : mode === 'edit'
            ? 'Draft saved'
            : 'Draft created',
      );
      await queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'templates'] });
      onSaved(saved);
      onClose();
    },
    onError: (error) => {
      const fields = fieldErrors(error);
      const nextErrors = { ...fields };

      if (error instanceof ApiError && error.code === 'TEMPLATE_NAME_TAKEN') {
        nextErrors.name = error.message;
      }

      const hasFieldErrors = Object.keys(nextErrors).length > 0;
      const message = hasFieldErrors
        ? 'Fix the highlighted fields before saving.'
        : apiMessage(error);

      setErrors(nextErrors);
      setSaveError(hasFieldErrors ? null : message);
      revealFirstError();
    },
  });

  function requestClose(): void {
    if (saveMutation.isPending) {
      return;
    }

    if (dirty) {
      setConfirmCloseOpen(true);
      return;
    }

    onClose();
  }

  useEffect(() => {
    if (step === 'content') {
      nameRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [dirty]);

  function setField<K extends keyof TemplateForm>(key: K, value: TemplateForm[K]): void {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      const next = { ...current };
      const fieldKey = key === 'headerText' ? 'header.text' : key;
      delete next[fieldKey];
      return next;
    });
    setSaveError(null);
  }

  function updateButton(index: number, patch: Partial<TemplateFormButton>): void {
    setForm((current) => ({
      ...current,
      buttons: current.buttons.map((button, buttonIndex) =>
        buttonIndex === index ? { ...button, ...patch } : button,
      ),
    }));
    setErrors((current) => {
      const prefix = `buttons.${index}.`;
      const next = Object.fromEntries(
        Object.entries(current).filter(([key]) => !key.startsWith(prefix)),
      );
      return next;
    });
    setSaveError(null);
  }

  function clearButtonErrors(): void {
    setErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith('buttons'))),
    );
  }

  function canAddButton(type: TemplateFormButtonType): boolean {
    if (form.buttons.length >= 10) {
      return false;
    }

    if (type === 'URL') {
      return form.buttons.filter((button) => button.type === 'URL').length < 2;
    }

    if (type === 'PHONE_NUMBER') {
      return form.buttons.every((button) => button.type !== 'PHONE_NUMBER');
    }

    if (type === 'COPY_CODE') {
      return form.buttons.every((button) => button.type !== 'COPY_CODE');
    }

    return true;
  }

  function addButton(type: TemplateFormButtonType, text = ''): void {
    if (!canAddButton(type)) {
      return;
    }

    setForm((current) => ({
      ...current,
      buttons: orderButtons([...current.buttons, newButton(type, text)]),
    }));
    clearButtonErrors();
    setSaveError(null);
  }

  function removeButton(index: number): void {
    setForm((current) => ({
      ...current,
      buttons: current.buttons.filter((_, buttonIndex) => buttonIndex !== index),
    }));
    clearButtonErrors();
    setSaveError(null);
  }

  function addStopPromosButton(): void {
    if (!canAddButton('QUICK_REPLY')) {
      return;
    }

    addButton('QUICK_REPLY', 'Stop Promos');
  }

  function insertVariable(position: number): void {
    const token = `{{${position}}}`;
    const textarea = bodyRef.current;
    const start = textarea?.selectionStart ?? form.body.length;
    const end = textarea?.selectionEnd ?? start;
    const nextBody = `${form.body.slice(0, start)}${token}${form.body.slice(end)}`;

    setField('body', nextBody);
    window.requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function fillSamples(): void {
    setSamples(
      Object.fromEntries(
        positions.map((position, index) => [
          position,
          sampleValues[index % sampleValues.length] ?? `Sample ${position}`,
        ]),
      ),
    );
  }

  function submit(): void {
    if (saveMutation.isPending) {
      return;
    }

    const nextErrors = validateForm(form);

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSaveError(null);
      revealFirstError();
      return;
    }

    setErrors({});
    setSaveError(null);
    saveMutation.mutate({ form, content: contentFrom(form) });
  }

  const insertPositions = [...new Set([...positions, Math.max(0, ...positions) + 1])];
  const hasStopPromos = form.buttons.some(
    (button) =>
      button.type === 'QUICK_REPLY' && button.text.trim().toLocaleLowerCase() === 'stop promos',
  );
  const indexedButtons = (type: TemplateFormButtonType) =>
    form.buttons.flatMap((button, index) => (button.type === type ? [{ button, index }] : []));
  const urlButtons = indexedButtons('URL');
  const phoneButtons = indexedButtons('PHONE_NUMBER');
  const copyButtons = indexedButtons('COPY_CODE');
  const quickReplyButtons = indexedButtons('QUICK_REPLY');
  const nameLocked = mode !== 'create';
  const categoryLabel = form.category === 'MARKETING' ? 'Marketing' : 'Utility';
  const typeLabel = form.templateType === 'buttons' ? 'With buttons' : 'Simple';
  const stepOneSummary = `${categoryLabel} · ${typeLabel}`;

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              WhatsApp templates
            </p>
            <h1 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h1>
            <p className="max-w-2xl text-sm text-ink-secondary">
              {mode === 'edit'
                ? 'Draft content can change until it is submitted to Meta.'
                : mode === 'version'
                  ? 'The approved or rejected version stays available while this one is reviewed.'
                  : 'Save a draft first, then submit it to Meta for approval.'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            onClick={requestClose}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to templates
          </Button>
        </div>

        <form
          ref={formRef}
          className="space-y-4"
          aria-busy={saveMutation.isPending}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {mode === 'edit' ? null : (
            <section
              aria-labelledby="template-type-heading"
              className="overflow-hidden rounded-card border border-line bg-surface shadow-card"
            >
              <BuilderStepHeader
                step="1"
                title="Category and template type"
                headingId="template-type-heading"
                description="Choose what this message is for and how the message should look."
                summary={step === 'content' ? stepOneSummary : undefined}
                onChange={step === 'content' ? changeType : undefined}
              />

              {step === 'type' ? (
                <div className="space-y-6 p-4 sm:p-5">
                  <fieldset role="radiogroup" className="space-y-3">
                    <legend className="text-sm font-semibold text-ink">Category</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <SelectionCard
                        selected={form.category === 'MARKETING'}
                        title="Marketing"
                        description="Promotions, announcements and re-engagement messages."
                        icon={<Megaphone aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setField('category', 'MARKETING');
                        }}
                      />
                      <SelectionCard
                        selected={form.category === 'UTILITY'}
                        title="Utility"
                        description="Order updates, account notices and requested information."
                        icon={<Wrench aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setField('category', 'UTILITY');
                        }}
                      />
                      <SelectionCard
                        selected={false}
                        disabled
                        title="Authentication"
                        description="One-time codes and login verification."
                        icon={<KeyRound aria-hidden="true" className="size-5" />}
                        badge="Coming later"
                      />
                    </div>
                  </fieldset>

                  <fieldset role="radiogroup" className="space-y-3">
                    <legend className="text-sm font-semibold text-ink">Template type</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <SelectionCard
                        selected={form.templateType === 'buttons'}
                        title="Buttons"
                        description="Add up to 10 website, phone, copy code or quick reply buttons."
                        icon={<MousePointerClick aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setForm((current) => ({ ...current, templateType: 'buttons' }));
                          setSaveError(null);
                        }}
                      />
                      <SelectionCard
                        selected={form.templateType === 'simple'}
                        title="Simple"
                        description="Header, body and footer without buttons."
                        icon={<FileText aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setForm((current) => ({
                            ...current,
                            templateType: 'simple',
                            buttons: [],
                          }));
                          setSaveError(null);
                        }}
                      />
                      <SelectionCard
                        selected={false}
                        disabled
                        title="Carousel"
                        description="Multiple swipeable cards in one message."
                        icon={<GalleryHorizontal aria-hidden="true" className="size-5" />}
                        badge="Coming later"
                      />
                      <SelectionCard
                        selected={false}
                        disabled
                        title="Pay Checkout"
                        description="Collect payment inside the conversation."
                        icon={<CreditCard aria-hidden="true" className="size-5" />}
                        badge="Coming later"
                      />
                    </div>
                  </fieldset>

                  <p className="rounded-card border border-line bg-subtle/50 p-3 text-xs text-ink-muted">
                    Authentication, media headers, carousel and Pay Checkout are not available in
                    this release. Start with text or no header; you can add website, phone, copy
                    code and quick reply buttons.
                  </p>
                </div>
              ) : null}
            </section>
          )}

          <section
            ref={contentRef}
            aria-labelledby="template-content-heading"
            className="scroll-mt-4 rounded-card border border-line bg-surface shadow-card"
          >
            <BuilderStepHeader
              step="2"
              title="Draft your template"
              headingId="template-content-heading"
              description={
                step === 'type'
                  ? 'Pick a category and template type above to continue.'
                  : `Category: ${categoryLabel}. Type: ${typeLabel}.`
              }
              actions={
                step === 'content' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 xl:hidden"
                    onClick={() => setPreviewOpen(true)}
                  >
                    <Eye aria-hidden="true" className="size-4" />
                    Preview
                  </Button>
                ) : undefined
              }
            />

            {step === 'type' ? (
              <div className="p-4 sm:p-5">
                <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">
                  Choose a category and template type in step 1 to unlock the draft fields.
                </p>
              </div>
            ) : (
              <div className="grid gap-6 p-4 sm:p-5 xl:grid-cols-[minmax(0,1fr)_430px]">
                <div className="min-w-0 space-y-6">
                  {saveError === null ? null : (
                    <div ref={errorRef} className="scroll-mt-4">
                      <Alert variant="error" title="Template was not saved">
                        {saveError}
                      </Alert>
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      id="template-name"
                      label="Name"
                      error={errors.name}
                      hint={
                        nameLocked
                          ? 'The name cannot change for an edit or new version.'
                          : 'Lowercase letters, numbers and underscores. This is visible to Meta.'
                      }
                    >
                      <Input
                        ref={nameRef}
                        id="template-name"
                        value={form.name}
                        maxLength={100}
                        disabled={nameLocked}
                        autoComplete="off"
                        onChange={(event) => setField('name', event.target.value)}
                      />
                    </FormField>

                    <FormField id="template-language" label="Language">
                      <SearchableSelect
                        id="template-language"
                        value={form.language}
                        disabled={nameLocked}
                        options={languageOptions}
                        placeholder="Choose a language"
                        searchPlaceholder="Search languages"
                        emptyMessage="No matching languages."
                        onChange={(value) => setField('language', value as TemplateLanguage)}
                      />
                    </FormField>
                  </div>

                  <fieldset role="radiogroup" className="space-y-3">
                    <legend className="text-sm font-semibold text-ink">Header</legend>
                    <p className="text-xs text-ink-muted">
                      Add a short text header, or send the message without one.
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <SelectionCard
                        selected={!form.headerEnabled}
                        title="No header"
                        description="Start the message with the body."
                        icon={<FileText aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setForm((current) => ({ ...current, headerEnabled: false }));
                          setErrors((current) => {
                            const next = { ...current };
                            delete next['header.text'];
                            return next;
                          });
                          setSaveError(null);
                        }}
                      />
                      <SelectionCard
                        selected={form.headerEnabled}
                        title="Text header"
                        description="A short plain-text title."
                        icon={<FileText aria-hidden="true" className="size-5" />}
                        onClick={() => {
                          setForm((current) => ({ ...current, headerEnabled: true }));
                          setSaveError(null);
                        }}
                      />
                      <SelectionCard
                        selected={false}
                        disabled
                        title="Image"
                        description="Media header with an image."
                        icon={<ImageIcon aria-hidden="true" className="size-5" />}
                        badge="Coming later"
                      />
                      <SelectionCard
                        selected={false}
                        disabled
                        title="Video"
                        description="Media header with a video."
                        icon={<Video aria-hidden="true" className="size-5" />}
                        badge="Coming later"
                      />
                    </div>
                  </fieldset>

                  {form.headerEnabled ? (
                    <div className="space-y-2">
                      <FormField
                        id="template-header-text"
                        label="Header text"
                        error={errors['header.text']}
                        hint="Up to 60 characters. Placeholders are not allowed in the header."
                      >
                        <Input
                          id="template-header-text"
                          value={form.headerText}
                          maxLength={60}
                          onChange={(event) => setField('headerText', event.target.value)}
                        />
                      </FormField>
                      <p className="text-right text-xs tabular-nums text-ink-muted">
                        {form.headerText.length}/60
                      </p>
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <Label htmlFor="template-body">Body</Label>
                        <p className="text-xs text-ink-muted">
                          Up to 1024 characters. Use variables for personalised fields.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {insertPositions.map((position) => (
                          <Button
                            key={position}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-11"
                            onClick={() => insertVariable(position)}
                          >
                            {`{{${position}}}`}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <Textarea
                      ref={bodyRef}
                      id="template-body"
                      className="min-h-44"
                      value={form.body}
                      maxLength={1024}
                      aria-invalid={errors.body === undefined ? undefined : true}
                      aria-describedby={
                        errors.body === undefined ? undefined : 'template-body-error'
                      }
                      onChange={(event) => setField('body', event.target.value)}
                    />
                    <div className="flex justify-between gap-3">
                      <FieldError id="template-body-error">{errors.body}</FieldError>
                      <span className="ml-auto text-xs tabular-nums text-ink-muted">
                        {form.body.length}/1024
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <FormField
                      id="template-footer"
                      label="Footer"
                      optional
                      error={errors.footer}
                      hint="Up to 60 characters. Plain text only."
                    >
                      <Input
                        id="template-footer"
                        value={form.footer}
                        maxLength={60}
                        onChange={(event) => setField('footer', event.target.value)}
                      />
                    </FormField>
                    <p className="text-right text-xs tabular-nums text-ink-muted">
                      {form.footer.length}/60
                    </p>
                  </div>

                  {form.templateType === 'simple' ? (
                    <div className="flex flex-col gap-3 rounded-card border border-dashed border-line p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-ink">Simple template</p>
                        <p className="text-xs text-ink-muted">
                          This template has no buttons. Switch type in step 1 to add actions.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        onClick={() => {
                          if (mode === 'edit') {
                            setForm((current) => ({ ...current, templateType: 'buttons' }));
                            setSaveError(null);
                            return;
                          }

                          changeType();
                        }}
                      >
                        <MousePointerClick aria-hidden="true" className="size-4" />
                        Add buttons
                      </Button>
                    </div>
                  ) : (
                    <section className="space-y-3">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-ink">Buttons</h3>
                          <p className="text-xs text-ink-muted">
                            Mix website, phone, copy code and quick reply buttons. Action buttons
                            appear before quick replies.
                          </p>
                        </div>
                        <span className="rounded-full border border-line px-3 py-1 text-xs font-semibold tabular-nums text-ink-muted">
                          {form.buttons.length}/10
                        </span>
                      </div>

                      {form.category === 'MARKETING' && !hasStopPromos ? (
                        <Alert variant="info">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p>Marketing templates should offer a Stop Promos quick reply.</p>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-11"
                              disabled={!canAddButton('QUICK_REPLY')}
                              onClick={addStopPromosButton}
                            >
                              Add Stop Promos
                            </Button>
                          </div>
                        </Alert>
                      ) : null}

                      {form.buttons.length === 0 ? (
                        <p className="rounded-card border border-dashed border-line p-4 text-sm text-ink-muted">
                          No buttons yet. Add one below, or leave the template simple.
                        </p>
                      ) : null}

                      <ButtonGroup
                        title="Website URL"
                        description="Up to 2 buttons. Static links can use one variable at the very end."
                        count={urlButtons.length}
                        limit={2}
                        addLabel="Add website"
                        addDisabled={!canAddButton('URL')}
                        onAdd={() => addButton('URL')}
                      >
                        {urlButtons.map(({ button, index }, groupIndex) => (
                          <div
                            key={index}
                            className="space-y-3 rounded-lg border border-line bg-subtle/40 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-ink">
                                Website URL {groupIndex + 1}
                              </p>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-11"
                                aria-label={`Remove website URL button ${groupIndex + 1}`}
                                onClick={() => removeButton(index)}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Remove
                              </Button>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <FormField
                                id={`template-button-${index}-text`}
                                label="Button text"
                                error={errors[`buttons.${index}.text`]}
                                hint={`${button.text.length}/25 characters`}
                              >
                                <Input
                                  id={`template-button-${index}-text`}
                                  value={button.text}
                                  maxLength={25}
                                  onChange={(event) =>
                                    updateButton(index, { text: event.target.value })
                                  }
                                />
                              </FormField>
                              <FormField
                                id={`template-button-${index}-url-mode`}
                                label="URL type"
                                hint="Dynamic adds one variable at the end."
                              >
                                <Select
                                  id={`template-button-${index}-url-mode`}
                                  value={button.urlMode}
                                  onChange={(event) => {
                                    if (event.target.value === 'dynamic') {
                                      updateButton(index, {
                                        urlMode: 'dynamic',
                                        url: withDynamicToken(button.url),
                                      });
                                      return;
                                    }

                                    updateButton(index, {
                                      urlMode: 'static',
                                      url: button.url.replace(/\{\{1\}\}$/, ''),
                                      example: '',
                                    });
                                  }}
                                >
                                  <option value="static">Static</option>
                                  <option value="dynamic">Dynamic</option>
                                </Select>
                              </FormField>
                            </div>
                            <FormField
                              id={`template-button-${index}-url`}
                              label="URL"
                              error={errors[`buttons.${index}.url`]}
                              hint="http:// or https:// only. The {{1}} variable must be the last part."
                            >
                              <Input
                                id={`template-button-${index}-url`}
                                value={button.url}
                                placeholder="https://example.com/page"
                                onChange={(event) => {
                                  const value = event.target.value;

                                  updateButton(index, {
                                    url: value,
                                    ...(value.includes('{{1}}')
                                      ? { urlMode: 'dynamic' as const }
                                      : {}),
                                  });
                                }}
                                onBlur={() => {
                                  if (
                                    button.urlMode === 'dynamic' &&
                                    button.url.trim().length > 0 &&
                                    !button.url.includes('{{1}}')
                                  ) {
                                    updateButton(index, {
                                      url: withDynamicToken(button.url),
                                    });
                                  }
                                }}
                              />
                            </FormField>
                            {button.urlMode === 'dynamic' || button.url.includes('{{1}}') ? (
                              <FormField
                                id={`template-button-${index}-example`}
                                label="Example value for {{1}}"
                                error={errors[`buttons.${index}.example`]}
                                hint="Sample only. To change the whole destination, point the static URL at your redirect endpoint and pass the destination as {{1}}."
                              >
                                <Input
                                  id={`template-button-${index}-example`}
                                  value={button.example}
                                  placeholder="summer-offer"
                                  onChange={(event) =>
                                    updateButton(index, { example: event.target.value })
                                  }
                                />
                              </FormField>
                            ) : null}
                          </div>
                        ))}
                      </ButtonGroup>

                      <ButtonGroup
                        title="Phone number"
                        description="Up to 1 button. Opens the dialer with the number ready."
                        count={phoneButtons.length}
                        limit={1}
                        addLabel="Add phone"
                        addDisabled={!canAddButton('PHONE_NUMBER')}
                        onAdd={() => addButton('PHONE_NUMBER')}
                      >
                        {phoneButtons.map(({ button, index }, groupIndex) => (
                          <div
                            key={index}
                            className="space-y-3 rounded-lg border border-line bg-subtle/40 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-ink">
                                Phone number {groupIndex + 1}
                              </p>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-11"
                                aria-label={`Remove phone number button ${groupIndex + 1}`}
                                onClick={() => removeButton(index)}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Remove
                              </Button>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              <FormField
                                id={`template-button-${index}-text`}
                                label="Button text"
                                error={errors[`buttons.${index}.text`]}
                                hint={`${button.text.length}/25 characters`}
                              >
                                <Input
                                  id={`template-button-${index}-text`}
                                  value={button.text}
                                  maxLength={25}
                                  onChange={(event) =>
                                    updateButton(index, { text: event.target.value })
                                  }
                                />
                              </FormField>
                              <FormField
                                id={`template-button-${index}-phone`}
                                label="Phone number"
                                error={errors[`buttons.${index}.phone_number`]}
                                hint="8-20 digits. Include the country code."
                              >
                                <Input
                                  id={`template-button-${index}-phone`}
                                  value={button.phoneNumber}
                                  inputMode="tel"
                                  maxLength={20}
                                  placeholder="+919876543210"
                                  onChange={(event) =>
                                    updateButton(index, { phoneNumber: event.target.value })
                                  }
                                />
                              </FormField>
                            </div>
                          </div>
                        ))}
                      </ButtonGroup>

                      <ButtonGroup
                        title="Copy code"
                        description="Up to 1 button. Copies a sample code to the clipboard."
                        count={copyButtons.length}
                        limit={1}
                        addLabel="Add copy code"
                        addDisabled={!canAddButton('COPY_CODE')}
                        onAdd={() => addButton('COPY_CODE')}
                      >
                        {copyButtons.map(({ button, index }, groupIndex) => (
                          <div
                            key={index}
                            className="space-y-3 rounded-lg border border-line bg-subtle/40 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-ink">
                                Copy code {groupIndex + 1}
                              </p>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-11"
                                aria-label={`Remove copy code button ${groupIndex + 1}`}
                                onClick={() => removeButton(index)}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Remove
                              </Button>
                            </div>
                            <p className="text-xs text-ink-muted">
                              WhatsApp shows the fixed label &ldquo;Copy code&rdquo;.
                            </p>
                            <FormField
                              id={`template-button-${index}-copy-example`}
                              label="Sample code"
                              error={errors[`buttons.${index}.example`]}
                              hint={`${button.example.length}/20 characters`}
                            >
                              <Input
                                id={`template-button-${index}-copy-example`}
                                value={button.example}
                                maxLength={20}
                                placeholder="SAVE20"
                                onChange={(event) =>
                                  updateButton(index, { example: event.target.value })
                                }
                              />
                            </FormField>
                          </div>
                        ))}
                      </ButtonGroup>

                      <ButtonGroup
                        title="Quick replies"
                        description="Up to 10 buttons. Sends a reply back to your business."
                        count={quickReplyButtons.length}
                        limit={10}
                        addLabel="Add quick reply"
                        addDisabled={!canAddButton('QUICK_REPLY')}
                        onAdd={() => addButton('QUICK_REPLY')}
                      >
                        {quickReplyButtons.map(({ button, index }, groupIndex) => (
                          <div
                            key={index}
                            className="space-y-3 rounded-lg border border-line bg-subtle/40 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-ink">
                                Quick reply {groupIndex + 1}
                              </p>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-11"
                                aria-label={`Remove quick reply ${groupIndex + 1}`}
                                onClick={() => removeButton(index)}
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                                Remove
                              </Button>
                            </div>
                            <FormField
                              id={`template-button-${index}-text`}
                              label="Button text"
                              error={errors[`buttons.${index}.text`]}
                              hint={`${button.text.length}/25 characters`}
                            >
                              <Input
                                id={`template-button-${index}-text`}
                                value={button.text}
                                maxLength={25}
                                onChange={(event) =>
                                  updateButton(index, { text: event.target.value })
                                }
                              />
                            </FormField>
                          </div>
                        ))}
                      </ButtonGroup>

                      <p className="text-xs text-ink-muted">
                        UTM parameters and click tracking are added in campaign settings, not on the
                        template.
                      </p>
                      <FieldError>{errors.buttons}</FieldError>
                    </section>
                  )}
                </div>

                <PreviewPanel
                  form={form}
                  samples={samples}
                  warnings={warnings}
                  platform={previewPlatform}
                  onPlatformChange={setPreviewPlatform}
                  onFillSamples={fillSamples}
                  onSampleChange={(position, value) =>
                    setSamples((current) => ({ ...current, [position]: value }))
                  }
                />
              </div>
            )}
          </section>

          <footer className="flex flex-col-reverse gap-3 rounded-card border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <p className="text-xs text-ink-muted">
              {step === 'type'
                ? 'Step 1 of 2. Choose a category and template type.'
                : dirty
                  ? 'Unsaved changes.'
                  : 'No changes yet.'}
              {step === 'content' && mode === 'version'
                ? ' The old version is not disabled until Meta accepts this one.'
                : ''}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={saveMutation.isPending}
                onClick={requestClose}
              >
                Cancel
              </Button>
              {step === 'type' ? (
                <Button type="button" className="min-h-11" onClick={continueToContent}>
                  Continue
                  <ChevronDown aria-hidden="true" className="size-4 -rotate-90" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  className="min-h-11"
                  loading={saveMutation.isPending}
                  disabled={saveMutation.isPending}
                >
                  {mode === 'version'
                    ? 'Create new version'
                    : mode === 'edit'
                      ? 'Save draft'
                      : 'Create draft'}
                </Button>
              )}
            </div>
          </footer>
        </form>
      </div>

      <TemplatePreviewSheet
        open={previewOpen}
        form={form}
        samples={samples}
        platform={previewPlatform}
        onPlatformChange={setPreviewPlatform}
        onFillSamples={fillSamples}
        onSampleChange={(position, value) =>
          setSamples((current) => ({ ...current, [position]: value }))
        }
        onClose={() => setPreviewOpen(false)}
      />

      <ConfirmDialog
        open={confirmCloseOpen}
        title="Discard unsaved template changes?"
        description="Leaving now loses the changes in this builder."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={onClose}
        onCancel={() => setConfirmCloseOpen(false)}
      />
    </>
  );
}
