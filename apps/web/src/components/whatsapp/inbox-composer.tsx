'use client';

import type { WhatsappTemplate } from '@rbm/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, MessageSquare, Send } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';
import { cn } from '@/lib/utils';

interface InboxComposerProps {
  conversationId: string;
  windowOpen: boolean;
  suppressed: boolean;
}

type ComposerMode = 'text' | 'template';

function templateLabel(template: WhatsappTemplate): string {
  return `${template.name} · ${template.category} · ${template.language}`;
}

function dynamicUrlButtons(template: WhatsappTemplate | undefined): Array<{
  index: number;
  text: string;
  url: string;
  example: string;
}> {
  return (template?.buttons ?? []).flatMap((button, index) =>
    button.type === 'URL' && button.url.trimEnd().endsWith('{{1}}')
      ? [{ index, text: button.text, url: button.url, example: button.example ?? '' }]
      : [],
  );
}

function getButtonValue(
  entries: Array<{ button_index: number; value: string }>,
  index: number,
): string {
  return entries.find((entry) => entry.button_index === index)?.value ?? '';
}

function isValidButtonValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length > 0 && !/\s/.test(trimmed);
}

function resolvedDynamicUrl(url: string, value: string): string | null {
  const trimmed = value.trim();
  return isValidButtonValue(trimmed)
    ? url.replace(/\{\{\s*1\s*\}\}/g, trimmed)
    : null;
}

function renderTemplatePreview(body: string, values: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (match: string, index: string) => {
    const value = values[Number(index) - 1];
    return value !== undefined && value.trim().length > 0 ? value : match;
  });
}

