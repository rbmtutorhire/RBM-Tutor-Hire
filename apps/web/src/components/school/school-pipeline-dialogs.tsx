'use client';

import { useId, useRef, useState, type ChangeEvent } from 'react';

import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { indiaDateTimeToIso, isIsoDateInput } from '@/lib/school-pipeline';
import { cn } from '@/lib/utils';

export interface RejectCandidateValues {
  reason: string;
}

export interface ScheduleInterviewValues {
  scheduledAt: string;
  mode: 'online' | 'offline';
  notes?: string;
}

export interface InterviewResultValues {
  result: 'selected' | 'rejected';
  feedback?: string;
}

export interface MarkJoinedValues {
  joinedOn: string;
  salaryConfirmed: true;
  salaryAmount: number;
}

interface ServerErrorProps {
  error: string | null;
  fieldErrors: Record<string, string>;
  onClearError: () => void;
}

interface FormDialogProps extends ServerErrorProps {
  loading: boolean;
  onClose: () => void;
}

export function RejectCandidateDialog({
  candidateName,
  loading,
  error,
  fieldErrors,
  onClearError,
  onClose,
  onConfirm,
}: FormDialogProps & {
  candidateName: string;
  onConfirm: (values: RejectCandidateValues) => void;
}) {
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const fieldError = localError ?? fieldErrors.reason;

  function handleConfirm(): void {
    if (loading) return;

    const trimmed = reason.trim();
    if (trimmed.length === 0) {
      setLocalError('Enter a reason for rejecting this candidate.');
      textareaRef.current?.focus();
      return;
    }

    setLocalError(null);
    onConfirm({ reason: trimmed });
  }

  return (
    <ConfirmDialog
      open
      title={`Reject ${candidateName}?`}
      description="Reject this candidate for the requirement. The reason is saved with the rejection."
      confirmLabel="Reject candidate"
      tone="danger"
      loading={loading}
      initialFocusRef={textareaRef}
      onCancel={onClose}
      onConfirm={handleConfirm}
    >
      <FormField
        id={fieldId}
        label="Rejection reason"
        required
        error={fieldError}
        hint="Explain why this candidate is not moving forward."
      >
        <Textarea
          ref={textareaRef}
          rows={4}
          value={reason}
          placeholder="Explain why this candidate is not moving forward."
          disabled={loading}
          onChange={(event) => {
            setReason(event.target.value);
            if (localError !== null) setLocalError(null);
            onClearError();
          }}
        />
      </FormField>

      {error !== null ? (
        <Alert variant="error" title="Could not reject the candidate">
          {error}
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}

export function NoShowDialog({
  candidateName,
  loading,
  error,
  onClose,
  onConfirm,
}: {
  candidateName: string;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open
      title={`Report no-show for ${candidateName}?`}
      description="Only report a no-show when the candidate did not attend the scheduled interview."
      confirmLabel="Report no-show"
      tone="danger"
      loading={loading}
      onCancel={onClose}
      onConfirm={onConfirm}
    >
      <p>
        This marks the candidate as rejected for this requirement and records the interview as a
        no-show. This cannot be undone from the pipeline.
      </p>
      {error !== null ? (
        <Alert variant="error" title="Could not report the no-show">
          {error}
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}

export function FinalSelectDialog({
  candidateName,
  loading,
  error,
  onClose,
  onConfirm,
}: {
  candidateName: string;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open
      title={`Final select ${candidateName}?`}
      description="Confirm this candidate is your final choice for the requirement."
      confirmLabel="Final select"
      loading={loading}
      onCancel={onClose}
      onConfirm={onConfirm}
    >
      <p>
        The candidate moves to <span className="font-semibold text-ink">Final selected</span>. Mark
        them joined once they join.
      </p>
      {error !== null ? (
        <Alert variant="error" title="Could not final select the candidate">
          {error}
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}

interface ScheduleErrors {
  date?: string;
  time?: string;
}

export function ScheduleInterviewDialog({
  candidateName,
  loading,
  error,
  fieldErrors,
  onClearError,
  onClose,
  onConfirm,
}: FormDialogProps & {
  candidateName: string;
  onConfirm: (values: ScheduleInterviewValues) => void;
}) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [mode, setMode] = useState<'online' | 'offline'>('online');
  const [notes, setNotes] = useState('');
  const [localErrors, setLocalErrors] = useState<ScheduleErrors>({});
  const dateRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const dateError = localErrors.date ?? fieldErrors.scheduled_at;
  const timeError = localErrors.time ?? fieldErrors.scheduled_at;
  const hasLocalErrors = Object.keys(localErrors).length > 0;

  function handleSubmit(): void {
    if (loading) return;

    const nextErrors: ScheduleErrors = {};
    if (date === '') nextErrors.date = 'Choose the interview date.';
    if (time === '') nextErrors.time = 'Choose the interview time.';

    const scheduledAt =
      nextErrors.date === undefined && nextErrors.time === undefined
        ? indiaDateTimeToIso(date, time)
        : null;

    if (nextErrors.date === undefined && nextErrors.time === undefined && scheduledAt === null) {
      nextErrors.time = 'Choose a valid interview date and time.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setLocalErrors(nextErrors);
      if (nextErrors.date !== undefined) {
        dateRef.current?.focus();
      } else {
        timeRef.current?.focus();
      }
      return;
    }

    if (scheduledAt === null) return;
    setLocalErrors({});
    onConfirm({
      scheduledAt,
      mode,
      notes: notes.trim() === '' ? undefined : notes.trim(),
    });
  }

  return (
    <FilterSheet
      open
      title="Schedule interview"
      description={`Set the interview date, time and mode for ${candidateName}.`}
      submitLabel="Schedule interview"
      resetLabel="Cancel"
      closeLabel="Close schedule interview dialog"
      submitLoading={loading}
      onClose={onClose}
      onReset={onClose}
      onSubmit={handleSubmit}
    >
      <div className="space-y-5">
        {hasLocalErrors ? (
          <Alert variant="error" title="Check the highlighted fields">
            Enter a valid date and time before scheduling.
          </Alert>
        ) : null}

        {error !== null ? (
          <Alert variant="error" title="Could not schedule the interview">
            {error}
          </Alert>
        ) : null}

        <FormField id={`${baseId}-date`} label="Date" required error={dateError}>
          <Input
            ref={dateRef}
            type="date"
            value={date}
            disabled={loading}
            onChange={(event) => {
              setDate(event.target.value);
              setLocalErrors({});
              onClearError();
            }}
          />
        </FormField>

        <FormField id={`${baseId}-time`} label="Time" required error={timeError}>
          <Input
            ref={timeRef}
            type="time"
            value={time}
            disabled={loading}
            onChange={(event) => {
              setTime(event.target.value);
              setLocalErrors({});
              onClearError();
            }}
          />
        </FormField>

        <FormField id={`${baseId}-mode`} label="Mode" required error={fieldErrors.mode}>
          <Select
            value={mode}
            disabled={loading}
            onChange={(event: ChangeEvent<HTMLSelectElement>) => {
              setMode(event.target.value === 'offline' ? 'offline' : 'online');
              onClearError();
            }}
          >
            <option value="online">Online</option>
            <option value="offline">In person</option>
          </Select>
        </FormField>

        <FormField
          id={`${baseId}-notes`}
          label="Notes"
          optional
          error={fieldErrors.notes}
          hint="Shared with the teacher along with the interview details."
        >
          <Textarea
            rows={3}
            value={notes}
            placeholder="Add any preparation details for the teacher."
            disabled={loading}
            onChange={(event) => {
              setNotes(event.target.value);
              onClearError();
            }}
          />
        </FormField>
      </div>
    </FilterSheet>
  );
}

interface InterviewResultErrors {
  result?: string;
}

export function InterviewResultDialog({
  candidateName,
  loading,
  error,
  fieldErrors,
  onClearError,
  onClose,
  onConfirm,
}: FormDialogProps & {
  candidateName: string;
  onConfirm: (values: InterviewResultValues) => void;
}) {
  const [result, setResult] = useState<'' | 'selected' | 'rejected'>('');
  const [feedback, setFeedback] = useState('');
  const [localErrors, setLocalErrors] = useState<InterviewResultErrors>({});
  const firstRadioRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const resultError = localErrors.result ?? fieldErrors.result;
  const resultErrorId = `${baseId}-result-error`;
  const hasLocalErrors = Object.keys(localErrors).length > 0;

  function handleSubmit(): void {
    if (loading) return;

    if (result === '') {
      setLocalErrors({ result: 'Choose an interview outcome.' });
      firstRadioRef.current?.focus();
      return;
    }

    setLocalErrors({});
    onConfirm({
      result,
      feedback: feedback.trim() === '' ? undefined : feedback.trim(),
    });
  }

  return (
    <FilterSheet
      open
      title="Record interview result"
      description={`Choose the outcome for ${candidateName}'s interview.`}
      submitLabel="Record result"
      resetLabel="Cancel"
      closeLabel="Close interview result dialog"
      submitLoading={loading}
      onClose={onClose}
      onReset={onClose}
      onSubmit={handleSubmit}
    >
      <div className="space-y-5">
        {hasLocalErrors ? (
          <Alert variant="error" title="Check the highlighted fields">
            Choose an interview outcome before recording the result.
          </Alert>
        ) : null}

        {error !== null ? (
          <Alert variant="error" title="Could not record the interview result">
            {error}
          </Alert>
        ) : null}

        <fieldset
          aria-describedby={resultError !== undefined ? resultErrorId : undefined}
          className="space-y-2"
        >
          <legend className="flex w-full items-baseline justify-between gap-3 text-sm font-semibold text-ink">
            <span>Outcome</span>
            <span className="text-xs font-normal text-ink-muted">Required</span>
          </legend>

          <div className="grid gap-2 sm:grid-cols-2">
            <label
              className={cn(
                'flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors',
                result === 'selected'
                  ? 'border-primary bg-primary-soft'
                  : 'border-line-strong bg-surface hover:bg-subtle',
                loading && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                ref={firstRadioRef}
                aria-describedby={resultError !== undefined ? resultErrorId : undefined}
                aria-invalid={resultError !== undefined ? true : undefined}
                checked={result === 'selected'}
                className="mt-0.5 size-4 shrink-0 accent-primary"
                disabled={loading}
                name={`${baseId}-result`}
                type="radio"
                value="selected"
                onChange={() => {
                  setResult('selected');
                  setLocalErrors({});
                  onClearError();
                }}
              />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">
                  Selected for final consideration
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-secondary">
                  Moves the candidate to interview completed.
                </span>
              </span>
            </label>

            <label
              className={cn(
                'flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors',
                result === 'rejected'
                  ? 'border-primary bg-primary-soft'
                  : 'border-line-strong bg-surface hover:bg-subtle',
                loading && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                aria-describedby={resultError !== undefined ? resultErrorId : undefined}
                aria-invalid={resultError !== undefined ? true : undefined}
                checked={result === 'rejected'}
                className="mt-0.5 size-4 shrink-0 accent-primary"
                disabled={loading}
                name={`${baseId}-result`}
                type="radio"
                value="rejected"
                onChange={() => {
                  setResult('rejected');
                  setLocalErrors({});
                  onClearError();
                }}
              />
              <span className="min-w-0">
                <span className="block font-semibold text-ink">Rejected</span>
                <span className="mt-0.5 block text-xs leading-5 text-ink-secondary">
                  Rejects the candidate for this requirement.
                </span>
              </span>
            </label>
          </div>

          {resultError !== undefined ? (
            <p id={resultErrorId} className="text-sm text-danger">
              {resultError}
            </p>
          ) : null}
        </fieldset>

        <FormField
          id={`${baseId}-feedback`}
          label="Interview feedback"
          optional
          error={fieldErrors.feedback}
          hint="Saved with the interview result."
        >
          <Textarea
            rows={4}
            value={feedback}
            placeholder="Add feedback from the interview."
            disabled={loading}
            onChange={(event) => {
              setFeedback(event.target.value);
              onClearError();
            }}
          />
        </FormField>
      </div>
    </FilterSheet>
  );
}

interface MarkJoinedErrors {
  joinedOn?: string;
  salaryConfirmed?: string;
  salaryAmount?: string;
}

export function MarkJoinedDialog({
  candidateName,
  loading,
  error,
  fieldErrors,
  onClearError,
  onClose,
  onConfirm,
}: FormDialogProps & {
  candidateName: string;
  onConfirm: (values: MarkJoinedValues) => void;
}) {
  const [joinedOn, setJoinedOn] = useState('');
  const [salaryConfirmed, setSalaryConfirmed] = useState(false);
  const [salaryAmount, setSalaryAmount] = useState('');
  const [localErrors, setLocalErrors] = useState<MarkJoinedErrors>({});
  const dateRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const joinedOnError = localErrors.joinedOn ?? fieldErrors.joined_on;
  const salaryConfirmedError = localErrors.salaryConfirmed ?? fieldErrors.salary_confirmed;
  const salaryAmountError = localErrors.salaryAmount ?? fieldErrors.salary_amount;
  const hasLocalErrors = Object.keys(localErrors).length > 0;

  function handleSubmit(): void {
    if (loading) return;

    const nextErrors: MarkJoinedErrors = {};
    const trimmedAmount = salaryAmount.trim();
    const amount = Number(trimmedAmount);

    if (!isIsoDateInput(joinedOn)) {
      nextErrors.joinedOn = 'Choose the joining date.';
    }

    if (!salaryConfirmed) {
      nextErrors.salaryConfirmed = 'Confirm the salary before marking joined.';
    }

    if (trimmedAmount === '' || !Number.isFinite(amount) || amount <= 0) {
      nextErrors.salaryAmount = 'Enter a first-month gross salary greater than 0.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setLocalErrors(nextErrors);
      if (nextErrors.joinedOn !== undefined) {
        dateRef.current?.focus();
      } else if (nextErrors.salaryAmount !== undefined) {
        amountRef.current?.focus();
      } else {
        confirmRef.current?.focus();
      }
      return;
    }

    setLocalErrors({});
    onConfirm({ joinedOn, salaryConfirmed: true, salaryAmount: amount });
  }

  return (
    <FilterSheet
      open
      title="Mark joined"
      description={`Confirm ${candidateName}'s joining details for this requirement.`}
      submitLabel="Mark joined"
      resetLabel="Cancel"
      closeLabel="Close mark joined dialog"
      submitLoading={loading}
      onClose={onClose}
      onReset={onClose}
      onSubmit={handleSubmit}
    >
      <div className="space-y-5">
        {hasLocalErrors ? (
          <Alert variant="error" title="Check the highlighted fields">
            Complete the joining date, salary confirmation and salary amount.
          </Alert>
        ) : null}

        {error !== null ? (
          <Alert variant="error" title="Could not mark the candidate joined">
            {error}
          </Alert>
        ) : null}

        <FormField id={`${baseId}-joined-on`} label="Joining date" required error={joinedOnError}>
          <Input
            ref={dateRef}
            type="date"
            value={joinedOn}
            disabled={loading}
            onChange={(event) => {
              setJoinedOn(event.target.value);
              setLocalErrors({});
              onClearError();
            }}
          />
        </FormField>

        <div className="space-y-1.5">
          <label
            className={cn(
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors',
              salaryConfirmedError !== undefined
                ? 'border-danger bg-danger-soft/40'
                : 'border-line-strong bg-surface hover:bg-subtle',
              loading && 'cursor-not-allowed opacity-60',
            )}
          >
            <input
              ref={confirmRef}
              id={`${baseId}-salary-confirmed`}
              aria-describedby={
                salaryConfirmedError !== undefined ? `${baseId}-salary-confirmed-error` : undefined
              }
              aria-invalid={salaryConfirmedError !== undefined ? true : undefined}
              checked={salaryConfirmed}
              className="mt-0.5 size-4 shrink-0 accent-primary"
              disabled={loading}
              type="checkbox"
              onChange={(event) => {
                setSalaryConfirmed(event.target.checked);
                setLocalErrors({});
                onClearError();
              }}
            />
            <span className="min-w-0">
              <span className="block font-semibold text-ink">
                I confirm the salary amount is correct
              </span>
              <span className="mt-0.5 block text-xs leading-5 text-ink-secondary">
                Required before marking this candidate joined.
              </span>
            </span>
          </label>
          {salaryConfirmedError !== undefined ? (
            <p id={`${baseId}-salary-confirmed-error`} className="text-sm text-danger">
              {salaryConfirmedError}
            </p>
          ) : null}
        </div>

        <FormField
          id={`${baseId}-salary-amount`}
          label="First-month gross salary (INR)"
          required
          error={salaryAmountError}
          hint="Enter the first-month gross salary in rupees."
        >
          <Input
            ref={amountRef}
            type="number"
            inputMode="decimal"
            step="0.01"
            placeholder="e.g. 45000"
            value={salaryAmount}
            disabled={loading}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setSalaryAmount(event.target.value);
              setLocalErrors({});
              onClearError();
            }}
          />
        </FormField>

        <div className="rounded-control border border-line bg-subtle/70 p-3 text-sm leading-6 text-ink-secondary">
          Marking joined completes this hiring stage. The admin team handles the remaining steps.
        </div>
      </div>
    </FilterSheet>
  );
}
