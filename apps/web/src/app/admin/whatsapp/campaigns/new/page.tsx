'use client';

import type {
  WhatsappCampaignAudience,
  WhatsappCampaignButtonVariable,
  WhatsappCampaignCreate,
  WhatsappCampaignVariable,
  WhatsappTemplate,
  WhatsappTemplateListQuery,
} from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Eye,
  Megaphone,
  Send,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { CampaignMessagePreview } from '@/components/whatsapp/campaign-message-preview';
import { CampaignSheet } from '@/components/whatsapp/campaign-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SearchableSelect, type SearchableSelectOption } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSnackbar } from '@/components/ui/snackbar';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError, fieldErrors } from '@/lib/api-client';
import { whatsappAccountQueryKey, whatsappQueryKey } from '@/lib/whatsapp-query-keys';

const approvedTemplatesQuery: WhatsappTemplateListQuery = {
  status: 'approved',
  page: 1,
  limit: 200,
};

const phonePattern = /^\+[1-9][0-9]{7,14}$/;
const dynamicUrlSuffix = '{{1}}';

const sampleRecipients = [
  { full_name: 'Asha Sharma', city: 'Noida', email: 'asha@example.com' },
  { full_name: 'Rahul Verma', city: 'Delhi', email: 'rahul@example.com' },
  { full_name: 'Meera Iyer', city: 'Mumbai', email: 'meera@example.com' },
] as const;

const baseFieldOptions: SearchableSelectOption[] = [
  { value: 'full_name', label: 'Full name' },
  { value: 'city', label: 'City' },
  { value: 'email', label: 'Email address' },
];

type AudienceType = WhatsappCampaignAudience['type'];
type SectionKey = 'template' | 'variables' | 'audience' | 'schedule';

interface DynamicButton {
  index: number;
  button: Extract<WhatsappTemplate['buttons'][number], { type: 'URL' }>;
}

interface FormError {
  code: string;
  message: string;
  section: SectionKey;
}

interface ReadinessItem {
  id: string;
  label: string;
  section: SectionKey;
  targetId: string;
}

function bodyPositions(template: WhatsappTemplate | undefined): number[] {
  if (template === undefined) {
    return [];
  }

  const positions = [
    ...new Set(
      Array.from(template.body.matchAll(/\{\{([0-9]+)\}\}/g))
        .map((match) => Number(match[1]))
        .filter((position) => Number.isInteger(position) && position > 0),
    ),
  ].sort((left, right) => left - right);

  if (positions.length > 0) {
    return positions;
  }

  return Array.from({ length: template.variables }, (_, index) => index + 1);
}

function dynamicButtons(template: WhatsappTemplate | undefined): DynamicButton[] {
  if (template === undefined) {
    return [];
  }

  return template.buttons.flatMap((button, index) =>
    button.type === 'URL' && button.url.trim().endsWith(dynamicUrlSuffix)
      ? [{ index, button }]
      : [],
  );
}

function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, '');

  if (compact === '') {
    return null;
  }

  const candidate = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  const digits = candidate.startsWith('+') ? candidate.slice(1) : candidate;

  if (!/^[0-9]+$/.test(digits)) {
    return null;
  }

  if (candidate.startsWith('+')) {
    return phonePattern.test(candidate) ? candidate : null;
  }

  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }

  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }

  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }

  return null;
}

function parsePhones(value: string): { phones: string[]; invalid: string[] } {
  const entries = value
    .split(/[\n,;]+/)
    .map((phone) => phone.trim())
    .filter((phone) => phone !== '');
  const phones: string[] = [];
  const invalid: string[] = [];

  for (const entry of entries) {
    const normalized = normalizePhone(entry);

    if (normalized === null) {
      invalid.push(entry);
    } else {
      phones.push(normalized);
    }
  }

  return {
    phones: [...new Set(phones)],
    invalid: [...new Set(invalid)],
  };
}

function buildAudience(
  type: AudienceType,
  tag: string,
  phones: string[],
  invalidPhoneCount: number,
  pastedTag: string,
  filterOptIn: boolean,
  filterTags: string[],
): WhatsappCampaignAudience | null {
  if (type === 'all') {
    return { type: 'all' };
  }

  if (type === 'tag') {
    const trimmed = tag.trim();

    return trimmed === '' ? null : { type: 'tag', tag: trimmed };
  }

  if (type === 'phones') {
    if (phones.length === 0 || invalidPhoneCount > 0) {
      return null;
    }

    const trimmedTag = pastedTag.trim();

    return {
      type: 'phones',
      phones,
      ...(trimmedTag === '' ? {} : { tag: trimmedTag }),
    };
  }

  return {
    type: 'filter',
    ...(filterOptIn ? { opt_in: true } : {}),
    ...(filterTags.length === 0 ? {} : { tags: filterTags }),
  };
}

function fieldSample(field: string, index: number): string {
  const recipient = sampleRecipients[index] ?? sampleRecipients[0];

  if (field === 'full_name') {
    return recipient.full_name;
  }

  if (field === 'city') {
    return recipient.city;
  }

  if (field === 'email') {
    return recipient.email;
  }

  return `Sample ${index + 1}`;
}

function filledVariable(
  position: number,
  index: number,
  modes: Record<number, 'fixed' | 'field'>,
  values: Record<number, string>,
  fields: Record<number, string>,
): string {
  const mode = modes[position] ?? 'fixed';

  if (mode === 'fixed') {
    const value = values[position]?.trim() ?? '';

    return value === '' ? `[variable ${position}]` : value;
  }

  const field = fields[position] ?? '';

  return field === '' ? `[variable ${position}]` : fieldSample(field, index);
}

function previewBody(
  body: string,
  index: number,
  modes: Record<number, 'fixed' | 'field'>,
  values: Record<number, string>,
  fields: Record<number, string>,
): string {
  return body.replace(/\{\{([0-9]+)\}\}/g, (_match, raw: string) => {
    const position = Number(raw);

    return filledVariable(position, index, modes, values, fields);
  });
}

function istDateTimeInput(date: Date): string {
  const shifted = new Date(date.getTime() + 330 * 60 * 1000);

  return shifted.toISOString().slice(0, 16);
}

