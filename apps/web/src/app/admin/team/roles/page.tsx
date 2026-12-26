'use client';

import type {
  AdminPermissionCatalog,
  AdminRole,
  AdminRoleCreateRequest,
  AdminRoleUpdateRequest,
  AdminPagePermission,
} from '@rbm/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';

import { AdminFormDialog } from '@/components/admin/admin-form-dialog';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageLoader } from '@/components/ui/page-loader';
import { Textarea } from '@/components/ui/textarea';
import { useSnackbar } from '@/components/ui/snackbar';
import { ApiError, api, fieldErrors } from '@/lib/api-client';

const fallbackCatalog: AdminPermissionCatalog = {
  pages: [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'teachers_pending', label: 'Pending teachers' },
    { key: 'teachers', label: 'Teachers' },
    { key: 'onboarding_funnel', label: 'Onboarding funnel' },
    { key: 'schools', label: 'Schools' },
    { key: 'requirements', label: 'Requirements' },
    { key: 'pipeline', label: 'Pipeline' },
    { key: 'commissions', label: 'Commissions' },
    { key: 'invoices', label: 'Invoices' },
    { key: 'master_data', label: 'Master data' },
    { key: 'terms', label: 'Terms' },
    { key: 'templates', label: 'Templates' },
    { key: 'channel_settings', label: 'Channel settings' },
    { key: 'delivery_failures', label: 'Delivery failures' },
    { key: 'email_delivery', label: 'Email delivery' },
    { key: 'admin_notifications', label: 'Admin notifications' },
    { key: 'admin_messages', label: 'Admin messages' },
    { key: 'whatsapp_marketing', label: 'WhatsApp Marketing' },
  ],
  fixed_capabilities: [
    { key: 'team_access', label: 'Team & Access' },
    { key: 'audit_log', label: 'Audit Log' },
  ],
};

function roleTypeLabel(role: AdminRole): string {
  if (role.builtin_key === 'owner') {
    return 'Built-in · Owner';
  }
  if (role.builtin_key === 'admin') {
    return 'Built-in · Admin';
  }
  return 'Custom';
}

