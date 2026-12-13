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

function hasDynamicUrlButton(template: WhatsappTemplate): boolean {
  return template.buttons.some(
    (button) => button.type === 'URL' && button.url.trimEnd().endsWith('{{1}}'),
  );
}

export function InboxComposer({
  conversationId,
  windowOpen,
  suppressed,
}: InboxComposerProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<ComposerMode>(windowOpen ? 'text' : 'template');
  const [body, setBody] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [variables, setVariables] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!windowOpen) {
      setMode('template');
    }
  }, [windowOpen]);

  const templatesQuery = useQuery({
    queryKey: ['admin', 'whatsapp', 'templates', 'approved', 'options'],
    queryFn: () =>
      api.admin.whatsapp.templates.list({ status: 'approved', page: 1, limit: 200 }),
    enabled: mode === 'template',
  });

  const templates = templatesQuery.data?.items ?? [];
  const inboxTemplates = templates.filter((template) => !hasDynamicUrlButton(template));
  const selectedTemplate = inboxTemplates.find(
    (template) => template.template_id === templateId,
  );
  const selectedTemplateId = selectedTemplate?.template_id;
  const selectedVariableCount = selectedTemplate?.variables ?? 0;

  useEffect(() => {
    setVariables(Array.from({ length: selectedVariableCount }, () => ''));
    setError(null);
  }, [selectedTemplateId, selectedVariableCount]);

  function afterSend(): void {
    setBody('');
    setTemplateId('');
    setVariables([]);
    setError(null);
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
    mutationFn: (payload: { templateId: string; values: string[] }) =>
      api.admin.whatsapp.conversations.send(conversationId, {
        kind: 'template',
        template_id: payload.templateId,
        variables: payload.values,
      }),
    onSuccess: afterSend,
    onError: handleSendError,
  });

  const pending = textMutation.isPending || templateMutation.isPending;
  const textReady = body.trim().length > 0;
  const templateReady =
    templateId.length > 0 && variables.every((value) => value.trim().length > 0);

  function sendText(): void {
    const trimmed = body.trim();

    if (trimmed.length === 0) {
      setError('Type a reply before sending.');
      return;
    }

    setError(null);
    textMutation.mutate({ body: trimmed });
  }

  function sendTemplate(): void {
    if (templateId.length === 0) {
      setError('Choose a template before sending.');
      return;
    }

    if (variables.some((value) => value.trim().length === 0)) {
      setError('Fill every template variable before sending.');
      return;
    }

    setError(null);
    templateMutation.mutate({ templateId, values: variables });
  }

  function handleBodyKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  function changeVariable(index: number, value: string): void {
    setVariables((current) =>
      current.map((entry, entryIndex) => (entryIndex === index ? value : entry)),
    );
  }

  if (suppressed) {
    return (
      <div className="border-t border-line bg-surface px-3 py-3 sm:px-4">
        <p className="text-sm font-semibold text-ink">Contact opted out</p>
        <p className="mt-1 text-sm text-ink-muted">
          WhatsApp messages to this contact are disabled. They must message you to opt back in.
        </p>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      className="border-t border-line bg-surface px-3 py-3 sm:px-4"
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
            'inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-sm font-semibold',
            mode === 'text'
              ? 'border-primary bg-primary-soft text-primary'
              : 'border-line-strong bg-surface text-ink-secondary hover:text-primary',
            'disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled-bg disabled:text-disabled-text',
          )}
          onClick={() => setMode('text')}
        >
          <MessageSquare aria-hidden="true" className="size-4" />
          Reply
        </button>
        <button
          type="button"
          aria-pressed={mode === 'template'}
          disabled={pending}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-sm font-semibold',
            mode === 'template'
              ? 'border-primary bg-primary-soft text-primary'
              : 'border-line-strong bg-surface text-ink-secondary hover:text-primary',
            'disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled-bg disabled:text-disabled-text',
          )}
          onClick={() => setMode('template')}
        >
          <FileText aria-hidden="true" className="size-4" />
          Template
        </button>
      </div>

      {!windowOpen ? (
        <p className="mt-2 text-xs text-ink-muted">
          Customer-service window closed - only an approved template can be sent. The window
          reopens when the customer messages.
        </p>
      ) : null}

      {mode === 'text' ? (
        <div className="mt-3">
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
              className="min-h-20 flex-1 resize-y py-3"
              disabled={!windowOpen || pending}
              aria-invalid={error === null ? undefined : true}
              aria-describedby={
                error === null ? 'inbox-reply-count' : 'inbox-reply-count inbox-reply-error'
              }
              onChange={(event) => setBody(event.target.value)}
              onKeyDown={handleBodyKeyDown}
            />
            <Button
              type="submit"
              size="lg"
              className="min-h-11 shrink-0 sm:w-auto"
              loading={textMutation.isPending}
              disabled={!windowOpen || pending || !textReady}
              leadingIcon={<Send aria-hidden="true" className="size-4" />}
            >
              Send
            </Button>
          </div>
          <p id="inbox-reply-count" className="mt-1 text-right text-xs tabular-nums text-ink-muted">
            {body.length}/4096 · Enter sends, Shift+Enter adds a line
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="inbox-template">Approved template</Label>
            {templatesQuery.isPending ? (
              <div className="flex min-h-11 items-center gap-2 text-sm text-ink-muted">
                <Spinner className="size-4" />
                Loading templates
              </div>
            ) : templatesQuery.isError ? (
              <p className="text-sm text-danger" role="alert">
                {templatesQuery.error instanceof ApiError
                  ? templatesQuery.error.message
                  : 'Templates could not be loaded.'}
              </p>
            ) : inboxTemplates.length === 0 ? (
              <p className="text-sm text-ink-muted">
                {templates.length === 0
                  ? 'No approved templates yet. Approve one in Templates before replying outside the window.'
                  : 'No approved templates can be sent from the inbox. Templates with dynamic URL buttons must be sent from a campaign.'}
              </p>
            ) : (
              <SearchableSelect
                id="inbox-template"
                value={templateId}
                options={inboxTemplates.map((template) => ({
                  value: template.template_id,
                  label: templateLabel(template),
                }))}
                placeholder="Choose a template"
                searchPlaceholder="Search templates"
                emptyMessage="No approved template matches."
                disabled={pending}
                onChange={setTemplateId}
                aria-invalid={error === null ? undefined : true}
              />
            )}
            {templates.length > inboxTemplates.length ? (
              <p className="text-xs text-ink-muted">
                Templates with dynamic URL buttons are sent from a campaign.
              </p>
            ) : null}
          </div>

          {selectedTemplate === undefined ? null : (
            <>
              <div className="rounded-control border border-line bg-canvas/60 px-3 py-2 text-sm text-ink-secondary">
                <p className="whitespace-pre-wrap break-words">{selectedTemplate.body}</p>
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
                        aria-invalid={
                          error === null || value.trim().length > 0 ? undefined : true
                        }
                        onChange={(event) => changeVariable(index, event.target.value)}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}

          <div className="flex justify-end">
            <Button
              type="submit"
              loading={templateMutation.isPending}
              disabled={pending || !templateReady}
              leadingIcon={<Send aria-hidden="true" className="size-4" />}
            >
              Send template
            </Button>
          </div>
        </div>
      )}

      {error === null ? null : (
        <div id="inbox-reply-error" className="mt-3">
          <Alert variant="error" title="Message not sent">
            <p>{error}</p>
          </Alert>
        </div>
      )}
    </form>
  );
}