function istInputToIso(value: string): string | undefined {
  if (value === '') {
    return undefined;
  }

  const date = new Date(`${value}:00+05:30`);

  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function newBroadcastDate(): string {
  return istDateTimeInput(new Date(Date.now() + 60 * 60 * 1000));
}

function sectionForErrorKey(key: string): SectionKey {
  if (key.startsWith('variable') || key.startsWith('button')) {
    return 'variables';
  }

  if (key.startsWith('audience')) {
    return 'audience';
  }

  if (key.startsWith('schedule')) {
    return 'schedule';
  }

  return 'template';
}

function scrollToSection(section: SectionKey): void {
  const element = document.getElementById(`campaign-${section}`);

  if (element === null) {
    return;
  }

  element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  element.querySelector<HTMLElement>('input, select, textarea, button')?.focus({
    preventScroll: true,
  });
}

function formatIst(value: string | null): string {
  return value === null
    ? 'Not scheduled'
    : `${new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(value))} IST`;
}

function audienceDescription(audience: WhatsappCampaignAudience | null): string {
  if (audience === null) {
    return 'Not set';
  }

  switch (audience.type) {
    case 'all':
      return 'All contacts';
    case 'tag':
      return `Tag: ${audience.tag}`;
    case 'phones':
      return `${audience.phones.length} pasted number${audience.phones.length === 1 ? '' : 's'}`;
    case 'filter': {
      const parts = [audience.opt_in === true ? 'Opt-in contacts only' : 'All contacts'];
      const tags = audience.tags ?? [];

      if (tags.length > 0) {
        parts.push(`Tags: ${tags.join(', ')}`);
      }

      return parts.join(' · ');
    }
  }
}

export default function NewWhatsappCampaignPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { success } = useSnackbar();
  const { selectedAudience } = useWhatsappAccount();

  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [variableModes, setVariableModes] = useState<Record<number, 'fixed' | 'field'>>({});
  const [variableValues, setVariableValues] = useState<Record<number, string>>({});
  const [variableFields, setVariableFields] = useState<Record<number, string>>({});
  const [buttonValues, setButtonValues] = useState<Record<number, string>>({});
  const [audienceType, setAudienceType] = useState<AudienceType>('all');
  const [audienceTag, setAudienceTag] = useState('');
  const [phoneText, setPhoneText] = useState('');
  const [previewPhoneText, setPreviewPhoneText] = useState('');
  const [pastedTag, setPastedTag] = useState('');
  const [filterOptIn, setFilterOptIn] = useState(false);
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [includeNonOptIn, setIncludeNonOptIn] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduledAt, setScheduledAt] = useState(newBroadcastDate);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<FormError | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState('/admin/whatsapp/campaigns');
  const [pendingPayload, setPendingPayload] = useState<WhatsappCampaignCreate | null>(null);
  const savedRef = useRef(false);
  const initialScheduleRef = useRef(scheduledAt);

  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewPhoneText(phoneText), 450);

    return () => window.clearTimeout(timer);
  }, [phoneText]);

  const templatesQuery = useQuery({
    queryKey: whatsappQueryKey('templates', approvedTemplatesQuery),
    queryFn: () => api.admin.whatsapp.templates.list(approvedTemplatesQuery),
  });

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    staleTime: 60_000,
  });

  const contactsQuery = useQuery({
    queryKey: whatsappQueryKey('contacts', 'campaign-fields'),
    queryFn: () =>
      api.admin.whatsapp.contacts.list({
        page: 1,
        limit: 200,
        archived: 'false',
        sort: 'created_at',
      }),
    staleTime: 60_000,
    enabled: templateId !== '',
  });

  const summaryQuery = useQuery({
    queryKey: whatsappAccountQueryKey('summary'),
    queryFn: api.admin.whatsapp.summary,
  });

  const approvedTemplates = templatesQuery.data?.items ?? [];
  const selectedTemplate = approvedTemplates.find(
    (template) => template.template_id === templateId,
  );
  const positions = useMemo(() => bodyPositions(selectedTemplate), [selectedTemplate]);
  const urlButtons = useMemo(() => dynamicButtons(selectedTemplate), [selectedTemplate]);

  const fieldOptions = useMemo(() => {
    const attributeKeys = new Set<string>();

    for (const contact of contactsQuery.data?.items ?? []) {
      for (const key of Object.keys(contact.attributes)) {
        attributeKeys.add(key);
      }
    }

    return [
      ...baseFieldOptions,
      ...[...attributeKeys]
        .sort((left, right) => left.localeCompare(right))
        .map((key) => ({ value: key, label: `Attribute: ${key}` })),
    ];
  }, [contactsQuery.data]);

  const templateOptions = useMemo(
    () =>
      approvedTemplates.map((template) => ({
        value: template.template_id,
        label: template.has_media_header
          ? `${template.name} · ${template.language} · media not supported`
          : `${template.name} · ${template.language}`,
        disabled: template.has_media_header,
      })),
    [approvedTemplates],
  );

  const tagOptions = useMemo(
    () =>
      (tagsQuery.data?.tags ?? []).map((tag) => ({
        value: tag.tag,
        label: `${tag.tag} (${tag.contact_count})`,
      })),
    [tagsQuery.data],
  );

  const parsedPhones = useMemo(() => parsePhones(phoneText), [phoneText]);
  const previewParsedPhones = useMemo(() => parsePhones(previewPhoneText), [previewPhoneText]);

  const audience = useMemo<WhatsappCampaignAudience | null>(
    () =>
      buildAudience(
        audienceType,
        audienceTag,
        parsedPhones.phones,
        parsedPhones.invalid.length,
        pastedTag,
        filterOptIn,
        filterTags,
      ),
    [
      audienceTag,
      audienceType,
      filterOptIn,
      filterTags,
      parsedPhones.invalid.length,
      parsedPhones.phones,
      pastedTag,
    ],
  );

  const previewAudience = useMemo<WhatsappCampaignAudience | null>(
    () =>
      buildAudience(
        audienceType,
        audienceTag,
        previewParsedPhones.phones,
        previewParsedPhones.invalid.length,
        pastedTag,
        filterOptIn,
        filterTags,
      ),
    [
      audienceTag,
      audienceType,
      filterOptIn,
      filterTags,
      pastedTag,
      previewParsedPhones.invalid.length,
      previewParsedPhones.phones,
    ],
  );

  const previewQuery = useQuery({
    queryKey: [
      'admin',
      'whatsapp',
      'campaigns',
      'preview',
      templateId,
      previewAudience,
      includeNonOptIn,
    ],
    queryFn: () =>
      api.admin.whatsapp.campaigns.preview({
        template_id: templateId,
        audience: previewAudience as WhatsappCampaignAudience,
        include_non_opt_in: includeNonOptIn,
      }),
    enabled: templateId !== '' && previewAudience !== null,
    placeholderData: (previous) => previous,
  });

  const preview = previewQuery.data?.audience_preview;
  const summaryBlocked = summaryQuery.data?.is_send_blocked === true;
  const inactiveAudience = selectedAudience?.is_active === false;
  const blocked = summaryBlocked || inactiveAudience;

  const finalCount =
    preview === undefined
      ? 0
      : Math.max(
          0,
          preview.total -
            preview.suppressed_excluded -
            preview.frequency_capped -
            preview.ignored_excluded -
            (includeNonOptIn ? 0 : preview.non_opt_in),
        );
  const requiresAcknowledgement = (preview?.non_opt_in ?? 0) > 0;
  const acknowledgementMissing = requiresAcknowledgement && !includeNonOptIn;
  const previewSettling = audienceType === 'phones' && phoneText !== previewPhoneText;
  const previewPending =
    previewQuery.isFetching || previewQuery.isPlaceholderData || previewSettling;
  const previewBlocked =
    previewQuery.isError || preview === undefined || previewPending;
  const activeSampleIndex = Math.min(sampleIndex, sampleRecipients.length - 1);
  const activeRecipient = sampleRecipients[activeSampleIndex] ?? sampleRecipients[0];
  const resolvedUrlButtons = urlButtons.map(({ index, button }) => {
    const value = (buttonValues[index] ?? '').trim();

    return {
      index,
      button,
      value,
      hasSpaces: /\s/.test(value),
      url:
        value === '' || /\s/.test(value)
          ? null
          : button.url.replace(dynamicUrlSuffix, value),
    };
  });

  const dirty =
    name !== '' ||
    templateId !== '' ||
    Object.keys(variableValues).length > 0 ||
    Object.keys(variableFields).length > 0 ||
    Object.keys(buttonValues).length > 0 ||
    audienceType !== 'all' ||
    audienceTag !== '' ||
    phoneText !== '' ||
    pastedTag !== '' ||
    filterOptIn ||
    filterTags.length > 0 ||
    includeNonOptIn ||
    scheduleMode !== 'now' ||
    scheduledAt !== initialScheduleRef.current;

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      if (!dirty || savedRef.current) {
        return;
      }

      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    setIncludeNonOptIn(false);
  }, [audience, templateId]);

  useEffect(() => {
    if (!requiresAcknowledgement) {
      setIncludeNonOptIn(false);
    }
  }, [requiresAcknowledgement]);

  const createMutation = useMutation({
    mutationFn: (body: WhatsappCampaignCreate) => api.admin.whatsapp.campaigns.create(body),
    onSuccess: async (campaign) => {
      savedRef.current = true;
      setReviewOpen(false);
      success(
        'Broadcast created',
        campaign.status === 'scheduled'
          ? 'The campaign is scheduled. Delivery progress appears on its detail page.'
          : 'The campaign is queued and starts as soon as the send guard allows.',
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'campaigns'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] }),
      ]);
      router.push(`/admin/whatsapp/campaigns/${campaign.campaign_id}`);
    },
    onError: (error) => {
      setReviewOpen(false);

      if (!(error instanceof ApiError)) {
        setFormError({
          code: 'UNKNOWN_ERROR',
          message: 'The broadcast could not be created. Try again.',
          section: 'template',
        });
        return;
      }

      const section: SectionKey =
        error.code === 'TEMPLATE_NOT_APPROVED' || error.code === 'MEDIA_TEMPLATE_UNSUPPORTED'
          ? 'template'
          : error.code === 'TEMPLATE_VARIABLES_MISMATCH'
            ? 'variables'
            : error.code === 'NON_OPT_IN_NOT_ACKNOWLEDGED'
              ? 'audience'
              : 'template';

      setFormError({ code: error.code, message: error.message, section });
      const fields = fieldErrors(error);

      if (Object.keys(fields).length > 0) {
        setErrors(fields);
      }

      if (error.code === 'TEMPLATE_NOT_APPROVED' || error.code === 'MEDIA_TEMPLATE_UNSUPPORTED') {
        setErrors((current) => ({ ...current, template_id: error.message }));
      } else if (error.code === 'TEMPLATE_VARIABLES_MISMATCH') {
        setErrors((current) => ({ ...current, variables: error.message }));
      } else if (error.code === 'NON_OPT_IN_NOT_ACKNOWLEDGED') {
        setErrors((current) => ({
          ...current,
          'audience.acknowledgement':
            'Acknowledge that this audience includes contacts without opt-in.',
        }));
      }

      window.requestAnimationFrame(() => scrollToSection(section));
    },
  });

  function resetMappings(nextTemplate: WhatsappTemplate | undefined): void {
    const nextPositions = bodyPositions(nextTemplate);
    const nextModes: Record<number, 'fixed'> = {};

    for (const position of nextPositions) {
      nextModes[position] = 'fixed';
    }

    setVariableModes(nextModes);
    setVariableValues({});
    setVariableFields({});
    setButtonValues({});
    setErrors({});
    setFormError(null);
  }

  function selectTemplate(nextTemplateId: string): void {
    const nextTemplate = approvedTemplates.find(
      (template) => template.template_id === nextTemplateId,
    );

    setTemplateId(nextTemplateId);
    resetMappings(nextTemplate);
  }

  function toggleFilterTag(tag: string): void {
    setFilterTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  }

  function validate(): Record<string, string> {
    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();

    if (trimmedName === '') {
      nextErrors.name = 'Add a campaign name.';
    } else if (trimmedName.length > 100) {
      nextErrors.name = 'Keep the campaign name at 100 characters or fewer.';
    }

    if (templateId === '' || selectedTemplate === undefined) {
      nextErrors.template_id = 'Choose an approved template.';
    }

    for (const position of positions) {
      const mode = variableModes[position] ?? 'fixed';

      if (mode === 'fixed' && (variableValues[position] ?? '').trim() === '') {
        nextErrors[`variable.${position}`] = `Add a value for {{${position}}}.`;
      } else if (mode === 'field' && (variableFields[position] ?? '') === '') {
        nextErrors[`variable.${position}`] = `Choose a contact field for {{${position}}}.`;
      }
    }

    for (const { index, button } of urlButtons) {
      const value = (buttonValues[index] ?? '').trim();

      if (value === '') {
        nextErrors[`button.${index}`] = `Add a value for ${button.text}.`;
      } else if (/\s/.test(value)) {
        nextErrors[`button.${index}`] = 'URL button values cannot contain spaces.';
      }
    }

    if (audienceType === 'tag' && audienceTag.trim() === '') {
      nextErrors['audience.tag'] = 'Choose a tag for this audience.';
    }

    if (audienceType === 'phones') {
      const parsed = parsePhones(phoneText);

      if (parsed.phones.length === 0) {
        nextErrors['audience.phones'] = 'Enter at least one valid phone number.';
      } else if (parsed.invalid.length > 0) {
        nextErrors['audience.phones'] = `Fix these numbers: ${parsed.invalid.join(', ')}.`;
      }
    }

    if (audienceType === 'filter' && filterTags.length > 40) {
      nextErrors['audience.tags'] = 'Choose at most 40 tags.';
    }

    if (acknowledgementMissing) {
      nextErrors['audience.acknowledgement'] =
        'Acknowledge that this audience includes contacts without opt-in.';
    }

    if (scheduleMode === 'later') {
      const iso = istInputToIso(scheduledAt);

      if (iso === undefined) {
        nextErrors.schedule = 'Choose a valid date and time.';
      } else if (new Date(iso).getTime() <= Date.now()) {
        nextErrors.schedule = 'Choose a time in the future.';
      }
    }

    return nextErrors;
  }

  function buildPayload(): WhatsappCampaignCreate | null {
    if (selectedTemplate === undefined || audience === null) {
      return null;
    }

    const variables: WhatsappCampaignVariable[] = positions.map((position) => {
      const mode = variableModes[position] ?? 'fixed';

      return mode === 'fixed'
        ? {
            position,
            source: 'fixed',
            value: (variableValues[position] ?? '').trim(),
          }
        : {
            position,
            source: 'field',
            field: variableFields[position] ?? '',
          };
    });

    const buttonVariables: WhatsappCampaignButtonVariable[] = urlButtons.map(({ index }) => ({
      button_index: index,
      value: (buttonValues[index] ?? '').trim(),
    }));

    const scheduledAtIso =
      scheduleMode === 'now'
        ? new Date(Date.now() + 10_000).toISOString()
        : istInputToIso(scheduledAt);

    if (scheduledAtIso === undefined) {
      setErrors((current) => ({
        ...current,
        schedule: 'Choose a valid date and time.',
      }));
      window.requestAnimationFrame(() => scrollToSection('schedule'));
      return null;
    }

    return {
      name: name.trim(),
      template_id: selectedTemplate.template_id,
      audience,
      variables,
      button_variables: buttonVariables,
      include_non_opt_in: includeNonOptIn,
      scheduled_at: scheduledAtIso,
    };
  }

  function openReview(): void {
    setFormError(null);

    if (previewBlocked) {
      if (previewQuery.isError) {
        window.requestAnimationFrame(() => scrollToSection('audience'));
      }
      return;
    }

    const nextErrors = validate();
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstKey = Object.keys(nextErrors)[0] ?? '';
      window.requestAnimationFrame(() => scrollToSection(sectionForErrorKey(firstKey)));
      return;
    }

    const payload = buildPayload();

    if (payload === null) {
      return;
    }

    setPendingPayload(payload);
    setReviewOpen(true);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    openReview();
  }

  function confirmSend(): void {
    if (pendingPayload === null || createMutation.isPending || previewBlocked) {
      return;
    }

    createMutation.mutate(pendingPayload);
  }

  function requestLeave(href: string): void {
    if (!dirty || savedRef.current) {
      router.push(href);
      return;
    }

    setLeaveTarget(href);
    setLeaveOpen(true);
  }

  function goToReadinessItem(item: ReadinessItem): void {
    const focusTarget = (): void => {
      document
        .getElementById(`campaign-${item.section}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const target = document.getElementById(item.targetId);

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLButtonElement
      ) {
        target.focus({ preventScroll: true });
      }
    };

    if (previewOpen) {
      setPreviewOpen(false);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(focusTarget);
      });
      return;
    }

    focusTarget();
  }

  const scheduleText =
    scheduleMode === 'now'
      ? 'Send now, as soon as the send guard allows'
      : `Scheduled for ${formatIst(istInputToIso(scheduledAt) ?? null)}`;

  const previewErrorAlert = (
    <Alert variant="error" title="Audience counts unavailable">
      <p>
        {previewQuery.error instanceof ApiError
          ? previewQuery.error.message
          : 'Audience counts could not be refreshed. Check the audience and try again.'}{' '}
        Review stays blocked until the preview loads again.
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-3 min-h-11"
        loading={previewQuery.isFetching}
        onClick={() => void previewQuery.refetch()}
      >
        Retry preview
      </Button>
    </Alert>
  );

  const readinessMissing: ReadinessItem[] = [];
  const trimmedName = name.trim();

  if (trimmedName === '') {
    readinessMissing.push({
      id: 'name',
      label: 'Add a campaign name',
      section: 'template',
      targetId: 'campaign-name',
    });
  } else if (trimmedName.length > 100) {
    readinessMissing.push({
      id: 'name-length',
      label: 'Keep the campaign name at 100 characters or fewer',
      section: 'template',
      targetId: 'campaign-name',
    });
  }

  if (selectedTemplate === undefined) {
    readinessMissing.push({
      id: 'template',
      label: 'Choose an approved template',
      section: 'template',
      targetId: 'campaign-template-id',
    });
  } else if (selectedTemplate.has_media_header) {
    readinessMissing.push({
      id: 'template-media',
      label: 'Choose a text-only template',
      section: 'template',
      targetId: 'campaign-template-id',
    });
  }

  for (const position of positions) {
    const mode = variableModes[position] ?? 'fixed';

    if (mode === 'fixed' && (variableValues[position] ?? '').trim() === '') {
      readinessMissing.push({
        id: `variable-${position}`,
        label: `Add a value for {{${position}}}`,
        section: 'variables',
        targetId: `variable-${position}-value`,
      });
    } else if (mode === 'field' && (variableFields[position] ?? '') === '') {
      readinessMissing.push({
        id: `variable-${position}`,
        label: `Choose a contact field for {{${position}}}`,
        section: 'variables',
        targetId: `variable-${position}-value`,
      });
    }
  }

  for (const { index, button, value, hasSpaces } of resolvedUrlButtons) {
    if (value === '') {
      readinessMissing.push({
        id: `button-${index}`,
        label: `Add a value for ${button.text}`,
        section: 'variables',
        targetId: `button-${index}-value`,
      });
    } else if (hasSpaces) {
      readinessMissing.push({
        id: `button-${index}-spaces`,
        label: `Remove spaces from ${button.text}`,
        section: 'variables',
        targetId: `button-${index}-value`,
      });
    }
  }

  if (audienceType === 'tag' && audienceTag.trim() === '') {
    readinessMissing.push({
      id: 'audience-tag',
      label: 'Choose a tag for this audience',
      section: 'audience',
      targetId: 'campaign-audience-tag',
    });
  }

  if (audienceType === 'phones') {
    if (parsedPhones.phones.length === 0) {
      readinessMissing.push({
        id: 'audience-phones',
        label: 'Enter at least one valid phone number',
        section: 'audience',
        targetId: 'campaign-audience-phones',
      });
    } else if (parsedPhones.invalid.length > 0) {
      readinessMissing.push({
        id: 'audience-phones-invalid',
        label: `Fix ${parsedPhones.invalid.length} invalid phone number${
          parsedPhones.invalid.length === 1 ? '' : 's'
        }`,
        section: 'audience',
        targetId: 'campaign-audience-phones',
      });
    }
  }

  if (audienceType === 'filter' && filterTags.length > 40) {
    readinessMissing.push({
      id: 'audience-tags',
      label: 'Choose at most 40 tags',
      section: 'audience',
      targetId: 'campaign-audience',
    });
  }

  if (requiresAcknowledgement && !includeNonOptIn) {
    readinessMissing.push({
      id: 'audience-acknowledgement',
      label: 'Acknowledge contacts without opt-in',
      section: 'audience',
      targetId: 'campaign-audience-acknowledgement',
    });
  }

  const previewPanel = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-ink">Message preview</h3>
          <p className="text-xs text-ink-muted">
            {selectedTemplate === undefined
              ? 'Uses the chosen template and a sample recipient.'
              : `Showing sample ${activeSampleIndex + 1} of ${sampleRecipients.length}: ${activeRecipient.full_name}.`}
          </p>
        </div>
        {previewPending && selectedTemplate !== undefined ? (
          <span className="text-xs font-semibold text-primary">Updating...</span>
        ) : null}
      </div>

      {selectedTemplate === undefined ? (
        <p className="rounded-card border border-dashed border-line-strong p-4 text-sm text-ink-muted">
          Choose an approved template to preview the message.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Sample recipient" className="flex flex-wrap gap-2">
            {sampleRecipients.map((recipient, index) => (
              <button
                key={recipient.email}
                type="button"
                aria-pressed={activeSampleIndex === index}
                aria-label={`Preview message for ${recipient.full_name}`}
                className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
                  activeSampleIndex === index
                    ? 'border-primary bg-primary text-white'
                    : 'border-line-strong bg-surface text-ink-secondary hover:bg-subtle'
                }`}
                onClick={() => setSampleIndex(index)}
              >
                {recipient.full_name.split(' ')[0]}
              </button>
            ))}
          </div>

          <CampaignMessagePreview
            template={selectedTemplate}
            body={previewBody(
              selectedTemplate.body,
              activeSampleIndex,
              variableModes,
              variableValues,
              variableFields,
            )}
            recipientName={activeRecipient.full_name}
          />

          {resolvedUrlButtons.length === 0 ? null : (
            <details className="group rounded-card border border-line bg-subtle/40">
              <summary className="flex min-h-11 list-none cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-ink [&::-webkit-details-marker]:hidden">
                <span>
                  Button links{' '}
                  <span className="font-normal text-ink-muted">(operator-only)</span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="px-3 pb-3">
                <p className="text-xs text-ink-muted">Resolved targets for this sample.</p>
                <ul className="mt-2 space-y-2">
                  {resolvedUrlButtons.map(({ index, button, value, hasSpaces, url }) => (
                    <li key={index} className="min-w-0">
                      <p className="break-words text-xs font-semibold text-ink">{button.text}</p>
                      {url === null ? (
                        <p className="break-words text-xs text-ink-muted">
                          {value === ''
                            ? 'Add a button value to resolve this link.'
                            : hasSpaces
                              ? 'Remove spaces from the value to resolve this link.'
                              : 'Link could not be resolved.'}
                        </p>
                      ) : (
                        <p className="break-all text-xs text-ink-secondary">{url}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          )}
        </>
      )}

      {selectedTemplate === undefined ? null : previewQuery.isError ? (
        previewErrorAlert
      ) : (
        <div className="space-y-2 rounded-card border border-line bg-subtle/40 p-3">
          {readinessMissing.length > 0 ? (
            <>
              <h4 className="text-sm font-semibold text-ink">Before you review</h4>
              <ul className="space-y-2">
                {readinessMissing.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-control border border-line bg-surface px-3 py-2 text-left text-sm font-semibold text-ink hover:bg-subtle"
                      onClick={() => goToReadinessItem(item)}
                    >
                      <span className="min-w-0 break-words">{item.label}</span>
                      <span className="shrink-0 text-xs font-semibold text-primary">
                        Go to section
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div aria-live="polite">
              {previewPending ? (
                <p className="text-xs text-ink-muted">
                  Checking current audience counts before review.
                </p>
              ) : preview !== undefined ? (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success" />
                  Ready for review
                </p>
              ) : null}
            </div>
          )}
        </div>
      )}

      {blocked ? (
        <Alert variant="error" title="Sending is currently blocked">
          Number quality is not GREEN. The broadcast cannot be created until sending is unblocked.
        </Alert>
      ) : null}
    </div>
  );

  const reviewPanel = (
    <div className="space-y-4">
      {previewPanel}

      <div className="space-y-3 rounded-card border border-line bg-subtle/40 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">Audience and schedule</h3>
          {preview !== undefined && !previewQuery.isError ? (
            <p className="text-sm text-ink-secondary">
              <span className="text-2xl font-semibold tabular-nums text-ink">{finalCount}</span>{' '}
              recipient{finalCount === 1 ? '' : 's'} will be queued
            </p>
          ) : null}
        </div>

        {preview !== undefined && !previewQuery.isError ? (
          <>
            <dl className="grid gap-2 sm:grid-cols-2">
              {[
                { label: 'Matched', value: preview.total },
                {
                  label: 'Without opt-in',
                  value: `${preview.non_opt_in} (${includeNonOptIn ? 'included' : 'excluded'})`,
                },
                { label: 'Suppressed', value: preview.suppressed_excluded },
                { label: 'Inside marketing cap', value: preview.frequency_capped },
                { label: 'Ignored prior sends', value: preview.ignored_excluded },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-baseline justify-between gap-2 border-b border-line pb-1.5"
                >
                  <dt className="text-xs text-ink-muted">{item.label}</dt>
                  <dd className="text-sm font-semibold tabular-nums text-ink">{item.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-ink-muted">
              Counts are rechecked when the broadcast is created. A contact who replies or is sent
              another campaign in the meantime can change the final total.
            </p>
          </>
        ) : null}

        <dl className="space-y-2 text-sm">
          {[
            { label: 'Campaign', value: name.trim() === '' ? 'Not named' : name.trim() },
            {
              label: 'Template',
              value:
                selectedTemplate === undefined
                  ? 'Not chosen'
                  : `${selectedTemplate.name} · ${selectedTemplate.language}`,
            },
            { label: 'Audience', value: audienceDescription(audience) },
            { label: 'Schedule', value: scheduleText },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-start justify-between gap-4 border-b border-line pb-2 last:border-b-0 last:pb-0"
            >
              <dt className="shrink-0 text-ink-muted">{row.label}</dt>
              <dd className="min-w-0 break-words text-right font-semibold text-ink">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {preview !== undefined && preview.non_opt_in > 0 ? (
        <Alert
          variant={includeNonOptIn ? 'warning' : 'info'}
          title={
            includeNonOptIn
              ? 'Contacts without opt-in are included'
              : 'Contacts without opt-in are excluded'
          }
        >
          {preview.non_opt_in} contact{preview.non_opt_in === 1 ? '' : 's'} in this audience{' '}
          {includeNonOptIn ? 'will receive this broadcast.' : 'will not receive this broadcast.'}
        </Alert>
      ) : null}
    </div>
  );

  return (
    <RoleGuard role="admin">
      <AppShell>
        <form className="space-y-6" onSubmit={submit} noValidate>
          <header className="space-y-3">
            <Link
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-secondary hover:text-primary"
              href="/admin/whatsapp/campaigns"
              onClick={(event) => {
                event.preventDefault();
                requestLeave('/admin/whatsapp/campaigns');
              }}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Campaigns
            </Link>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold text-ink">New broadcast</h1>
                <p className="text-sm text-ink-secondary">
                  Choose an approved template, map its variables and send it to a contact audience.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0 xl:hidden"
                onClick={() => setPreviewOpen(true)}
              >
                <Eye aria-hidden="true" className="size-4" />
                Preview
              </Button>
            </div>
          </header>

          {summaryBlocked ? (
            <Alert variant="warning" title="New broadcasts are paused">
              Number quality is not GREEN. You can prepare this broadcast, but it cannot be
              submitted until quality returns and sending is unblocked.
            </Alert>
          ) : null}

          {inactiveAudience ? (
            <Alert variant="warning" title="This audience is inactive">
              This audience cannot receive new broadcasts. Activate it again in Settings →
              Audiences before creating a campaign.
            </Alert>
          ) : null}

          {formError === null ? null : (
            <Alert variant="error" title="Broadcast could not be created">
              <p>{formError.message}</p>
            </Alert>
          )}

          {Object.keys(errors).length > 0 ? (
            <Alert variant="error" title="Check the highlighted fields">
              Fix the fields marked below, then try again.
            </Alert>
          ) : null}

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 space-y-6">
              <Card
                id="campaign-template"
                className={
                  errors.template_id === undefined && errors.name === undefined
                    ? undefined
                    : 'border-danger'
                }
              >
                <CardHeader>
                  <h2 className="text-lg font-semibold text-ink">1. Template</h2>
                  <p className="text-sm text-ink-secondary">
                    Only approved text templates can be used. Media-header templates are listed but
                    cannot be selected yet.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <FormField
                    id="campaign-name"
                    label="Campaign name"
                    error={errors.name}
                    hint="A name only you see, up to 100 characters."
                  >
                    <Input
                      value={name}
                      maxLength={100}
                      placeholder="December price list"
                      onChange={(event) => setName(event.target.value)}
                    />
                  </FormField>

                  {templatesQuery.isError ? (
                    <Alert variant="error" title="Approved templates could not be loaded">
                      <p>Check your connection and try again.</p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11"
                        onClick={() => void templatesQuery.refetch()}
                      >
                        Retry
                      </Button>
                    </Alert>
                  ) : templatesQuery.isPending ? (
                    <div
                      className="h-11 animate-pulse rounded-control bg-subtle"
                      aria-busy="true"
                    />
                  ) : approvedTemplates.length === 0 ? (
                    <Alert variant="info" title="No approved templates">
                      <p>
                        Get a text template approved by Meta before creating a broadcast.{' '}
                        <Link
                          className="font-semibold underline"
                          href="/admin/whatsapp/templates"
                          onClick={(event) => {
                            event.preventDefault();
                            requestLeave('/admin/whatsapp/templates');
                          }}
                        >
                          Open templates
                        </Link>
                        .
                      </p>
                    </Alert>
                  ) : (
                    <>
                      <FormField
                        id="campaign-template-id"
                        label="Approved template"
                        error={errors.template_id}
                        hint="The language follows the template."
                      >
                        <SearchableSelect
                          value={templateId}
                          options={templateOptions}
                          placeholder="Search approved templates"
                          searchPlaceholder="Search by template name"
                          emptyMessage="No approved template matches."
                          onChange={selectTemplate}
                        />
                      </FormField>

                      {selectedTemplate === undefined ? null : (
                        <div className="space-y-3">
                          {selectedTemplate.has_media_header ? (
                            <Alert variant="warning" title="Media templates are not supported">
                              This template has an image, video or document header. Choose a text
                              template to create a broadcast.
                            </Alert>
                          ) : null}
                          <div className="rounded-card border border-line bg-subtle/40 p-4">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-muted">
                              <span>{selectedTemplate.language}</span>
                              <span>·</span>
                              <span>{selectedTemplate.category}</span>
                              <span>·</span>
                              <span>v{selectedTemplate.version}</span>
                            </div>
                            <p className="mt-2 whitespace-pre-wrap text-sm text-ink">
                              {selectedTemplate.body}
                            </p>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </CardContent>
              </Card>

              <Card
                id="campaign-variables"
                className={
                  Object.keys(errors).some(
                    (key) => key.startsWith('variable') || key.startsWith('button'),
                  )
                    ? 'border-danger'
                    : undefined
                }
              >
                <CardHeader>
                  <h2 className="text-lg font-semibold text-ink">2. Variables</h2>
                  <p className="text-sm text-ink-secondary">
                    Map each body variable and every dynamic website button.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  {selectedTemplate === undefined ? (
                    <p className="text-sm text-ink-muted">
                      Choose a template to map its variables.
                    </p>
                  ) : (
                    <>
                      {positions.length === 0 ? (
                        <p className="text-sm text-ink-muted">
                          This template has no body variables.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {positions.map((position) => {
                            const mode = variableModes[position] ?? 'fixed';
                            const error = errors[`variable.${position}`];

                            return (
                              <div
                                key={position}
                                className="rounded-card border border-line bg-surface p-4"
                              >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                                  <FormField
                                    id={`variable-${position}-source`}
                                    label={`Variable {{${position}}}`}
                                    className="sm:w-52"
                                  >
                                    <Select
                                      value={mode}
                                      onChange={(event) =>
                                        setVariableModes((current) => ({
                                          ...current,
                                          [position]: event.target.value as 'fixed' | 'field',
                                        }))
                                      }
                                    >
                                      <option value="fixed">Fixed value</option>
                                      <option value="field">Contact field</option>
                                    </Select>
                                  </FormField>

                                  <FormField
                                    id={`variable-${position}-value`}
                                    label={mode === 'fixed' ? 'Value' : 'Contact field'}
                                    error={error}
                                    className="flex-1"
                                  >
                                    {mode === 'fixed' ? (
                                      <Input
                                        value={variableValues[position] ?? ''}
                                        placeholder={`Value for {{${position}}}`}
                                        onChange={(event) =>
                                          setVariableValues((current) => ({
                                            ...current,
                                            [position]: event.target.value,
                                          }))
                                        }
                                      />
                                    ) : (
                                      <SearchableSelect
                                        value={variableFields[position] ?? ''}
                                        options={fieldOptions}
                                        placeholder="Search contact fields"
                                        searchPlaceholder="Search full name, city, email or attributes"
                                        emptyMessage="No matching contact field."
                                        onChange={(value) =>
                                          setVariableFields((current) => ({
                                            ...current,
                                            [position]: value,
                                          }))
                                        }
                                      />
                                    )}
                                  </FormField>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {urlButtons.length === 0 ? (
                        <p className="text-sm text-ink-muted">
                          This template has no dynamic website buttons.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          <div>
                            <h3 className="text-sm font-semibold text-ink">
                              Dynamic website buttons
                            </h3>
                            <p className="text-xs text-ink-muted">
                              Values are appended to the button URL and cannot contain spaces.
                            </p>
                          </div>
                          {urlButtons.map(({ index, button }) => (
                            <FormField
                              key={index}
                              id={`button-${index}-value`}
                              label={`${button.text} (button_index ${index})`}
                              error={errors[`button.${index}`]}
                              hint={button.url}
                            >
                              <Input
                                value={buttonValues[index] ?? ''}
                                placeholder="Reference number"
                                onChange={(event) =>
                                  setButtonValues((current) => ({
                                    ...current,
                                    [index]: event.target.value,
                                  }))
                                }
                              />
                            </FormField>
                          ))}
                        </div>
                      )}

                      <div className="rounded-card border border-line bg-subtle/40 p-4">
                        <div className="flex items-center gap-2">
                          <Eye aria-hidden="true" className="size-4 text-ink-muted" />
                          <h3 className="text-sm font-semibold text-ink">Sample recipients</h3>
                        </div>
                        <p className="mt-1 text-xs text-ink-muted">
                          Select a sample to show it in the message preview.
                        </p>
                        <div className="mt-3 grid gap-3 lg:grid-cols-3">
                          {sampleRecipients.map((recipient, index) => (
                            <label
                              key={recipient.email}
                              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-card border p-3 ${
                                activeSampleIndex === index
                                  ? 'border-primary bg-primary-soft/40 ring-1 ring-primary'
                                  : 'border-line bg-surface hover:bg-subtle/40'
                              }`}
                            >
                              <input
                                type="radio"
                                name="sample-recipient"
                                value={recipient.email}
                                checked={activeSampleIndex === index}
                                className="mt-1 size-4 shrink-0 accent-primary"
                                onChange={() => setSampleIndex(index)}
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-ink">
                                  {recipient.full_name}
                                </span>
                                <span className="mt-0.5 block break-words text-xs text-ink-secondary">
                                  {recipient.city}
                                </span>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              <Card
                id="campaign-audience"
                className={
                  Object.keys(errors).some((key) => key.startsWith('audience'))
                    ? 'border-danger'
                    : undefined
                }
              >
                <CardHeader>
                  <h2 className="text-lg font-semibold text-ink">3. Audience</h2>
                  <p className="text-sm text-ink-secondary">
                    Choose who receives this broadcast. Suppressed and frequency-capped contacts are
                    always excluded.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <fieldset>
                    <legend className="text-sm font-semibold text-ink">Audience source</legend>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        { value: 'all', label: 'All contacts' },
                        { value: 'tag', label: 'Tag' },
                        { value: 'phones', label: 'Paste numbers' },
                        { value: 'filter', label: 'Filter' },
                      ].map((option) => (
                        <label
                          key={option.value}
                          className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-semibold ${
                            audienceType === option.value
                              ? 'border-primary bg-primary-soft text-primary'
                              : 'border-line-strong bg-surface text-ink-secondary'
                          }`}
                        >
                          <input
                            type="radio"
                            name="campaign-audience"
                            value={option.value}
                            checked={audienceType === option.value}
                            className="size-4"
                            onChange={() => {
                              setAudienceType(option.value as AudienceType);
                              setErrors((current) => {
                                const next = { ...current };
                                for (const key of Object.keys(next)) {
                                  if (key.startsWith('audience')) {
                                    delete next[key];
                                  }
                                }
                                return next;
                              });
                            }}
                          />
                          {option.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  {audienceType === 'tag' ? (
                    <FormField
                      id="campaign-audience-tag"
                      label="Tag"
                      error={errors['audience.tag']}
                    >
                      <SearchableSelect
                        value={audienceTag}
                        options={tagOptions}
                        placeholder="Choose a contact tag"
                        searchPlaceholder="Search tags"
                        emptyMessage="No matching tags."
                        onChange={setAudienceTag}
                      />
                    </FormField>
                  ) : null}

                  {audienceType === 'phones' ? (
                    <div className="space-y-4">
                      <FormField
                        id="campaign-audience-phones"
                        label="Phone numbers"
                        error={errors['audience.phones']}
                        hint="One number per line, or separate with commas or semicolons. Spaces, dashes and a leading 0 are removed. 10-digit Indian numbers become +91."
                      >
                        <Textarea
                          value={phoneText}
                          rows={6}
                          placeholder={'+919876543210\n+919812345678'}
                          onChange={(event) => setPhoneText(event.target.value)}
                        />
                      </FormField>
                      {phoneText.trim() === '' ? null : (
                        <p className="text-xs text-ink-muted">
                          {parsedPhones.phones.length} valid number
                          {parsedPhones.phones.length === 1 ? '' : 's'}
                          {parsedPhones.invalid.length === 0
                            ? ''
                            : `, ${parsedPhones.invalid.length} to fix`}
                          .
                        </p>
                      )}
                      <FormField
                        id="campaign-audience-pasted-tag"
                        label="Tag these contacts"
                        optional
                        hint="Applied to newly created contacts. Leave empty to use a pasted timestamp tag."
                      >
                        <Input
                          value={pastedTag}
                          maxLength={40}
                          placeholder="walkin"
                          onChange={(event) => setPastedTag(event.target.value)}
                        />
                      </FormField>
                    </div>
                  ) : null}

                  {audienceType === 'filter' ? (
                    <div className="space-y-4">
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={filterOptIn}
                          onChange={(event) => setFilterOptIn(event.target.checked)}
                        />
                        Opted-in contacts only
                      </label>

                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <Users aria-hidden="true" className="size-4" />
                          Tags
                        </p>
                        <p className="text-xs text-ink-muted">
                          Leave all unchecked to ignore tags.
                        </p>
                        {tagsQuery.isPending ? (
                          <div className="mt-2 h-20 animate-pulse rounded-card bg-subtle" />
                        ) : tagsQuery.isError ? (
                          <p className="mt-2 text-sm text-danger">Tags could not be loaded.</p>
                        ) : (tagsQuery.data?.tags ?? []).length === 0 ? (
                          <p className="mt-2 text-sm text-ink-muted">No tags yet.</p>
                        ) : (
                          <div className="mt-2 grid max-h-56 gap-1 overflow-y-auto rounded-card border border-line p-2 sm:grid-cols-2">
                            {(tagsQuery.data?.tags ?? []).map((tag) => (
                              <label
                                key={tag.tag}
                                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-2 text-sm text-ink hover:bg-subtle"
                              >
                                <input
                                  type="checkbox"
                                  className="size-4"
                                  checked={filterTags.includes(tag.tag)}
                                  onChange={() => toggleFilterTag(tag.tag)}
                                />
                                <span className="min-w-0 flex-1 truncate">{tag.tag}</span>
                                <span className="text-xs text-ink-muted">{tag.contact_count}</span>
                              </label>
                            ))}
                          </div>
                        )}
                        {errors['audience.tags'] === undefined ? null : (
                          <p className="mt-1 text-sm text-danger">{errors['audience.tags']}</p>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div aria-live="polite" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Megaphone aria-hidden="true" className="size-4 text-ink-muted" />
                      <h3 className="text-sm font-semibold text-ink">Audience preview</h3>
                      {previewPending ? (
                        <span className="text-xs text-ink-muted">Updating...</span>
                      ) : null}
                    </div>

                    {selectedTemplate === undefined ? (
                      <p className="text-sm text-ink-muted">
                        Choose a template to preview this audience.
                      </p>
                    ) : audience === null ? (
                      <p className="text-sm text-ink-muted">
                        Finish the audience details to see counts.
                      </p>
                    ) : previewQuery.isError ? (
                      previewErrorAlert
                    ) : preview === undefined ? (
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5" aria-busy="true">
                        {Array.from({ length: 5 }, (_, index) => (
                          <div key={index} className="h-20 animate-pulse rounded-card bg-subtle" />
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="rounded-card border border-primary/30 bg-primary-soft p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                            Will be queued
                          </p>
                          <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                            {finalCount}
                          </p>
                          <p className="text-sm text-ink-secondary">
                            recipient{finalCount === 1 ? '' : 's'} after always-excluded contacts
                          </p>
                          {includeNonOptIn && preview.non_opt_in > 0 ? (
                            <p className="mt-1 text-xs text-ink-secondary">
                              Includes {preview.non_opt_in} contact
                              {preview.non_opt_in === 1 ? '' : 's'} without opt-in.
                            </p>
                          ) : null}
                        </div>
                        <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                          {[
                            { label: 'Matched', value: preview.total },
                            { label: 'Suppressed', value: preview.suppressed_excluded },
                            { label: 'Without opt-in', value: preview.non_opt_in },
                            { label: 'Inside marketing cap', value: preview.frequency_capped },
                            { label: 'Ignored prior sends', value: preview.ignored_excluded },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="rounded-card border border-line bg-surface p-3"
                            >
                              <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                                {item.label}
                              </dt>
                              <dd className="mt-1 text-xl font-semibold tabular-nums text-ink">
                                {item.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                  </div>

                  {requiresAcknowledgement ? (
                    <div className="rounded-card border border-warning/40 bg-warning-soft p-4">
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm text-ink">
                        <input
                          id="campaign-audience-acknowledgement"
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0"
                          checked={includeNonOptIn}
                          onChange={(event) => {
                            setIncludeNonOptIn(event.target.checked);
                            setErrors((current) => {
                              const next = { ...current };
                              delete next['audience.acknowledgement'];
                              return next;
                            });
                          }}
                        />
                        <span>
                          I understand this audience includes {preview?.non_opt_in ?? 0} contact
                          {(preview?.non_opt_in ?? 0) === 1 ? '' : 's'} without opt-in and want to
                          include them.
                        </span>
                      </label>
                      {errors['audience.acknowledgement'] === undefined ? null : (
                        <p className="mt-2 text-sm font-semibold text-danger">
                          {errors['audience.acknowledgement']}
                        </p>
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </Card>

              <Card
                id="campaign-schedule"
                className={errors.schedule === undefined ? undefined : 'border-danger'}
              >
                <CardHeader>
                  <h2 className="text-lg font-semibold text-ink">4. Schedule</h2>
                  <p className="text-sm text-ink-secondary">
                    Send as soon as the queue allows, or choose a time in IST.
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <fieldset>
                    <legend className="text-sm font-semibold text-ink">When to send</legend>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {[
                        { value: 'now', label: 'Send now' },
                        { value: 'later', label: 'Schedule for later' },
                      ].map((option) => (
                        <label
                          key={option.value}
                          className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 text-sm font-semibold ${
                            scheduleMode === option.value
                              ? 'border-primary bg-primary-soft text-primary'
                              : 'border-line-strong bg-surface text-ink-secondary'
                          }`}
                        >
                          <input
                            type="radio"
                            name="campaign-schedule-mode"
                            value={option.value}
                            checked={scheduleMode === option.value}
                            className="size-4"
                            onChange={() => {
                              setScheduleMode(option.value as 'now' | 'later');
                              setErrors((current) => {
                                const next = { ...current };
                                delete next.schedule;
                                return next;
                              });
                            }}
                          />
                          {option.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  {scheduleMode === 'now' ? (
                    <p className="text-sm text-ink-secondary">
                      The campaign is queued immediately and paced by the current send settings.
                    </p>
                  ) : (
                    <FormField
                      id="campaign-schedule-at"
                      label="Send at (IST)"
                      error={errors.schedule}
                    >
                      <Input
                        type="datetime-local"
                        value={scheduledAt}
                        min={istDateTimeInput(new Date())}
                        onChange={(event) => setScheduledAt(event.target.value)}
                      />
                    </FormField>
                  )}

                  {scheduleMode === 'later' && istInputToIso(scheduledAt) === undefined ? null : (
                    <p className="flex items-center gap-2 text-xs text-ink-muted">
                      <CalendarClock aria-hidden="true" className="size-4" />
                      {scheduleMode === 'now'
                        ? 'A due campaign starts automatically when number health and the daily cap allow.'
                        : `Scheduled for ${formatIst(istInputToIso(scheduledAt) ?? null)}.`}
                    </p>
                  )}
                </CardContent>
              </Card>

              <div className="z-10 flex flex-col gap-3 rounded-card border border-line bg-surface/95 p-3 shadow-raised backdrop-blur sm:sticky sm:bottom-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">
                    {previewQuery.isError
                      ? 'Audience counts unavailable'
                      : preview === undefined
                        ? 'Audience counts pending'
                        : `${finalCount} recipient${finalCount === 1 ? '' : 's'} will be queued`}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {blocked
                      ? 'Sending is blocked until number quality returns to GREEN.'
                      : previewQuery.isError
                        ? 'Retry preview in Audience before submitting.'
                        : previewPending
                          ? 'Updating audience counts before you submit.'
                          : acknowledgementMissing
                            ? 'Acknowledge non-opt-in recipients before submitting.'
                            : scheduleMode === 'now'
                              ? 'Opens a review, then starts the broadcast as soon as allowed.'
                              : `Opens a review, then schedules for ${formatIst(
                                  istInputToIso(scheduledAt) ?? null,
                                )}.`}
                  </p>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={() => requestLeave('/admin/whatsapp/campaigns')}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="min-h-11"
                    disabled={
                      blocked ||
                      acknowledgementMissing ||
                      previewBlocked ||
                      templatesQuery.isPending ||
                      selectedTemplate === undefined
                    }
                  >
                    <Send aria-hidden="true" className="size-4" />
                    {scheduleMode === 'now' ? 'Review and send' : 'Review and schedule'}
                  </Button>
                </div>
              </div>
            </div>

            <aside className="hidden xl:block">
              <div className="space-y-3 xl:sticky xl:top-6">
                <Card>
                  <CardHeader>
                    <h2 className="text-lg font-semibold text-ink">Preview</h2>
                    <p className="text-sm text-ink-secondary">
                      Updates as you complete the broadcast.
                    </p>
                  </CardHeader>
                  <CardContent>{previewPanel}</CardContent>
                </Card>
                <Button
                  type="button"
                  className="min-h-11 w-full"
                  disabled={
                    blocked ||
                    acknowledgementMissing ||
                    previewBlocked ||
                    templatesQuery.isPending ||
                    selectedTemplate === undefined
                  }
                  onClick={openReview}
                >
                  <Send aria-hidden="true" className="size-4" />
                  Review and {scheduleMode === 'now' ? 'send' : 'schedule'}
                </Button>
              </div>
            </aside>
          </div>

          <CampaignSheet
            open={previewOpen}
            title="Broadcast preview"
            description="A sample message, resolved button links and what is still missing."
            onClose={() => setPreviewOpen(false)}
            footer={
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => setPreviewOpen(false)}
              >
                Close preview
              </Button>
            }
          >
            {previewPanel}
          </CampaignSheet>

          <CampaignSheet
            open={reviewOpen}
            title="Review broadcast"
            description={
              scheduleMode === 'now'
                ? 'Check the audience and message. Sending starts after you confirm.'
                : 'Check the audience and message. The campaign is scheduled after you confirm.'
            }
            onClose={() => {
              if (!createMutation.isPending) {
                setReviewOpen(false);
              }
            }}
            footer={
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={createMutation.isPending}
                  onClick={() => setReviewOpen(false)}
                >
                  Back to edit
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  loading={createMutation.isPending}
                  disabled={
                    blocked ||
                    acknowledgementMissing ||
                    previewBlocked ||
                    pendingPayload === null
                  }
                  onClick={confirmSend}
                >
                  <Send aria-hidden="true" className="size-4" />
                  {scheduleMode === 'now' ? 'Send broadcast' : 'Schedule broadcast'}
                </Button>
              </div>
            }
          >
            {reviewPanel}
          </CampaignSheet>

          <ConfirmDialog
            open={leaveOpen}
            title="Discard this broadcast?"
            description="Your unsaved template, audience and schedule changes will be lost."
            confirmLabel="Discard changes"
            cancelLabel="Keep editing"
            tone="danger"
            onCancel={() => setLeaveOpen(false)}
            onConfirm={() => {
              setLeaveOpen(false);
              savedRef.current = true;
              router.push(leaveTarget);
            }}
          />
        </form>
      </AppShell>
    </RoleGuard>
  );
}