function RoleDialog({
  role,
  catalog,
  onOpenChange,
  onCreate,
  onUpdate,
}: {
  role: AdminRole | 'new' | null;
  catalog: AdminPermissionCatalog;
  onOpenChange: (open: boolean) => void;
  onCreate: (body: AdminRoleCreateRequest) => Promise<AdminRole>;
  onUpdate: (roleId: string, body: AdminRoleUpdateRequest) => Promise<AdminRole>;
}) {
  const isNew = role === 'new';
  const current = isNew || role === null ? null : role;
  const isBuiltinAdmin = current?.builtin_key === 'admin';
  const lockIdentity = isBuiltinAdmin === true;

  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [permissions, setPermissions] = useState<AdminPagePermission[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const key = role === null ? null : isNew ? 'new' : role.id;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (role === 'new') {
      setName('');
      setDescription('');
      setPermissions([]);
    } else if (role !== null) {
      setName(role.name);
      setDescription(role.description ?? '');
      setPermissions(role.permissions);
    } else {
      setName('');
      setDescription('');
      setPermissions([]);
    }
    setErrors({});
    setFormError(null);
  }

  function close(): void {
    if (pending) {
      return;
    }
    setLoadedFor(null);
    onOpenChange(false);
  }

  function togglePermission(permission: AdminPagePermission): void {
    setPermissions((currentPermissions) =>
      currentPermissions.includes(permission)
        ? currentPermissions.filter((item) => item !== permission)
        : [...currentPermissions, permission],
    );
  }

  async function submit(): Promise<void> {
    if (role === null || pending) {
      return;
    }

    const nextErrors: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (!lockIdentity) {
      if (trimmedName.length < 2 || trimmedName.length > 80) {
        nextErrors.name = 'Role name must be 2 to 80 characters.';
      }
    }
    if (trimmedDescription.length > 500) {
      nextErrors.description = 'Description must be 500 characters or fewer.';
    }
    if (permissions.length === 0) {
      nextErrors.permissions = 'Choose at least one page permission.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError(null);
      return;
    }

    setPending(true);
    setFormError(null);
    try {
      if (role === 'new') {
        await onCreate({
          name: trimmedName,
          description: trimmedDescription === '' ? null : trimmedDescription,
          permissions,
        });
      } else {
        const changedPermissions =
          permissions.length !== current?.permissions.length ||
          permissions.some((permission) => !current?.permissions.includes(permission));
        const body: AdminRoleUpdateRequest = {
          ...(!lockIdentity && trimmedName !== current?.name ? { name: trimmedName } : {}),
          ...(!lockIdentity && trimmedDescription !== (current?.description ?? '')
            ? { description: trimmedDescription === '' ? null : trimmedDescription }
            : {}),
          ...(changedPermissions ? { permissions } : {}),
        };
        if (Object.keys(body).length === 0) {
          close();
          return;
        }
        await onUpdate(role.id, body);
      }
      setLoadedFor(null);
      onOpenChange(false);
    } catch (error) {
      const fields = fieldErrors(error);
      if (error instanceof ApiError && error.code === 'ROLE_NAME_EXISTS') {
        setErrors({ ...fields, name: error.message });
      } else {
        setErrors(fields);
      }
      setFormError(
        error instanceof ApiError ? error.message : 'Could not save the role. Try again.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminFormDialog
      open={role !== null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
        }
      }}
      title={isNew ? 'New role' : `Edit ${current?.name ?? 'role'}`}
      description={
        isNew
          ? 'Create a custom admin role from page-level permissions.'
          : isBuiltinAdmin
            ? 'Built-in Admin permissions can be edited by an Owner. Its name and description are locked.'
            : 'Update the role name, description and page permissions.'
      }
      wide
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
            {isNew ? 'Create role' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {formError !== null ? (
          <Alert variant="error" title="Could not save role">
            {formError}
          </Alert>
        ) : null}

        {!isNew && !isBuiltinAdmin && current?.is_archived ? (
          <Alert variant="warning" title="Archived role">
            Restore this role before editing its name, description or permissions.
          </Alert>
        ) : null}

        <FormField id="role-name" label="Role name" error={errors.name} required>
          <Input
            disabled={lockIdentity || pending}
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>

        <FormField
          id="role-description"
          label="Description"
          optional
          error={errors.description}
          hint="Up to 500 characters."
        >
          <Textarea
            disabled={lockIdentity || pending}
            maxLength={500}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </FormField>

        {!isNew && current !== null && current.capabilities.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Fixed capabilities</p>
            <div className="flex flex-wrap gap-2">
              {current.capabilities.map((capability) => (
                <span
                  key={capability}
                  className="inline-flex rounded-full border border-primary/20 bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary"
                >
                  {catalog.fixed_capabilities.find((item) => item.key === capability)?.label ??
                    capability}
                  <span className="ml-1 font-normal">(always included)</span>
                </span>
              ))}
            </div>
            <p className="text-xs text-ink-muted">
              These fixed capabilities are not selectable for custom roles.
            </p>
          </div>
        ) : null}

        <fieldset className="space-y-2" disabled={pending}>
          <legend className="text-sm font-semibold text-ink">
            Page permissions <span className="text-xs font-normal text-ink-muted">(Required)</span>
          </legend>
          <p className="text-xs text-ink-muted">
            Choose at least one page. Access to a page includes its permitted actions.
          </p>
          {errors.permissions !== undefined ? (
            <p className="text-sm text-danger" role="alert">
              {errors.permissions}
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            {catalog.pages.map((page) => (
              <label
                key={page.key}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-3 py-2 text-sm text-ink hover:bg-subtle"
              >
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded border-line-strong accent-primary"
                  checked={permissions.includes(page.key)}
                  onChange={() => togglePermission(page.key)}
                />
                <span>{page.label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {!isNew && current !== null ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Role state</p>
            <p className="text-sm text-ink-secondary">
              {roleTypeLabel(current)} · {current.member_count}{' '}
              {current.member_count === 1 ? 'member' : 'members'}
              {current.is_archived ? ' · Archived' : ''}
            </p>
          </div>
        ) : null}
      </form>
    </AdminFormDialog>
  );
}

function AdminRolesContent() {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const snackbar = useSnackbar();
  const [dialogRole, setDialogRole] = useState<AdminRole | 'new' | null>(null);
  const [roleAction, setRoleAction] = useState<{
    kind: 'archive' | 'restore';
    role: AdminRole;
  } | null>(null);
  const [actionPending, setActionPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['admin', 'roles'],
    queryFn: api.admin.roles.list,
  });

  const roles = rolesQuery.data?.items ?? [];
  const catalog =
    rolesQuery.data?.permission_catalog ??
    fallbackCatalog;

  function refreshData(): void {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'roles'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'team'] });
  }

  async function createRole(body: AdminRoleCreateRequest): Promise<AdminRole> {
    const created = await api.admin.roles.create(body);
    snackbar.success('Role created', `${created.name} is ready to assign.`);
    refreshData();
    return created;
  }

  async function updateRole(roleId: string, body: AdminRoleUpdateRequest): Promise<AdminRole> {
    const updated = await api.admin.roles.update(roleId, body);
    snackbar.success('Role updated', `${updated.name} was updated.`);
    if (user?.admin?.role_id === roleId) {
      void refreshUser().catch(() => undefined);
    }
    refreshData();
    return updated;
  }

  async function runRoleAction(): Promise<void> {
    if (roleAction === null || actionPending) {
      return;
    }
    const { kind, role } = roleAction;
    setActionPending(true);
    setActionError(null);
    try {
      if (kind === 'archive') {
        await api.admin.roles.archive(role.id);
        snackbar.success('Role archived', `${role.name} can no longer be assigned.`);
      } else {
        await api.admin.roles.restore(role.id);
        snackbar.success('Role restored', `${role.name} is active again.`);
      }
      setRoleAction(null);
      refreshData();
    } catch (error) {
      setActionError(
        error instanceof ApiError ? error.message : 'Could not update the role state.',
      );
    } finally {
      setActionPending(false);
    }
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
              Roles &amp; permissions
            </h1>
            <p className="max-w-3xl text-base leading-7 text-ink-secondary">
              Control which admin pages each role can open. The Owner role is permanent and built-in
              capabilities are never selectable for custom roles.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <a
              className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
              href="/admin/team"
            >
              Members
            </a>
            <Button
              type="button"
              className="min-h-11"
              disabled={rolesQuery.isLoading}
              onClick={() => setDialogRole('new')}
            >
              New role
            </Button>
          </div>
        </header>

        <Alert variant="info" title="Fixed capabilities">
          Owner and built-in Admin both include Team &amp; Access and Audit Log. Custom roles only
          receive the page permissions selected here.
        </Alert>

        {rolesQuery.isLoading ? <PageLoader label="Loading roles" /> : null}

        {rolesQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="error" title="Could not load roles">
              {rolesQuery.error instanceof ApiError
                ? rolesQuery.error.message
                : 'Refresh the page and try again.'}
            </Alert>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void rolesQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {rolesQuery.isSuccess && roles.length === 0 ? (
          <Alert variant="info" title="No roles found">
            Create a custom role to assign to team members.
          </Alert>
        ) : null}

        {roles.length > 0 ? (
          <div className="grid gap-4 xl:grid-cols-2">
            {roles.map((role) => {
              const archiveBlocked = role.member_count > 0;
              return (
                <Card key={role.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <h2 className="break-words text-lg font-semibold text-ink">{role.name}</h2>
                        <div className="flex flex-wrap gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              role.builtin_key === 'owner'
                                ? 'bg-primary text-ink-inverse'
                                : role.builtin_key === 'admin'
                                  ? 'bg-primary-soft text-primary'
                                  : 'bg-subtle text-ink-secondary'
                            }`}
                          >
                            {roleTypeLabel(role)}
                          </span>
                          {role.is_archived ? (
                            <span className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
                              Archived
                            </span>
                          ) : null}
                          <span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                            {role.member_count} {role.member_count === 1 ? 'member' : 'members'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-sm leading-6 text-ink-secondary">
                      {role.description === null || role.description === ''
                        ? 'No description.'
                        : role.description}
                    </p>

                    {role.capabilities.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                          Fixed capabilities
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {role.capabilities.map((capability) => (
                            <span
                              key={capability}
                              className="rounded-full border border-primary/20 bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary"
                            >
                              {catalog.fixed_capabilities.find((item) => item.key === capability)
                                ?.label ?? capability}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                        Page permissions ({role.permissions.length} of {catalog.pages.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {role.permissions.length === 0 ? (
                          <span className="text-sm text-ink-muted">No page permissions.</span>
                        ) : (
                          role.permissions.map((permission) => (
                            <span
                              key={permission}
                              className="rounded-full bg-subtle px-2.5 py-1 text-xs text-ink-secondary"
                            >
                              {catalog.pages.find((page) => page.key === permission)?.label ??
                                permission}
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    {role.builtin_key === 'owner' ? (
                      <Alert variant="info" title="Owner role is locked">
                        The Owner role always has full access and cannot be edited or archived.
                      </Alert>
                    ) : null}

                    {role.builtin_key === 'admin' && !role.can_edit ? (
                      <Alert variant="info" title="Owner-only editing">
                        Only an Owner can change the built-in Admin role permissions.
                      </Alert>
                    ) : null}

                    <div className="flex flex-wrap gap-2">
                      {role.can_edit ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          onClick={() => setDialogRole(role)}
                        >
                          Edit
                        </Button>
                      ) : null}
                      {role.is_archived ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          onClick={() => {
                            setActionError(null);
                            setRoleAction({ kind: 'restore', role });
                          }}
                        >
                          Restore role
                        </Button>
                      ) : role.can_archive ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={archiveBlocked}
                          title={
                            archiveBlocked
                              ? 'Move every member, including revoked members, to another role first.'
                              : undefined
                          }
                          onClick={() => {
                            setActionError(null);
                            setRoleAction({ kind: 'archive', role });
                          }}
                        >
                          Archive
                        </Button>
                      ) : null}
                    </div>

                    {role.can_archive && archiveBlocked ? (
                      <p className="text-xs text-ink-muted">
                        Archive is disabled while {role.member_count}{' '}
                        {role.member_count === 1 ? 'member is' : 'members are'} assigned, including
                        revoked members.
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : null}
      </div>

      <RoleDialog
        role={dialogRole}
        catalog={catalog}
        onOpenChange={(open) => {
          if (!open) {
            setDialogRole(null);
          }
        }}
        onCreate={createRole}
        onUpdate={updateRole}
      />

      <ConfirmDialog
        open={roleAction !== null}
        title={
          roleAction?.kind === 'archive'
            ? `Archive ${roleAction.role.name}?`
            : `Restore ${roleAction?.role.name ?? 'role'}?`
        }
        description={
          roleAction?.kind === 'archive'
            ? 'Archived roles stay in the list for history but cannot be assigned to members or used by new invites.'
            : 'Restoring makes the role available for assignment again.'
        }
        confirmLabel={roleAction?.kind === 'archive' ? 'Archive role' : 'Restore role'}
        tone={roleAction?.kind === 'archive' ? 'danger' : 'primary'}
        loading={actionPending}
        onConfirm={() => void runRoleAction()}
        onCancel={() => {
          if (!actionPending) {
            setRoleAction(null);
            setActionError(null);
          }
        }}
      >
        {actionError !== null ? (
          <Alert variant="error" title="Could not update role">
            {actionError}
          </Alert>
        ) : undefined}
      </ConfirmDialog>
    </AppShell>
  );
}

export default function AdminRolesPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading roles" />}>
        <AdminRolesContent />
      </Suspense>
    </RoleGuard>
  );
}
