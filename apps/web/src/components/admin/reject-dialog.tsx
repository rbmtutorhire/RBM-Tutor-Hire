'use client';

import { useId, useRef } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Textarea } from '@/components/ui/textarea';

export interface RejectReasonTemplate {
  label: string;
  text: string;
}

export const teacherRejectTemplates: RejectReasonTemplate[] = [
  {
    label: 'Documents unclear',
    text: 'One or more uploaded documents are unclear or do not match your profile. Please re-upload a clear photo, qualification certificate and resume.',
  },
  {
    label: 'Qualification details',
    text: 'Your qualification details are incomplete or do not match the uploaded certificate. Please correct the institute, passing year and percentage.',
  },
  {
    label: 'Profile details',
    text: 'Some profile details do not match your documents. Please correct your name, date of birth or experience before resubmitting.',
  },
  {
    label: 'Subjects or classes',
    text: 'Your selected subjects and classes are incomplete. Please review the exact class and subject pairs you can teach.',
  },
];

export const schoolRejectTemplates: RejectReasonTemplate[] = [
  {
    label: 'Documents unclear',
    text: 'One or more uploaded school documents are unclear or expired. Please upload a readable registration certificate or board recognition document.',
  },
  {
    label: 'Contact verification',
    text: 'The authorised contact phone or email could not be verified. Please verify both contacts again before resubmitting.',
  },
  {
    label: 'Address or board',
    text: 'The school address, district or board details are incomplete or do not match the documents. Please correct them before resubmitting.',
  },
  {
    label: 'Identity details',
    text: 'Some school identity details do not match the uploaded documents. Please correct the school name, type or established year.',
  },
];

export const teacherRejectConsequences = [
  'The teacher is marked rejected and their account is set inactive.',
  'They receive an email and in-app notification with this reason.',
  'They can still sign in, correct the profile and resubmit for review.',
  'They are not requestable until an admin approves the resubmission.',
];

export const teacherBulkRejectConsequences = [
  'Every selected teacher is marked rejected and set inactive.',
  'Each teacher receives an email and in-app notification with this shared reason.',
  'They can still sign in, correct the profile and resubmit for review.',
  'They are not requestable until an admin approves the resubmission.',
];

export const schoolRejectConsequences = [
  'The school is marked rejected, but it is not blocked.',
  'The school is notified by email and in-app with this reason.',
  'Publishing and sending candidates stay locked; drafts and reads remain available.',
  'The school can correct the profile and resubmit for review.',
];

interface RejectDialogProps {
  open: boolean;
  targetLabel: string;
  name: string;
  reason: string;
  onReasonChange: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  templates: RejectReasonTemplate[];
  consequences: string[];
  loading?: boolean;
  error?: string | null;
}

export function RejectDialog({
  open,
  targetLabel,
  name,
  reason,
  onReasonChange,
  onConfirm,
  onCancel,
  templates,
  consequences,
  loading = false,
  error = null,
}: RejectDialogProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const disabled = reason.trim().length === 0;

  return (
    <ConfirmDialog
      open={open}
      title={`Reject ${targetLabel}?`}
      description={`${name} will be notified with your reason. They can correct the details and resubmit later.`}
      confirmLabel="Confirm rejection"
      tone="danger"
      loading={loading}
      confirmDisabled={disabled}
      initialFocusRef={textareaRef}
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      <div className="space-y-4">
        <div className="rounded-control border border-line bg-subtle p-3">
          <p className="text-sm font-semibold text-ink">What happens next</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-secondary">
            {consequences.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">Start from a common reason</p>
          <div className="flex flex-wrap gap-2">
            {templates.map((template) => (
              <Button
                key={template.label}
                type="button"
                variant="outline"
                size="sm"
                className="h-auto min-h-9 whitespace-normal py-2 text-left"
                onClick={() => onReasonChange(template.text)}
              >
                {template.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor={fieldId} className="text-sm font-semibold text-ink">
            Rejection reason *
          </label>
          <Textarea
            id={fieldId}
            ref={textareaRef}
            rows={4}
            maxLength={2000}
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
            placeholder={`Explain exactly what the ${targetLabel} must change before resubmitting.`}
            aria-invalid={disabled}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>Shared with the {targetLabel}; the admin identity is not shown.</span>
            <span>{reason.length}/2000</span>
          </div>
        </div>

        {error !== null ? (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
