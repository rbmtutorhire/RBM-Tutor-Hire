'use client';

import { useRef, useState, type FormEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, fieldErrors } from '@/lib/api-client';
import { MESSAGE_MAX_LENGTH } from '@/lib/messages';

function composerErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'SCHOOL_BLOCKED') {
      return 'This school account is blocked. Messages cannot be sent while blocked.';
    }

    if (error.code === 'CANDIDATE_NOT_FOUND') {
      return 'This candidate is no longer available in this pipeline.';
    }

    if (error.code === 'NOT_FOUND') {
      return 'This requirement is no longer available.';
    }

    if (error.code === 'ONBOARDING_INCOMPLETE') {
      return 'Finish onboarding before sending messages.';
    }

    return error.message.length > 0 ? error.message : 'Could not send your message. Try again.';
  }

  return error instanceof Error && error.message.length > 0
    ? error.message
    : 'Could not send your message. Try again.';
}

export function MessageComposer({
  id,
  label,
  hint = 'Up to 2,000 characters.',
  placeholder = 'Write your message...',
  submitLabel = 'Send message',
  disabled = false,
  disabledReason,
  onSubmit,
}: {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  submitLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  onSubmit: (message: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function revealError(elementId: string): void {
    if (typeof window === 'undefined') {
      return;
    }

    window.requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      textareaRef.current?.focus({ preventScroll: true });
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (pending || disabled) {
      return;
    }

    const message = draft.trim();

    if (message.length === 0) {
      setFieldError('Enter a message before sending.');
      revealError(`${id}-error`);
      return;
    }

    if (message.length > MESSAGE_MAX_LENGTH) {
      setFieldError(
        `Message must be ${MESSAGE_MAX_LENGTH.toLocaleString('en-IN')} characters or fewer.`,
      );
      revealError(`${id}-error`);
      return;
    }

    setFieldError(undefined);
    setFormError(null);
    setPending(true);

    try {
      await onSubmit(message);
      setDraft('');
      setFieldError(undefined);
      setFormError(null);
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    } catch (error) {
      const fields = fieldErrors(error);

      if (fields.message !== undefined) {
        setFieldError(fields.message);
        revealError(`${id}-error`);
      } else {
        setFormError(composerErrorMessage(error));
        revealError(`${id}-form-error`);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      {disabled && formError === null ? (
        <Alert variant="warning" title="Messaging disabled">
          {disabledReason ?? 'Your account cannot send messages right now.'}
        </Alert>
      ) : null}

      {formError !== null ? (
        <div id={`${id}-form-error`}>
          <Alert variant="error" title="Could not send message">
            {formError}
          </Alert>
        </div>
      ) : null}

      <form
        className="space-y-3"
        noValidate
        aria-busy={pending || undefined}
        onSubmit={handleSubmit}
      >
        <FormField id={id} label={label} hint={hint} error={fieldError} required>
          <Textarea
            ref={textareaRef}
            disabled={disabled || pending}
            maxLength={MESSAGE_MAX_LENGTH}
            placeholder={placeholder}
            rows={4}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (fieldError !== undefined) {
                setFieldError(undefined);
              }
            }}
          />
        </FormField>
        <Button
          type="submit"
          className="min-h-11 w-full sm:w-auto"
          loading={pending}
          disabled={disabled || pending}
        >
          {submitLabel}
        </Button>
      </form>
    </div>
  );
}