export function InboxComposer({ conversationId, windowOpen, suppressed }: InboxComposerProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<ComposerMode>(windowOpen ? 'text' : 'template');
  const [body, setBody] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [variables, setVariables] = useState<string[]>([]);
  const [buttonVariables, setButtonVariables] = useState<
    Array<{ button_index: number; value: string }>
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldInvalid, setFieldInvalid] = useState(false);

  useEffect(() => {
    if (!windowOpen) {
      setMode('template');
    }
  }, [windowOpen]);

  const templatesQuery = useQuery({
    queryKey: whatsappQueryKey('templates', 'approved', 'options'),
    queryFn: () => api.admin.whatsapp.templates.list({ status: 'approved', page: 1, limit: 200 }),
    enabled: mode === 'template',
  });

  const templates = templatesQuery.data?.items ?? [];
  const selectedTemplate = templates.find((template) => template.template_id === templateId);
  const selectedTemplateId = selectedTemplate?.template_id;
  const selectedVariableCount = selectedTemplate?.variables ?? 0;
  const dynamicButtons = dynamicUrlButtons(selectedTemplate);
  const dynamicButtonSignature = dynamicButtons.map((button) => button.index).join(',');

  useEffect(() => {
    setVariables(Array.from({ length: selectedVariableCount }, () => ''));
    setButtonVariables(
      dynamicButtonSignature.length === 0
        ? []
        : dynamicButtonSignature.split(',').map((value) => ({
            button_index: Number(value),
            value: '',
          })),
    );
    setError(null);
    setFieldInvalid(false);
  }, [selectedTemplateId, selectedVariableCount, dynamicButtonSignature]);

  function afterSend(): void {
    setBody('');
    setTemplateId('');
    setVariables([]);
    setButtonVariables([]);
    setError(null);
    setFieldInvalid(false);
    void queryClient.invalidateQueries({
      queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
    });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'conversations'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'whatsapp', 'summary'] });
    window.requestAnimationFrame(() => {
      if (windowOpen) {
        textareaRef.current?.focus();
      }
    });
  }

  function handleSendError(sendError: unknown): void {
    setFieldInvalid(false);

    if (sendError instanceof ApiError) {
      if (sendError.code === 'WINDOW_CLOSED') {
        setMode('template');
      }

      setError(sendError.message);
      return;
    }

    setError('The message could not be sent. Try again.');
  }

  const textMutation = useMutation({
    mutationFn: (payload: { body: string }) =>
      api.admin.whatsapp.conversations.send(conversationId, {
        kind: 'text',
        body: payload.body,
      }),
    onSuccess: afterSend,
    onError: handleSendError,
  });

  const templateMutation = useMutation({
    mutationFn: (payload: {
      templateId: string;
      values: string[];
      buttonVariables: Array<{ button_index: number; value: string }>;
    }) =>
      api.admin.whatsapp.conversations.send(conversationId, {
        kind: 'template',
        template_id: payload.templateId,
        variables: payload.values,
        button_variables: payload.buttonVariables,
      }),
    onSuccess: afterSend,
    onError: handleSendError,
  });

  const pending = textMutation.isPending || templateMutation.isPending;
  const textReady = body.trim().length > 0;
  const templateReady =
    templateId.length > 0 &&
    variables.every((value) => value.trim().length > 0) &&
    dynamicButtons.every((button) =>
      isValidButtonValue(getButtonValue(buttonVariables, button.index)),
    );

  useEffect(() => {
    if (error !== null) {
      revealFirstError(formRef.current);
    }
  }, [error]);

  function sendText(): void {
    const trimmed = body.trim();

    if (trimmed.length === 0) {
      setFieldInvalid(true);
      setError('Type a reply before sending.');
      return;
    }

    setFieldInvalid(false);
    setError(null);
    textMutation.mutate({ body: trimmed });
  }

  function sendTemplate(): void {
    if (templateId.length === 0) {
      setFieldInvalid(true);
      setError('Choose a template before sending.');
      return;
    }

    if (variables.some((value) => value.trim().length === 0)) {
      setFieldInvalid(true);
      setError('Fill every template variable before sending.');
      return;
    }

    if (
      dynamicButtons.some(
        (button) => !isValidButtonValue(getButtonValue(buttonVariables, button.index)),
      )
    ) {
      setFieldInvalid(true);
      setError('Fill one value without spaces for every URL button before sending.');
      return;
    }

    setFieldInvalid(false);
    setError(null);
    templateMutation.mutate({
      templateId,
      values: variables,
      buttonVariables: dynamicButtons.map((button) => ({
        button_index: button.index,
        value: getButtonValue(buttonVariables, button.index).trim(),
      })),
    });
  }

  function handleBodyKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  function changeVariable(index: number, value: string): void {
    setFieldInvalid(false);
    setVariables((current) =>
      current.map((entry, entryIndex) => (entryIndex === index ? value : entry)),
    );
  }

  function changeButtonVariable(index: number, value: string): void {
    setFieldInvalid(false);
    setButtonVariables((current) =>
      current.map((entry) =>
        entry.button_index === index ? { ...entry, value } : entry,
      ),
    );
  }

  if (suppressed) {
    return (
      <div className="border-t border-black/5 bg-wa-composer px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:px-2.5">
        <p className="text-[11px] font-semibold text-wa-ink">Contact opted out</p>
        <p className="mt-1 text-[11px] text-wa-muted">
          WhatsApp messages to this contact are disabled. They must message you to opt back in.
        </p>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      className="shrink-0 border-t border-black/5 bg-wa-composer px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:px-2.5"
      onSubmit={(event) => {
        event.preventDefault();

        if (mode === 'text') {
          sendText();
        } else {
          sendTemplate();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={mode === 'text'}
          disabled={!windowOpen || pending}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-semibold',
            mode === 'text'
              ? 'border-wa-accent/30 bg-wa-accent/10 text-wa-accent-hover'
              : 'border-black/5 bg-surface text-wa-muted hover:text-wa-ink',
            'disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled-bg disabled:text-disabled-text',
          )}
          onClick={() => setMode('text')}
        >
          <MessageSquare aria-hidden="true" className="size-3.5" />
          Reply
        </button>
        <button
          type="button"
          aria-pressed={mode === 'template'}
          disabled={pending}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-semibold',
            mode === 'template'
              ? 'border-wa-accent/30 bg-wa-accent/10 text-wa-accent-hover'
              : 'border-black/5 bg-surface text-wa-muted hover:text-wa-ink',
            'disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled-bg disabled:text-disabled-text',
          )}
          onClick={() => setMode('template')}
        >
          <FileText aria-hidden="true" className="size-3.5" />
          Template
        </button>
      </div>

      {!windowOpen ? (
        <p className="mt-1.5 text-[11px] text-wa-muted">
          Customer-service window closed - only an approved template can be sent. The window reopens
          when the customer messages.
        </p>
      ) : null}

      {mode === 'text' ? (
        <div className="mt-2">
          <Label htmlFor="inbox-reply-body" className="sr-only">
            Reply message
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Textarea
              ref={textareaRef}
              id="inbox-reply-body"
              value={body}
              maxLength={4096}
              rows={2}
              placeholder="Type a reply…"
              className="min-h-11 flex-1 resize-none rounded-[21px] border-0 bg-surface px-4 py-2 text-[13px] leading-[19px] text-wa-ink shadow-sm placeholder:text-wa-muted focus-visible:ring-2 focus-visible:ring-wa-accent"
              disabled={!windowOpen || pending}
              aria-invalid={fieldInvalid ? true : undefined}
              aria-describedby={
                error === null ? 'inbox-reply-count' : 'inbox-reply-count inbox-reply-error'
              }
              onChange={(event) => {
                setBody(event.target.value);
                setFieldInvalid(false);
              }}
              onKeyDown={handleBodyKeyDown}
            />
            <Button
              type="submit"
              size="lg"
              variant="ghost"
              className="min-h-11 shrink-0 rounded-full bg-wa-accent px-4 text-[11px] text-white hover:bg-wa-accent-hover sm:w-auto"
              loading={textMutation.isPending}
              disabled={!windowOpen || pending || !textReady}
              leadingIcon={<Send aria-hidden="true" className="size-3.5" />}
            >
              Send
            </Button>
          </div>
          <p
            id="inbox-reply-count"
            className="mt-0.5 text-right text-[11px] tabular-nums text-wa-muted"
          >
            {body.length}/4096 · Enter sends, Shift+Enter adds a line
          </p>
        </div>
      ) : (
        <div className="mt-2 space-y-1.5">
          <div className="space-y-1.5">
            <Label htmlFor="inbox-template" className="text-[11px]">
              Approved template
            </Label>
            {templatesQuery.isPending ? (
              <div className="flex min-h-8 items-center gap-1.5 text-[11px] text-wa-muted">
                <Spinner className="size-3.5" />
                Loading templates
              </div>
            ) : templatesQuery.isError ? (
              <p className="text-[11px] text-danger" role="alert">
                {templatesQuery.error instanceof ApiError
                  ? templatesQuery.error.message
                  : 'Templates could not be loaded.'}
              </p>
            ) : templates.length === 0 ? (
              <p className="text-[11px] text-wa-muted">
                No approved templates yet. Approve one in Templates before replying outside the
                window.
              </p>
            ) : (
              <SearchableSelect
                id="inbox-template"
                value={templateId}
                options={templates.map((template) => ({
                  value: template.template_id,
                  label: template.has_media_header
                    ? `${templateLabel(template)} · media not supported`
                    : templateLabel(template),
                  disabled: template.has_media_header,
                }))}
                placeholder="Choose a template"
                searchPlaceholder="Search templates"
                emptyMessage="No approved template matches."
                disabled={pending}
                onChange={(nextValue) => {
                  setTemplateId(nextValue);
                  setFieldInvalid(false);
                }}
                aria-describedby={error === null ? undefined : 'inbox-reply-error'}
                aria-invalid={fieldInvalid ? true : undefined}
              />
            )}
          </div>

          {selectedTemplate === undefined ? null : (
            <>
              <div className="rounded-xl border border-black/5 bg-surface px-3 py-2 text-[11px] text-wa-muted shadow-sm">
                <p className="whitespace-pre-wrap break-words">
                  {renderTemplatePreview(selectedTemplate.body, variables)}
                </p>
                {dynamicButtons.map((button) => {
                  const resolved = resolvedDynamicUrl(
                    button.url,
                    getButtonValue(buttonVariables, button.index),
                  );

                  return (
                    <p key={button.index} className="mt-0.5 break-all">
                      <span className="font-semibold text-wa-ink">{button.text}:</span>{' '}
                      <span className="break-all text-wa-action">{resolved ?? button.url}</span>
                    </p>
                  );
                })}
              </div>
              {selectedTemplate.variables > 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {variables.map((value, index) => (
                    <div key={index} className="space-y-1.5">
                      <Label htmlFor={`inbox-template-variable-${index}`}>
                        Variable {`{{${index + 1}}}`}
                      </Label>
                      <Input
                        id={`inbox-template-variable-${index}`}
                        value={value}
                        disabled={pending}
                        aria-invalid={fieldInvalid && value.trim().length === 0 ? true : undefined}
                        onChange={(event) => changeVariable(index, event.target.value)}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              {dynamicButtons.length === 0 ? null : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {dynamicButtons.map((button) => {
                    const value = getButtonValue(buttonVariables, button.index);

                    return (
                      <div key={button.index} className="space-y-1.5">
                        <Label htmlFor={`inbox-template-button-${button.index}`}>
                          Button value for {button.text}
                        </Label>
                        <Input
                          id={`inbox-template-button-${button.index}`}
                          value={value}
                          placeholder={button.example.length > 0 ? `e.g. ${button.example}` : 'No spaces'}
                          disabled={pending}
                          aria-invalid={
                            fieldInvalid && !isValidButtonValue(value) ? true : undefined
                          }
                          onChange={(event) =>
                            changeButtonVariable(button.index, event.target.value)
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              variant="ghost"
              className="min-h-11 rounded-full bg-wa-accent px-4 text-[11px] text-white hover:bg-wa-accent-hover"
              loading={templateMutation.isPending}
              disabled={pending || !templateReady}
              leadingIcon={<Send aria-hidden="true" className="size-3.5" />}
            >
              Send template
            </Button>
          </div>
        </div>
      )}

      {error === null ? null : (
        <div id="inbox-reply-error" className="mt-2">
          <Alert variant="error" title="Message not sent">
            <p>{error}</p>
          </Alert>
        </div>
      )}
    </form>
  );
}
