'use client';

import type {
  AdminRole,
  AdminTeamListQuery,
  AdminTeamMember,
  AdminTeamMemberCreateRequest,
  AdminTeamMemberUpdateRequest,
  AdminMemberStatus,
} from '@rbm/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Suspense, useState } from 'react';

import { AdminFormDialog } from '@/components/admin/admin-form-dialog';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FilterPanel } from '@/components/ui/filter-panel';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useSnackbar } from '@/components/ui/snackbar';
import { ApiError, api, fieldErrors } from '@/lib/api-client';

const mobilePattern = /^[6-9]\d{9}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatDateTime(value: string | null): string {
  return value === null ? '—' : dateFormatter.format(new Date(value));
}

function statusTone(status: AdminMemberStatus): string {
  if (status === 'active') {
    return 'bg-success-soft text-success';
  }
  if (status === 'invited') {
    return 'bg-info-soft text-info';
  }
  if (status === 'suspended') {
    return 'bg-warning-soft text-warning';
  }
  return 'bg-danger-soft text-danger';
}

function statusLabel(status: AdminMemberStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function generateTemporaryPassword(): string {
  const groups = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnopqrstuvwxyz',
    '23456789',
    '!@#$%^&*-_=+',
  ];
  const all = groups.join('');
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);

  const characters = Array.from(bytes, (byte, index) => {
    const requiredPool = index < groups.length ? groups[index] : undefined;
    const pool = requiredPool ?? all;
    return pool.charAt(byte % pool.length);
  });

  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = (bytes[index] ?? 0) % (index + 1);
    const current = characters[index] ?? '';
    const swap = characters[swapIndex] ?? '';
    characters[index] = swap;
    characters[swapIndex] = current;
  }

  return characters.join('');
}

function validatePassword(value: string): string | undefined {
  if (value.length === 0) {
    return 'Enter a temporary password.';
  }
  if (value.length < 8) {
    return 'Temporary password must be at least 8 characters.';
  }
  if (value.length > 128) {
    return 'Temporary password must be 128 characters or fewer.';
  }
  return undefined;
}

function assignableRoles(roles: AdminRole[], isOwner: boolean): AdminRole[] {
  return roles.filter(
    (role) => !role.is_archived && (role.builtin_key !== 'owner' || isOwner),
  );
}

function roleOptions(roles: AdminRole[], placeholder: string) {
  return [
    { value: '', label: placeholder },
    ...roles.map((role) => ({
      value: role.id,
      label: `${role.name}${role.is_archived ? ' (archived)' : ''}`,
    })),
  ];
}

