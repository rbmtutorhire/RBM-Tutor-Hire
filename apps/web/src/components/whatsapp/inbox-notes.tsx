'use client';

import type { WhatsappInboxNote } from '@rbm/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { StickyNote } from 'lucide-react';
import { useState } from 'react';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, api } from '@/lib/api-client';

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
        className="sticky top-0 z-10 border-b border-line bg-surface p-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Label htmlFor="inbox-note-body">Internal note</Label>
        <Textarea
          id="inbox-note-body"
          value={body}
          maxLength={1000}
          rows={3}
          placeholder="Add context for other admins. Notes are never sent to WhatsApp."
          className="mt-1.5 min-h-24"
          disabled={mutation.isPending}
          aria-invalid={error === null ? undefined : true}
          aria-describedby={error === null ? 'inbox-note-count' : 'inbox-note-count inbox-note-error'}
          onChange={(event) => setBody(event.target.value)}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p id="inbox-note-count" className="text-xs tabular-nums text-ink-muted">
            {body.length}/1000
          </p>
          <Button type="submit" loading={mutation.isPending} disabled={mutation.isPending}>
            Add note
          </Button>
        </div>
        {error === null ? null : (
          <div id="inbox-note-error" className="mt-3">
            <Alert variant="error" title="Note not saved">
              <p>{error}</p>
            </Alert>
          </div>
        )}
      </form>

      {notes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-ink-muted">
          <StickyNote aria-hidden="true" className="size-6" />
          <p>No notes yet.</p>
        </div>
      ) : (
        <ul className="space-y-2 p-4">
          {notes.map((note) => (
            <li
              key={note.note_id}
              className="rounded-card border border-warning/20 bg-warning-soft/50 p-3 text-sm"
            >
              <p className="whitespace-pre-wrap break-words text-ink">{note.body}</p>
              <p className="mt-2 text-xs text-ink-secondary">
                {note.author ?? 'Admin'} &middot;{' '}
                {fullDateFormatter.format(new Date(note.created_at))} IST
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
