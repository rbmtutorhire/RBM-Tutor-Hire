'use client';

import type { WhatsappContact, WhatsappContactListQuery, WhatsappTagColor } from '@rbm/contracts';
import { useQuery } from '@tanstack/react-query';
import { Archive, Plus, RotateCcw, Search, Tags, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import {
  ArchiveContactsDialog,
  type ArchiveTarget,
} from '@/components/whatsapp/archive-contacts-dialog';
import { AddContactSheet } from '@/components/whatsapp/add-contact-sheet';
import { BulkTagsDialog } from '@/components/whatsapp/bulk-tags-dialog';
import { ContactSheet, ContactTag } from '@/components/whatsapp/contact-sheet';
import { ManageTagsDialog } from '@/components/whatsapp/manage-tags-dialog';
import { RestoreContactsDialog } from '@/components/whatsapp/restore-contacts-dialog';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api } from '@/lib/api-client';
import { whatsappQueryKey } from '@/lib/whatsapp-query-keys';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

type BoolFilter = '' | 'true' | 'false';

function formatDate(value: string | null): string {
  return value === null ? 'Never' : dateFormatter.format(new Date(value));
}

function StatusPill({ active, children }: { active: boolean; children: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        active ? 'bg-success-soft text-success' : 'bg-subtle text-ink-secondary'
      }`}
    >
      {children}
    </span>
  );
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current !== null) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
      <input
        ref={ref}
        type="checkbox"
        className="size-4 rounded border-line text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        aria-label="Select all contacts on this page"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function RowCheckbox({
  name,
  checked,
  onChange,
}: {
  name: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        className="size-4 rounded border-line text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        aria-label={`Select ${name}`}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function ContactActions({
  name,
  archived,
  onOpen,
  onArchive,
  onRestore,
}: {
  name: string;
  archived: boolean;
  onOpen: () => void;
  onArchive: () => void;
  onRestore: () => void;
}) {
  if (archived) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        onClick={onRestore}
        aria-label={`Restore contact ${name}`}
      >
        <RotateCcw aria-hidden="true" className="size-4" />
        Restore
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        onClick={onOpen}
        aria-label={`Open contact ${name}`}
      >
        Open
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11"
        onClick={onArchive}
        aria-label={`Archive contact ${name}`}
      >
        <Archive aria-hidden="true" className="size-4" />
        Archive
      </Button>
    </div>
  );
}

function DetailList({
  contact,
  archived,
  tagColors,
  onOpen,
  onArchive,
  onRestore,
}: {
  contact: WhatsappContact;
  archived: boolean;
  tagColors: Map<string, WhatsappTagColor | null>;
  onOpen: () => void;
  onArchive: () => void;
  onRestore: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 text-sm">
      <dl className="col-span-2 grid grid-cols-2 gap-3">
        <div>
          <dt className="font-semibold text-ink">City</dt>
          <dd className="text-ink-secondary">{contact.city ?? 'Not set'}</dd>
        </div>
        <div>
          <dt className="font-semibold text-ink">Last activity</dt>
          <dd className="text-ink-secondary">{formatDate(contact.last_interaction_at)}</dd>
        </div>
      </dl>
      <div className="col-span-2 flex flex-wrap gap-1">
        {contact.tags.length === 0 ? (
          <span className="text-ink-muted">No tags</span>
        ) : (
          contact.tags.map((tag) => (
            <ContactTag key={tag} color={tagColors.get(tag)}>
              {tag}
            </ContactTag>
          ))
        )}
      </div>
      <div className="col-span-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          <StatusPill active={contact.opt_in}>
            {contact.opt_in ? 'Opted in' : 'Not opted in'}
          </StatusPill>
          <StatusPill active={contact.is_suppressed}>
            {contact.is_suppressed ? 'Suppressed' : 'Not suppressed'}
          </StatusPill>
        </div>
        <ContactActions
          name={contact.full_name ?? contact.phone_e164}
          archived={archived}
          onOpen={onOpen}
          onArchive={onArchive}
          onRestore={onRestore}
        />
      </div>
    </div>
  );
}

export default function WhatsAppContactsPage() {
  const { selectedAudience } = useWhatsappAccount();
  const inactiveAudience = selectedAudience?.is_active === false;
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [optIn, setOptIn] = useState<BoolFilter>('');
  const [suppressed, setSuppressed] = useState<BoolFilter>('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [bulkTagsOpen, setBulkTagsOpen] = useState(false);
  const [archivedView, setArchivedView] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [archiveTarget, setArchiveTarget] = useState<ArchiveTarget | null>(null);
  const [restoreIds, setRestoreIds] = useState<string[] | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [q, tags, optIn, suppressed, archivedView]);

  useEffect(() => {
    setSelectedIds([]);
  }, [q, tags, optIn, suppressed, archivedView, page]);

  const query: WhatsappContactListQuery = {
    sort: 'last_interaction_at',
    page,
    limit: 50,
    archived: archivedView ? 'true' : 'false',
    ...(q === '' ? {} : { q }),
    ...(tags.length === 0 ? {} : { tag: tags }),
    ...(optIn === '' ? {} : { opt_in: optIn }),
    ...(suppressed === '' ? {} : { suppressed }),
  };

  const contactsQuery = useQuery({
    queryKey: whatsappQueryKey('contacts', query),
    queryFn: () => api.admin.whatsapp.contacts.list(query),
    placeholderData: (previous) => previous,
  });

  const tagsQuery = useQuery({
    queryKey: ['whatsapp', 'contact-tags'],
    queryFn: () => api.admin.whatsapp.tags.list(),
    staleTime: 60_000,
  });

  const items = contactsQuery.data?.items ?? [];
  const pagination = contactsQuery.data?.pagination;
  const filterActive = q !== '' || tags.length > 0 || optIn !== '' || suppressed !== '';

  const tagOptions = useMemo(
    () =>
      (tagsQuery.data?.tags ?? [])
        .filter((option) => !tags.includes(option.tag))
        .map((option) => ({ value: option.tag, label: option.tag })),
    [tags, tagsQuery.data],
  );

  const tagEmptyMessage = tagsQuery.isPending
    ? 'Loading tags...'
    : tagsQuery.isError
      ? 'Tags could not be loaded.'
      : 'No matching tags.';

  const tagColorByTag = useMemo(
    () =>
      new Map((tagsQuery.data?.tags ?? []).map((option) => [option.tag, option.color] as const)),
    [tagsQuery.data],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = items.length > 0 && items.every((item) => selectedSet.has(item.contact_id));
  const someSelected = items.some((item) => selectedSet.has(item.contact_id));
  const selectedCount = selectedIds.length;

  const restoreInitialTags = useMemo(() => {
    if (restoreIds === null) {
      return [];
    }

    const chosen = items.filter((item) => restoreIds.includes(item.contact_id));
    const [first] = chosen;

    if (first === undefined) {
      return [];
    }

    return first.tags.filter((tag) => chosen.every((item) => item.tags.includes(tag)));
  }, [items, restoreIds]);

  function toggleSelection(contactId: string, checked: boolean): void {
    setSelectedIds((current) =>
      checked
        ? current.includes(contactId)
          ? current
          : [...current, contactId]
        : current.filter((item) => item !== contactId),
    );
  }

  function toggleAll(checked: boolean): void {
    setSelectedIds(checked ? items.map((item) => item.contact_id) : []);
  }

  function openArchive(contactIds: string[]): void {
    if (contactIds.length === 0) {
      return;
    }

    setArchiveTarget({ mode: 'selected', contactIds });
  }

  function openRestore(contactIds: string[]): void {
    if (contactIds.length === 0) {
      return;
    }

    setRestoreIds(contactIds);
  }

  function toggleArchivedView(): void {
    setArchivedView((current) => !current);
    setSelectedId(null);
    setSelectedIds([]);
    setPage(1);
  }

  function addTag(tag: string): void {
    const next = tag.trim().toLowerCase();

    if (next === '' || next.length > 40 || tags.includes(next)) {
      return;
    }

    setTags((current) => [...current, next]);
  }

  function resetFilters(): void {
    setSearch('');
    setQ('');
    setTags([]);
    setOptIn('');
    setSuppressed('');
  }

  function handleTagRenamed(tag: string, newTag: string): void {
    setTags((current) =>
      current.includes(tag)
        ? [...new Set(current.map((item) => (item === tag ? newTag : item)))]
        : current,
    );
  }

  function handleTagDeleted(tag: string): void {
    setTags((current) => current.filter((item) => item !== tag));
  }

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div className="space-y-6">
          <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold text-ink">Contacts</h1>
              <p className="text-sm text-ink-secondary">
                Search, tag and manage WhatsApp contacts and their marketing consent.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant={archivedView ? 'primary' : 'outline'}
                className="min-h-11"
                aria-pressed={archivedView}
                onClick={toggleArchivedView}
              >
                <Archive aria-hidden="true" className="size-4" />
                {archivedView ? 'Back to active' : 'Archived'}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => setManageTagsOpen(true)}
              >
                <Tags aria-hidden="true" className="size-4" />
                Manage tags
              </Button>
              <Button
                type="button"
                variant="primary"
                className="min-h-11"
                disabled={inactiveAudience}
                leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                onClick={() => setAddContactOpen(true)}
              >
                Add contact
              </Button>
              {inactiveAudience ? (
                <span
                  aria-disabled="true"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control border border-line bg-subtle px-4 text-sm font-semibold text-ink-muted"
                >
                  <Upload aria-hidden="true" className="size-4" />
                  Import CSV
                </span>
              ) : (
                <Link
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink shadow-sm hover:bg-subtle"
                  href="/admin/whatsapp/contacts/import"
                >
                  <Upload aria-hidden="true" className="size-4" />
                  Import CSV
                </Link>
              )}
            </div>
          </header>

          {inactiveAudience ? (
            <Alert variant="warning" title="This audience is inactive">
              <p>
                Its contacts and history stay available, but adding or importing contacts is blocked
                until it is activated again in Settings → Audiences.
              </p>
            </Alert>
          ) : null}

          <Card>
            <CardContent className="space-y-4 pt-5">
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,0.7fr)]">
                <div className="relative">
                  <label htmlFor="contact-search" className="sr-only">
                    Search contacts
                  </label>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                  />
                  <Input
                    id="contact-search"
                    className="pl-9"
                    value={search}
                    placeholder="Search name or phone"
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="contact-tag-filter" className="sr-only">
                    Filter by tag
                  </label>
                  <SearchableSelect
                    id="contact-tag-filter"
                    value=""
                    onChange={addTag}
                    options={tagOptions}
                    placeholder="Filter by tag"
                    searchPlaceholder="Search tags"
                    emptyMessage={tagEmptyMessage}
                  />
                </div>

                <div>
                  <label htmlFor="contact-opt-in-filter" className="sr-only">
                    Opt-in status
                  </label>
                  <Select
                    id="contact-opt-in-filter"
                    value={optIn}
                    onChange={(event) => setOptIn(event.target.value as BoolFilter)}
                  >
                    <option value="">Any opt-in</option>
                    <option value="true">Opted in</option>
                    <option value="false">Not opted in</option>
                  </Select>
                </div>

                <div>
                  <label htmlFor="contact-suppressed-filter" className="sr-only">
                    Suppression status
                  </label>
                  <Select
                    id="contact-suppressed-filter"
                    value={suppressed}
                    onChange={(event) => setSuppressed(event.target.value as BoolFilter)}
                  >
                    <option value="">Any suppression</option>
                    <option value="true">Suppressed</option>
                    <option value="false">Not suppressed</option>
                  </Select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary"
                    onClick={() => setTags((current) => current.filter((item) => item !== tag))}
                  >
                    {tag}
                    <span aria-hidden="true">x</span>
                    <span className="sr-only">Remove tag filter</span>
                  </button>
                ))}
                {filterActive ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </Button>
                ) : null}
                <span className="ml-auto text-xs text-ink-muted">
                  {pagination === undefined
                    ? 'Loading...'
                    : `${pagination.total} ${archivedView ? 'archived ' : ''}contacts`}
                </span>
              </div>
            </CardContent>
          </Card>

          {contactsQuery.isError ? (
            <Alert variant="error" title="Contacts could not be loaded">
              <p>The list could not be refreshed. Check your connection and try again.</p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 min-h-11"
                onClick={() => void contactsQuery.refetch()}
              >
                Retry
              </Button>
            </Alert>
          ) : null}

          {selectedCount > 0 ? (
            <div
              role="region"
              aria-label="Bulk actions"
              className="flex flex-col gap-3 rounded-card border border-line bg-surface p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-sm font-semibold text-ink">
                {selectedCount} {selectedCount === 1 ? 'contact' : 'contacts'} selected
              </p>
              <div className="flex flex-wrap gap-2">
                {archivedView ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    leadingIcon={<RotateCcw aria-hidden="true" className="size-4" />}
                    onClick={() => openRestore(selectedIds)}
                  >
                    Restore selected
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      leadingIcon={<Tags aria-hidden="true" className="size-4" />}
                      onClick={() => setBulkTagsOpen(true)}
                    >
                      Edit tags
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      className="min-h-11"
                      leadingIcon={<Archive aria-hidden="true" className="size-4" />}
                      onClick={() => openArchive(selectedIds)}
                    >
                      Archive selected
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => setSelectedIds([])}
                >
                  Clear selection
                </Button>
              </div>
            </div>
          ) : null}

          {contactsQuery.isPending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading contacts">
              {Array.from({ length: 8 }, (_, index) => (
                <div key={index} className="h-16 animate-pulse rounded-card bg-subtle" />
              ))}
            </div>
          ) : contactsQuery.isError ? null : items.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
                <div className="space-y-1">
                  <p className="text-base font-semibold text-ink">
                    {archivedView
                      ? filterActive
                        ? 'No archived contacts match these filters.'
                        : 'No archived contacts.'
                      : filterActive
                        ? 'No contacts match these filters.'
                        : 'No contacts yet.'}
                  </p>
                  <p className="text-sm text-ink-secondary">
                    {archivedView
                      ? 'Archived contacts appear here after you archive them.'
                      : filterActive
                        ? 'Reset the filters or try a broader search.'
                        : 'Import a CSV or add a contact to get started.'}
                  </p>
                </div>
                {filterActive ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={resetFilters}
                  >
                    Reset filters
                  </Button>
                ) : archivedView ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={toggleArchivedView}
                  >
                    Back to active contacts
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      type="button"
                      className="min-h-11"
                      leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                      onClick={() => setAddContactOpen(true)}
                    >
                      Add contact
                    </Button>
                    <Link
                      className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle"
                      href="/admin/whatsapp/contacts/import"
                    >
                      Import CSV
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="hidden overflow-x-auto rounded-card border border-line bg-surface lg:block">
                <table className="w-full min-w-[900px] border-collapse text-left text-sm">
                  <thead className="border-b border-line bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th scope="col" className="px-2 py-1">
                        <SelectAllCheckbox
                          checked={allSelected}
                          indeterminate={someSelected && !allSelected}
                          onChange={toggleAll}
                        />
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Name
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Phone
                      </th>
                      <th scope="col" className="px-4 py-3">
                        City
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Tags
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Opt-in
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Suppressed
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Last activity
                      </th>
                      <th scope="col" className="px-4 py-3">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((contact) => (
                      <tr key={contact.contact_id} className="border-b border-line last:border-b-0">
                        <td className="px-2 py-1">
                          <RowCheckbox
                            name={contact.full_name ?? contact.phone_e164}
                            checked={selectedSet.has(contact.contact_id)}
                            onChange={(checked) => toggleSelection(contact.contact_id, checked)}
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink">
                          {contact.full_name ?? 'Unnamed contact'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                          {contact.phone_e164}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {contact.city ?? 'Not set'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex max-w-56 flex-wrap gap-1">
                            {contact.tags.length === 0 ? (
                              <span className="text-ink-muted">None</span>
                            ) : (
                              contact.tags.map((tag) => (
                                <ContactTag key={tag} color={tagColorByTag.get(tag)}>
                                  {tag}
                                </ContactTag>
                              ))
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill active={contact.opt_in}>
                            {contact.opt_in ? 'Opted in' : 'Not opted in'}
                          </StatusPill>
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill active={contact.is_suppressed}>
                            {contact.is_suppressed ? 'Suppressed' : 'Not suppressed'}
                          </StatusPill>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">
                          {formatDate(contact.last_interaction_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <ContactActions
                            name={contact.full_name ?? contact.phone_e164}
                            archived={archivedView}
                            onOpen={() => setSelectedId(contact.contact_id)}
                            onArchive={() => openArchive([contact.contact_id])}
                            onRestore={() => openRestore([contact.contact_id])}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 lg:hidden">
                {items.map((contact) => (
                  <Card key={contact.contact_id}>
                    <CardContent className="space-y-3 pt-5">
                      <div className="flex items-start gap-3">
                        <RowCheckbox
                          name={contact.full_name ?? contact.phone_e164}
                          checked={selectedSet.has(contact.contact_id)}
                          onChange={(checked) => toggleSelection(contact.contact_id, checked)}
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">
                            {contact.full_name ?? 'Unnamed contact'}
                          </p>
                          <p className="text-sm text-ink-secondary">{contact.phone_e164}</p>
                        </div>
                      </div>
                      <DetailList
                        contact={contact}
                        archived={archivedView}
                        tagColors={tagColorByTag}
                        onOpen={() => setSelectedId(contact.contact_id)}
                        onArchive={() => openArchive([contact.contact_id])}
                        onRestore={() => openRestore([contact.contact_id])}
                      />
                    </CardContent>
                  </Card>
                ))}
              </div>

              {pagination !== undefined && pagination.total_pages > 1 ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-ink-secondary">
                    Page {pagination.page} of {pagination.total_pages}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={pagination.page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={pagination.page >= pagination.total_pages}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {selectedId !== null ? (
          <ContactSheet
            key={selectedId}
            contactId={selectedId}
            onClose={() => setSelectedId(null)}
          />
        ) : null}

        <AddContactSheet
          open={addContactOpen}
          onClose={() => setAddContactOpen(false)}
          onCreated={(contact) => {
            setAddContactOpen(false);
            setArchivedView(false);
            setSelectedId(contact.contact_id);
          }}
          onOpenExisting={(contactId) => {
            setAddContactOpen(false);
            setArchivedView(false);
            setSelectedId(contactId);
          }}
        />

        <ManageTagsDialog
          open={manageTagsOpen}
          onClose={() => setManageTagsOpen(false)}
          onRenamed={handleTagRenamed}
          onDeleted={handleTagDeleted}
          onArchiveTag={(tag, contactCount) => {
            setManageTagsOpen(false);
            setArchiveTarget({ mode: 'tag', tag, contactCount });
          }}
        />

        <BulkTagsDialog
          open={bulkTagsOpen}
          contactIds={selectedIds}
          onClose={() => setBulkTagsOpen(false)}
          onDone={() => {
            setBulkTagsOpen(false);
            setSelectedIds([]);
          }}
        />

        <ArchiveContactsDialog
          target={archiveTarget}
          onClose={() => setArchiveTarget(null)}
          onArchived={() => {
            setArchivedView(false);
            setSelectedIds([]);
            setPage(1);
          }}
        />

        <RestoreContactsDialog
          key={restoreIds?.join(',') ?? 'restore-closed'}
          open={restoreIds !== null}
          contactIds={restoreIds ?? []}
          initialTags={restoreInitialTags}
          onClose={() => setRestoreIds(null)}
          onRestored={() => {
            setSelectedIds([]);
            setPage(1);
          }}
        />
      </AppShell>
    </RoleGuard>
  );
}