function CreateMemberDialog({
  open,
  onOpenChange,
  roles,
  isOwner,
  onInviteSent,
  onDirectCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roles: AdminRole[];
  isOwner: boolean;
  onInviteSent: (member: AdminTeamMember) => void;
  onDirectCreated: (member: AdminTeamMember, password: string) => void;
}) {
  const [mode, setMode] = useState<'invite' | 'direct'>('invite');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [roleId, setRoleId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const options = assignableRoles(roles, isOwner);

  function reset(): void {
    setMode('invite');
    setEmail('');
    setFullName('');
    setMobile('');
    setRoleId('');
    setTemporaryPassword('');
    setErrors({});
    setFormError(null);
  }

  function close(): void {
    if (pending) {
      return;
    }
    reset();
    onOpenChange(false);
  }

  async function submit(): Promise<void> {
    if (pending) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (fullName.trim().length === 0) {
      nextErrors.full_name = 'Enter the member’s full name.';
    }
    if (!emailPattern.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!mobilePattern.test(mobile.trim())) {
      nextErrors.mobile = 'Enter a valid 10-digit Indian mobile number.';
    }
    if (roleId === '') {
      nextErrors.admin_role_id = 'Choose a role.';
    }
    if (mode === 'direct') {
      const passwordError = validatePassword(temporaryPassword);
      if (passwordError !== undefined) {
        nextErrors.temporary_password = passwordError;
      }
    }
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    const body: AdminTeamMemberCreateRequest = {
      mode,
      email: email.trim(),
      full_name: fullName.trim(),
      mobile: mobile.trim(),
      admin_role_id: roleId,
      ...(mode === 'direct' ? { temporary_password: temporaryPassword } : {}),
    };

    setPending(true);
    try {
      const result = await api.admin.team.create(body);
      if ('temporary_password' in result) {
        onDirectCreated(result.member, result.temporary_password);
      } else {
        onInviteSent(result.member);
      }
      reset();
      onOpenChange(false);
    } catch (error) {
      const fields = fieldErrors(error);
      setErrors(fields);
      setFormError(
        error instanceof ApiError
          ? error.message
          : 'Could not create the team member. Try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminFormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
      title="Add team member"
      description="Invite someone by email or create an account with a temporary password."
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            loading={pending}
            onClick={() => void submit()}
          >
            {mode === 'invite' ? 'Send invite' : 'Create member'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {formError !== null ? (
          <Alert variant="error" title="Could not add team member">
            {formError}
          </Alert>
        ) : null}

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink">Creation mode</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={mode === 'invite'}
              className={`min-h-11 rounded-control border px-3 py-2 text-left text-sm ${
                mode === 'invite'
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-line-strong bg-surface text-ink-secondary'
              }`}
              onClick={() => {
                setMode('invite');
                setErrors({});
                setFormError(null);
              }}
            >
              <span className="block font-semibold">Invite by email</span>
              <span className="block text-xs">Sends a 7-day invite email.</span>
            </button>
            <button
              type="button"
              aria-pressed={mode === 'direct'}
              className={`min-h-11 rounded-control border px-3 py-2 text-left text-sm ${
                mode === 'direct'
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-line-strong bg-surface text-ink-secondary'
              }`}
              onClick={() => {
                setMode('direct');
                setErrors({});
                setFormError(null);
              }}
            >
              <span className="block font-semibold">Direct temporary password</span>
              <span className="block text-xs">No email; forces change on first sign-in.</span>
            </button>
          </div>
        </fieldset>

        <FormField id="create-full-name" label="Full name" error={errors.full_name} required>
          <Input
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </FormField>

        <FormField
          id="create-email"
          label="Email"
          hint="Email cannot be changed after the member is created."
          error={errors.email}
          required
        >
          <Input
            autoComplete="email"
            inputMode="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>

        <FormField id="create-mobile" label="Mobile number" error={errors.mobile} required>
          <Input
            autoComplete="tel-national"
            inputMode="numeric"
            maxLength={10}
            placeholder="9876543210"
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
          />
        </FormField>

        <FormField id="create-role" label="Role" error={errors.admin_role_id} required>
          <SearchableSelect
            value={roleId}
            onChange={setRoleId}
            options={[
              { value: '', label: 'Choose a role' },
              ...options.map((role) => ({ value: role.id, label: role.name })),
            ]}
            placeholder="Choose a role"
            searchPlaceholder="Search roles"
            emptyMessage="No assignable roles found."
          />
        </FormField>

        {mode === 'direct' ? (
          <FormField
            id="create-temp-password"
            label="Temporary password"
            hint="Share it securely. The member must change it on first sign-in."
            error={errors.temporary_password}
            required
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                autoComplete="new-password"
                className="font-mono"
                value={temporaryPassword}
                onChange={(event) => setTemporaryPassword(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => setTemporaryPassword(generateTemporaryPassword())}
              >
                Generate
              </Button>
            </div>
          </FormField>
        ) : null}
      </form>
    </AdminFormDialog>
  );
}

function EditMemberDialog({
  member,
  onOpenChange,
  roles,
  isOwner,
  onUpdated,
}: {
  member: AdminTeamMember | null;
  onOpenChange: (open: boolean) => void;
  roles: AdminRole[];
  isOwner: boolean;
  onUpdated: (member: AdminTeamMember) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [roleId, setRoleId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  if (member !== null && loadedFor !== member.user_id) {
    setLoadedFor(member.user_id);
    setFullName(member.full_name ?? '');
    setMobile(member.mobile ?? '');
    setRoleId(member.role.id);
    setErrors({});
    setFormError(null);
  }

  const options = assignableRoles(roles, isOwner);

  function close(): void {
    if (pending) {
      return;
    }
    setLoadedFor(null);
    onOpenChange(false);
  }

  async function submit(): Promise<void> {
    if (member === null || pending) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (fullName.trim().length === 0) {
      nextErrors.full_name = 'Enter the member’s full name.';
    }
    if (!mobilePattern.test(mobile.trim())) {
      nextErrors.mobile = 'Enter a valid 10-digit Indian mobile number.';
    }
    if (roleId === '') {
      nextErrors.admin_role_id = 'Choose a role.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(null);
      return;
    }

    const body: AdminTeamMemberUpdateRequest = {
      ...(fullName.trim() !== (member.full_name ?? '') ? { full_name: fullName.trim() } : {}),
      ...(mobile.trim() !== (member.mobile ?? '') ? { mobile: mobile.trim() } : {}),
      ...(roleId !== member.role.id ? { admin_role_id: roleId } : {}),
    };
    if (Object.keys(body).length === 0) {
      onOpenChange(false);
      return;
    }

    setPending(true);
    setFormError(null);
    try {
      const updated = await api.admin.team.update(member.user_id, body);
      onUpdated(updated);
      setLoadedFor(null);
      onOpenChange(false);
    } catch (error) {
      setErrors(fieldErrors(error));
      setFormError(
        error instanceof ApiError ? error.message : 'Could not update the team member.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminFormDialog
      open={member !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
      title="Edit team member"
      description={member?.email}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            loading={pending}
            onClick={() => void submit()}
          >
            Save changes
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {formError !== null ? (
          <Alert variant="error" title="Could not update team member">
            {formError}
          </Alert>
        ) : null}

        <FormField id="edit-full-name" label="Full name" error={errors.full_name} required>
          <Input
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
          />
        </FormField>

        <div className="space-y-1.5">
          <p className="text-sm font-medium text-ink">Email</p>
          <p className="rounded-control border border-line bg-subtle px-3 py-2.5 text-sm text-ink-secondary">
            {member?.email}
          </p>
          <p className="text-xs text-ink-muted">Email cannot be changed after creation.</p>
        </div>

        <FormField id="edit-mobile" label="Mobile number" error={errors.mobile} required>
          <Input
            autoComplete="tel-national"
            inputMode="numeric"
            maxLength={10}
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
          />
        </FormField>

        <FormField
          id="edit-role"
          label="Role"
          hint="Changing the role signs the member out of all sessions."
          error={errors.admin_role_id}
          required
        >
          <SearchableSelect
            value={roleId}
            onChange={setRoleId}
            options={options.map((role) => ({ value: role.id, label: role.name }))}
            placeholder="Choose a role"
            searchPlaceholder="Search roles"
            emptyMessage="No assignable roles found."
          />
        </FormField>
      </form>
    </AdminFormDialog>
  );
}

function ResetPasswordDialog({
  member,
  onOpenChange,
  onReset,
}: {
  member: AdminTeamMember | null;
  onOpenChange: (open: boolean) => void;
  onReset: (member: AdminTeamMember) => void;
}) {
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (member !== null && loadedFor !== member.user_id) {
    setLoadedFor(member.user_id);
    setTemporaryPassword('');
    setError(undefined);
    setFormError(null);
  }

  function close(): void {
    if (pending) {
      return;
    }
    setLoadedFor(null);
    onOpenChange(false);
  }

  async function submit(): Promise<void> {
    if (member === null || pending) {
      return;
    }
    const passwordError = validatePassword(temporaryPassword);
    if (passwordError !== undefined) {
      setError(passwordError);
      return;
    }

    setPending(true);
    setFormError(null);
    try {
      await api.admin.team.resetPassword(member.user_id, {
        temporary_password: temporaryPassword,
      });
      onReset(member);
      setLoadedFor(null);
      onOpenChange(false);
    } catch (failure) {
      setError(fieldErrors(failure).temporary_password);
      setFormError(
        failure instanceof ApiError ? failure.message : 'Could not reset the password.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminFormDialog
      open={member !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
      title="Reset temporary password"
      description={
        member === null
          ? undefined
          : `Set a temporary password for ${member.email}. Their sessions will be revoked and they must change it on next sign-in.`
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            loading={pending}
            onClick={() => void submit()}
          >
            Reset password
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {formError !== null ? (
          <Alert variant="error" title="Could not reset password">
            {formError}
          </Alert>
        ) : null}
        <FormField
          id="reset-temp-password"
          label="Temporary password"
          error={error}
          hint="At least 8 characters. Share it securely."
          required
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              autoComplete="new-password"
              className="font-mono"
              value={temporaryPassword}
              onChange={(event) => setTemporaryPassword(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0"
              onClick={() => setTemporaryPassword(generateTemporaryPassword())}
            >
              Generate
            </Button>
          </div>
        </FormField>
      </form>
    </AdminFormDialog>
  );
}

function RevokeMemberDialog({
  member,
  onOpenChange,
  roles,
  isOwner,
  onRevoked,
}: {
  member: AdminTeamMember | null;
  onOpenChange: (open: boolean) => void;
  roles: AdminRole[];
  isOwner: boolean;
  onRevoked: (member: AdminTeamMember) => void;
}) {
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [roleId, setRoleId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (member !== null && loadedFor !== member.user_id) {
    setLoadedFor(member.user_id);
    setRoleId(member.role.id);
    setTemporaryPassword('');
    setErrors({});
    setFormError(null);
  }

  const options = assignableRoles(roles, isOwner);

  function close(): void {
    if (pending) {
      return;
    }
    setLoadedFor(null);
    onOpenChange(false);
  }

  async function submit(): Promise<void> {
    if (member === null || pending) {
      return;
    }
    const nextErrors: Record<string, string> = {};
    if (roleId === '') {
      nextErrors.admin_role_id = 'Choose a role.';
    }
    const passwordError = validatePassword(temporaryPassword);
    if (passwordError !== undefined) {
      nextErrors.temporary_password = passwordError;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(null);
      return;
    }

    setPending(true);
    setFormError(null);
    try {
      const updated = await api.admin.team.revoke(member.user_id, {
        admin_role_id: roleId,
        temporary_password: temporaryPassword,
      });
      onRevoked(updated);
      setLoadedFor(null);
      onOpenChange(false);
    } catch (failure) {
      setErrors(fieldErrors(failure));
      setFormError(
        failure instanceof ApiError ? failure.message : 'Could not revoke access.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminFormDialog
      open={member !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
      title="Revoke access"
      description={member === null ? undefined : `Revoke admin access for ${member.email}.`}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            onClick={close}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            className="min-h-11 w-full sm:w-auto"
            loading={pending}
            onClick={() => void submit()}
          >
            Revoke access
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Alert variant="warning" title="This immediately signs the member out">
          Revoked members lose access until reactivated. Reactivation uses the role and
          temporary password set here and still requires a password change.
        </Alert>

        {formError !== null ? (
          <Alert variant="error" title="Could not revoke access">
            {formError}
          </Alert>
        ) : null}

        <FormField id="revoke-role" label="Role on reactivation" error={errors.admin_role_id} required>
          <SearchableSelect
            value={roleId}
            onChange={setRoleId}
            options={options.map((role) => ({ value: role.id, label: role.name }))}
            placeholder="Choose a role"
            searchPlaceholder="Search roles"
            emptyMessage="No assignable roles found."
          />
        </FormField>

        <FormField
          id="revoke-temp-password"
          label="Temporary password"
          hint="At least 8 characters. Share it securely if the member is reactivated."
          error={errors.temporary_password}
          required
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              autoComplete="new-password"
              className="font-mono"
              value={temporaryPassword}
              onChange={(event) => setTemporaryPassword(event.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11 shrink-0"
              onClick={() => setTemporaryPassword(generateTemporaryPassword())}
            >
              Generate
            </Button>
          </div>
        </FormField>
      </form>
    </AdminFormDialog>
  );
}

function DirectPasswordDialog({
  secret,
  onClose,
}: {
  secret: { email: string; password: string } | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <AdminFormDialog
      open={secret !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false);
          onClose();
        }
      }}
      title="Team member created"
      description="Share this temporary password securely. It is shown only once."
      footer={
        <Button
          type="button"
          className="min-h-11 w-full sm:w-auto"
          onClick={() => {
            setCopied(false);
            onClose();
          }}
        >
          Done
        </Button>
      }
    >
      {secret === null ? null : (
        <div className="space-y-4">
          <Alert variant="success" title="Account is active">
            {secret.email} must change this temporary password on first sign-in.
          </Alert>
          <div className="rounded-card border border-line bg-subtle p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Temporary password
            </p>
            <p className="mt-1 break-all font-mono text-base font-semibold text-ink">
              {secret.password}
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={() => {
                void navigator.clipboard
                  .writeText(secret.password)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false));
              }}
            >
              {copied ? 'Copied' : 'Copy password'}
            </Button>
          </div>
        </div>
      )}
    </AdminFormDialog>
  );
}

function AdminTeamContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const isOwner = user?.admin?.is_owner === true;
  const currentUserId = user?.user_id;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [editMember, setEditMember] = useState<AdminTeamMember | null>(null);
  const [resetMember, setResetMember] = useState<AdminTeamMember | null>(null);
  const [revokeMember, setRevokeMember] = useState<AdminTeamMember | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'suspend' | 'reactivate' | 'cancelInvite';
    member: AdminTeamMember;
  } | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [directSecret, setDirectSecret] = useState<{
    email: string;
    password: string;
  } | null>(null);

  const query: AdminTeamListQuery = {
    ...(search.trim() === '' ? {} : { q: search.trim() }),
    ...(status === '' ? {} : { status: status as AdminMemberStatus }),
    ...(roleFilter === '' ? {} : { role_id: roleFilter }),
    page,
    limit: 25,
  };

  const teamQuery = useQuery({
    queryKey: ['admin', 'team', query],
    queryFn: () => api.admin.team.list(query),
  });
  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: api.admin.roles.list,
  });

  const items = teamQuery.data?.items ?? [];
  const pagination = teamQuery.data?.pagination;
  const roles = rolesQuery.data?.items ?? [];
  const rolesById = new Map(roles.map((role) => [role.id, role]));
  const filterCount = [search, status, roleFilter].filter((value) => value !== '').length;

  function refreshData(): void {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'team'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'roles'] });
  }

  function clearFilters(): void {
    setSearch('');
    setStatus('');
    setRoleFilter('');
    setPage(1);
  }

  function canManage(member: AdminTeamMember): boolean {
    if (member.user_id === currentUserId) {
      return false;
    }
    if (member.role.builtin_key === 'owner' && !isOwner) {
      return false;
    }
    return true;
  }

  async function resendInvite(member: AdminTeamMember): Promise<void> {
    if (resendingId !== null) {
      return;
    }
    setResendingId(member.user_id);
    try {
      await api.admin.team.resendInvite(member.user_id);
      snackbar.success('Invite sent', `A fresh invite was sent to ${member.email}.`);
      refreshData();
    } catch (error) {
      snackbar.error(
        'Could not resend invite',
        error instanceof ApiError ? error.message : 'Try again.',
      );
    } finally {
      setResendingId(null);
    }
  }

  async function runConfirmAction(): Promise<void> {
    if (confirmAction === null || actionPending) {
      return;
    }
    const { kind, member } = confirmAction;
    setActionPending(true);
    setActionError(null);
    try {
      if (kind === 'suspend') {
        await api.admin.team.suspend(member.user_id);
        snackbar.success('Member suspended', `${member.email} can no longer sign in.`);
      } else if (kind === 'reactivate') {
        await api.admin.team.reactivate(member.user_id);
        snackbar.success('Member reactivated', `${member.email} can sign in again.`);
      } else {
        await api.admin.team.cancelInvite(member.user_id);
        snackbar.success('Invite cancelled', `${member.email} and ${member.mobile ?? 'their mobile'} are free to use again.`);
      }
      setConfirmAction(null);
      refreshData();
    } catch (error) {
      setActionError(error instanceof ApiError ? error.message : 'Could not complete the action.');
    } finally {
      setActionPending(false);
    }
  }

  function confirmCopy(): {
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'primary' | 'danger';
  } {
    if (confirmAction?.kind === 'suspend') {
      return {
        title: 'Suspend team member?',
        description: `${confirmAction.member.email} will be signed out immediately and cannot sign in until reactivated.`,
        confirmLabel: 'Suspend',
        tone: 'danger',
      };
    }
    if (confirmAction?.kind === 'reactivate') {
      const revoked = confirmAction.member.member_status === 'revoked';
      return {
        title: 'Reactivate team member?',
        description: revoked
          ? `${confirmAction.member.email} will be active again and must change the temporary password set when access was revoked.`
          : `${confirmAction.member.email} will be able to sign in again with their existing password.`,
        confirmLabel: 'Reactivate',
        tone: 'primary',
      };
    }
    return {
      title: 'Cancel pending invite?',
      description: `${confirmAction?.member.email ?? 'This invite'} will be removed and the email and mobile number freed for reuse.`,
      confirmLabel: 'Cancel invite',
      tone: 'danger',
    };
  }

  function actions(member: AdminTeamMember) {
    if (!canManage(member)) {
      return (
        <span className="text-xs text-ink-muted">
          {member.user_id === currentUserId
            ? 'This is you'
            : 'Managed by an Owner'}
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-2">
        {member.member_status === 'invited' ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              loading={resendingId === member.user_id}
              disabled={resendingId !== null}
              onClick={() => void resendInvite(member)}
            >
              Resend invite
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setActionError(null);
                setConfirmAction({ kind: 'cancelInvite', member });
              }}
            >
              Cancel invite
            </Button>
          </>
        ) : null}

        {member.member_status === 'active' ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setEditMember(member)}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setResetMember(member)}
            >
              Reset password
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setActionError(null);
                setConfirmAction({ kind: 'suspend', member });
              }}
            >
              Suspend
            </Button>
          </>
        ) : null}

        {member.member_status === 'suspended' ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setEditMember(member)}
            >
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setResetMember(member)}
            >
              Reset password
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => {
                setActionError(null);
                setConfirmAction({ kind: 'reactivate', member });
              }}
            >
              Reactivate
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setRevokeMember(member)}
            >
              Revoke
            </Button>
          </>
        ) : null}

        {member.member_status === 'revoked' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={() => {
              setActionError(null);
              setConfirmAction({ kind: 'reactivate', member });
            }}
          >
            Reactivate
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
              Team &amp; Access
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
              Members
            </h1>
            <p className="max-w-3xl text-base leading-7 text-ink-secondary">
              Invite or create admin team members, manage their roles and control access.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
              href="/admin/team/roles"
            >
              Roles &amp; permissions
            </Link>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => setCreateOpen(true)}
            >
              Add team member
            </Button>
          </div>
        </header>

        {rolesQuery.isError ? (
          <Alert variant="error" title="Could not load roles">
            Role filters and assignments are unavailable. Refresh the page and try again.
          </Alert>
        ) : null}

        <FilterPanel activeCount={filterCount} onClear={clearFilters}>
          <FormField id="team-filter-search" label="Search">
            <Input
              value={search}
              placeholder="Name, email or mobile"
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
            />
          </FormField>
          <FormField id="team-filter-status" label="Status">
            <SearchableSelect
              value={status}
              onChange={(value) => {
                setStatus(value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'Any status' },
                { value: 'invited', label: 'Invited' },
                { value: 'active', label: 'Active' },
                { value: 'suspended', label: 'Suspended' },
                { value: 'revoked', label: 'Revoked' },
              ]}
              placeholder="Any status"
              searchPlaceholder="Search statuses"
              emptyMessage="No statuses found."
            />
          </FormField>
          <FormField id="team-filter-role" label="Role">
            <SearchableSelect
              value={roleFilter}
              onChange={(value) => {
                setRoleFilter(value);
                setPage(1);
              }}
              options={roleOptions(roles, 'All roles')}
              placeholder="All roles"
              searchPlaceholder="Search roles"
              emptyMessage="No roles found."
            />
          </FormField>
        </FilterPanel>

        {teamQuery.isLoading ? <PageLoader label="Loading team members" /> : null}

        {teamQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load team members">
              {teamQuery.error instanceof ApiError
                ? teamQuery.error.message
                : 'Refresh the page and try again.'}
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void teamQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {teamQuery.isSuccess && items.length === 0 ? (
          <Alert variant="info" title="No team members found">
            {filterCount > 0
              ? 'Try different filters or clear them.'
              : 'Add the first admin team member to get started.'}
          </Alert>
        ) : null}

        {items.length > 0 ? (
          <>
            <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
              <table className="min-w-full divide-y divide-line text-left text-sm">
                <thead className="bg-subtle text-xs uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Mobile</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Profile</th>
                    <th className="px-4 py-3">Invite / last sign-in</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {items.map((member) => {
                    const role = rolesById.get(member.role.id);
                    return (
                      <tr key={member.user_id} className="align-top">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">
                            {member.full_name ?? 'Name not set'}
                          </p>
                          <p className="text-xs text-ink-muted">{member.email}</p>
                          {member.user_id === currentUserId ? (
                            <span className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                              You
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          <p>{member.mobile ?? 'Not set'}</p>
                          {member.mobile !== null ? (
                            <p className="text-xs text-ink-muted">
                              {member.whatsapp_verified ? 'WhatsApp verified' : 'WhatsApp not verified'}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          <p className="font-medium text-ink">{member.role.name}</p>
                          {role?.builtin_key !== null && role?.builtin_key !== undefined ? (
                            <p className="text-xs text-ink-muted">Built-in</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(member.member_status)}`}
                          >
                            {statusLabel(member.member_status)}
                          </span>
                          {member.must_change_password ? (
                            <p className="mt-1 text-xs text-ink-muted">Must change password</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {member.profile_complete ? 'Complete' : 'Missing details'}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-secondary">
                          {member.member_status === 'invited' ? (
                            <p>
                              Invite expires{' '}
                              {formatDateTime(member.invite_expires_at)}
                              {member.invite_expires_at !== null &&
                              new Date(member.invite_expires_at).getTime() < Date.now() ? (
                                <span className="block font-semibold text-danger">Expired</span>
                              ) : null}
                            </p>
                          ) : (
                            <p>Last sign-in: {formatDateTime(member.last_login_at)}</p>
                          )}
                          <p className="mt-1 text-ink-muted">
                            Added {formatDateTime(member.created_at)}
                          </p>
                        </td>
                        <td className="px-4 py-3">{actions(member)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 lg:hidden">
              {items.map((member) => (
                <Card key={member.user_id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-ink">
                          {member.full_name ?? 'Name not set'}
                        </p>
                        <p className="break-all text-sm text-ink-muted">{member.email}</p>
                        {member.user_id === currentUserId ? (
                          <span className="mt-1 inline-flex rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            You
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(member.member_status)}`}
                      >
                        {statusLabel(member.member_status)}
                      </span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div>
                        <dt className="text-xs text-ink-muted">Role</dt>
                        <dd className="font-medium text-ink">{member.role.name}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">Mobile</dt>
                        <dd className="text-ink-secondary">{member.mobile ?? 'Not set'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">Profile</dt>
                        <dd className="text-ink-secondary">
                          {member.profile_complete ? 'Complete' : 'Missing details'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-muted">
                          {member.member_status === 'invited' ? 'Invite expires' : 'Last sign-in'}
                        </dt>
                        <dd className="text-ink-secondary">
                          {member.member_status === 'invited'
                            ? formatDateTime(member.invite_expires_at)
                            : formatDateTime(member.last_login_at)}
                        </dd>
                      </div>
                    </dl>
                    {member.member_status === 'invited' &&
                    member.invite_expires_at !== null &&
                    new Date(member.invite_expires_at).getTime() < Date.now() ? (
                      <p className="text-sm font-semibold text-danger">Invite expired</p>
                    ) : null}
                    {member.must_change_password ? (
                      <p className="text-xs text-ink-muted">Must change password on next sign-in</p>
                    ) : null}
                    <div className="pt-1">{actions(member)}</div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        ) : null}

        {pagination !== undefined && pagination.total_pages > 1 ? (
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <span className="text-sm text-ink-secondary">
              Page {pagination.page} of {pagination.total_pages}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page >= pagination.total_pages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>

      <CreateMemberDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        roles={roles}
        isOwner={isOwner}
        onInviteSent={(member) => {
          snackbar.success('Invite sent', `An invite email was sent to ${member.email}.`);
          refreshData();
        }}
        onDirectCreated={(member, password) => {
          setDirectSecret({ email: member.email, password });
          refreshData();
        }}
      />

      <EditMemberDialog
        member={editMember}
        onOpenChange={(open) => {
          if (!open) {
            setEditMember(null);
          }
        }}
        roles={roles}
        isOwner={isOwner}
        onUpdated={(member) => {
          snackbar.success('Team member updated', `${member.email} was updated.`);
          refreshData();
        }}
      />

      <ResetPasswordDialog
        member={resetMember}
        onOpenChange={(open) => {
          if (!open) {
            setResetMember(null);
          }
        }}
        onReset={(member) => {
          snackbar.success('Password reset', `${member.email} must change it on next sign-in.`);
          refreshData();
        }}
      />

      <RevokeMemberDialog
        member={revokeMember}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeMember(null);
          }
        }}
        roles={roles}
        isOwner={isOwner}
        onRevoked={(member) => {
          snackbar.success('Access revoked', `${member.email} was signed out and revoked.`);
          refreshData();
        }}
      />

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmCopy().title}
        description={confirmCopy().description}
        confirmLabel={confirmCopy().confirmLabel}
        tone={confirmCopy().tone}
        loading={actionPending}
        onConfirm={() => void runConfirmAction()}
        onCancel={() => {
          if (!actionPending) {
            setConfirmAction(null);
            setActionError(null);
          }
        }}
      >
        {actionError !== null ? (
          <Alert variant="error" title="Action failed">
            {actionError}
          </Alert>
        ) : undefined}
      </ConfirmDialog>

      <DirectPasswordDialog
        secret={directSecret}
        onClose={() => setDirectSecret(null)}
      />
    </AppShell>
  );
}

export default function AdminTeamPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading team members" />}>
        <AdminTeamContent />
      </Suspense>
    </RoleGuard>
  );
}
