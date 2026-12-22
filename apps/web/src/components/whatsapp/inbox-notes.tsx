'use client';

import type { WhatsappInboxNote } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { StickyNote, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';

const fullDateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

interface InboxNotesProps {
  conversationId: string;
  notes: WhatsappInboxNote[];
}

export function InboxNotes({ conversationId, notes }: InboxNotesProps) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WhatsappInboxNote | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (error !== null) {
      revealFirstError(formRef.current);
    }
  }, [error]);

  const mutation = useMutation({
    mutationFn: (noteBody: string) =>
      api.admin.whatsapp.conversations.addNote(conversationId, { body: noteBody }),
    onSuccess: () => {
      setBody('');
      setError(null);
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
      });
    },
    onError: (noteError: unknown) => {
      setError(
        noteError instanceof ApiError
          ? noteError.message
          : 'The note could not be saved. Try again.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (noteId: string) =>
      api.admin.whatsapp.conversations.deleteNote(conversationId, noteId),
    onSuccess: () => {
      setDeleteTarget(null);
      setDeleteError(null);
      void queryClient.invalidateQueries({
        queryKey: ['admin', 'whatsapp', 'conversation', conversationId],
      });
    },
    onError: (noteError: unknown) => {
      setDeleteError(
        noteError instanceof ApiError
          ? noteError.message
          : 'The note could not be deleted. Try again.',
      );
    },
  });

  function submit(): void {
    const trimmed = body.trim();

    if (trimmed.length === 0) {
      setError('Type a note before saving.');
      return;
    }

    setError(null);
    mutation.mutate(trimmed);
  }

  return (
    <div className="flex min-h-full flex-col">
      <form
        ref={formRef}
        className="sticky top-0 z-10 border-b border-line bg-surface p-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Label htmlFor="inbox-note-body" className="text-[11px]">
          Internal note
        </Label>
        <Textarea
          id="inbox-note-body"
          value={body}
          maxLength={1000}
          rows={2}
          placeholder="Add context for other admins. Notes are never sent to WhatsApp."
          className="mt-1 min-h-16 text-xs"
          disabled={mutation.isPending}
          aria-invalid={error === null ? undefined : true}
          aria-describedby={
            error === null ? 'inbox-note-count' : 'inbox-note-count inbox-note-error'
          }
          onChange={(event) => setBody(event.target.value)}
        />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <p id="inbox-note-count" className="text-[11px] tabular-nums text-ink-muted">
            {body.length}/1000
          </p>
          <Button
            type="submit"
            size="sm"
            className="min-h-11 text-xs"
            loading={mutation.isPending}
            disabled={mutation.isPending}
          >
            Add note
          </Button>
        </div>
        {error === null ? null : (
          <div id="inbox-note-error" className="mt-2">
            <Alert variant="error" title="Note not saved">
              <p>{error}</p>
            </Alert>
          </div>
        )}
      </form>

      {notes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-[11px] text-ink-muted">
          <StickyNote aria-hidden="true" className="size-5" />
          <p>No notes yet.</p>
        </div>
      ) : (
        <ul className="space-y-1.5 p-2.5">
          {notes.map((note) => (
            <li
              key={note.note_id}
              className="rounded-card border border-line bg-subtle/60 p-2.5 text-xs"
            >
              <div className="flex items-start gap-1.5">
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ink">
                  {note.body}
                </p>
                <button
                  type="button"
                  aria-label={`Delete note from ${fullDateFormatter.format(new Date(note.created_at))}`}
                  className="-m-1 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-danger-soft hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget(note);
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-ink-secondary">
                {note.author ?? 'Admin'} &middot;{' '}
                {fullDateFormatter.format(new Date(note.created_at))} IST
              </p>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete this note?"
        description="This permanently removes the internal note. WhatsApp messages are not affected."
        confirmLabel="Delete note"
        tone="danger"
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget !== null) {
            deleteMutation.mutate(deleteTarget.note_id);
          }
        }}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        {deleteError === null ? (
          <p>This cannot be undone.</p>
        ) : (
          <Alert variant="error" title="Note not deleted">
            <p>{deleteError}</p>
          </Alert>
        )}
      </ConfirmDialog>
    </div>
  );
}
