'use client';

import type {
  AdminMasterClassSubjectGroup,
  AdminMasterClassSubjectGroupPageResponse,
  AdminMasterItem,
  AdminMasterStatus,
  AdminMasterType,
  AdminMasterWriteRequest,
} from '@rbm/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageLoader } from '@/components/ui/page-loader';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useSnackbar } from '@/components/ui/snackbar';
import { ApiError, api, fieldErrors } from '@/lib/api-client';
import { revealFirstError } from '@/lib/form-feedback';
import { cn } from '@/lib/utils';

type MasterTab = AdminMasterType | 'class_subjects';

interface FormSnapshot {
  name: string;
  displayOrder: string;
  isActive: boolean;
  stateId: string;
  category: string;
  minMonths: string;
  isLaunched: boolean;
}

const PAGE_SIZE = 50;
const PAGE_SIZES = [25, 50, 100] as const;

const tabs: { key: MasterTab; label: string }[] = [
  { key: 'board', label: 'Boards' },
  { key: 'school_type', label: 'School types' },
  { key: 'hiring_type', label: 'Hiring types' },
  { key: 'experience_level', label: 'Experience levels' },
  { key: 'state', label: 'States' },
  { key: 'district', label: 'Districts' },
  { key: 'class', label: 'Classes' },
  { key: 'subject', label: 'Subjects' },
  { key: 'qualification', label: 'Qualifications' },
  { key: 'class_subjects', label: 'Class subjects' },
];

const tabLabels: Record<MasterTab, string> = {
  board: 'board',
  school_type: 'school type',
  hiring_type: 'hiring type',
  experience_level: 'experience level',
  state: 'state',
  district: 'district',
  class: 'class',
  subject: 'subject',
  qualification: 'qualification',
  class_subjects: 'class-subject mapping',
};

const statusValues: AdminMasterStatus[] = ['all', 'active', 'inactive'];

const statusOptions: { value: AdminMasterStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const nameExamples: Record<MasterTab, string> = {
  board: 'e.g. Central Board',
  school_type: 'e.g. CBSE',
  hiring_type: 'e.g. Full time',
  experience_level: 'e.g. 2–3 years',
  state: 'e.g. Delhi',
  district: 'e.g. New Delhi',
  class: 'e.g. Class 10',
  subject: 'e.g. Mathematics',
  qualification: 'e.g. B.Ed',
  class_subjects: 'e.g. Class 10',
};

function parseTab(value: string | null): MasterTab {
  return tabs.some((tab) => tab.key === value) ? (value as MasterTab) : 'board';
}

function parseStatus(value: string | null): AdminMasterStatus {
  return statusValues.includes(value as AdminMasterStatus) ? (value as AdminMasterStatus) : 'all';
}

function parsePositiveInteger(value: string | null, fallback: number): number {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePageSize(value: string | null): number {
  const parsed = Number(value);

  return PAGE_SIZES.includes(parsed as (typeof PAGE_SIZES)[number]) ? parsed : PAGE_SIZE;
}

function capitalise(value: string): string {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

function initialCategories(items: AdminMasterItem[]): string[] {
  return [
    ...new Set(
      items
        .map((item) => item.category)
        .filter((category): category is string => category !== undefined),
    ),
  ].sort((left, right) => left.localeCompare(right));
}

function resultSummary(
  total: number | undefined,
  page: number,
  pageSize: number,
  noun: string,
): string {
  if (total === undefined) {
    return 'Loading results';
  }

  if (total === 0) {
    return `0 ${noun}`;
  }

  const start = (page - 1) * pageSize + 1;

  if (start > total) {
    return `${total} ${noun}`;
  }

  const end = Math.min(page * pageSize, total);

  return `${start}-${end} of ${total} ${noun}`;
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
        active ? 'bg-success-soft text-success-text' : 'bg-subtle text-ink-secondary',
      )}
    >
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function LaunchedBadge({ launched }: { launched: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
        launched ? 'bg-success-soft text-success-text' : 'bg-warning-soft text-warning',
      )}
    >
      {launched ? <Check aria-hidden="true" className="size-3.5" /> : null}
      {launched ? 'Launched' : 'Not launched'}
    </span>
  );
}

function RowActions({
  item,
  busy,
  onEdit,
  onToggle,
  onToggleLaunched,
}: {
  item: AdminMasterItem;
  busy: boolean;
  onEdit: (item: AdminMasterItem) => void;
  onToggle: (item: AdminMasterItem) => void;
  onToggleLaunched?: (item: AdminMasterItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuItemRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    menuItemRef.current?.focus();

    function handleMouseDown(event: MouseEvent): void {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative flex items-center justify-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-11 px-2.5"
        onClick={() => onEdit(item)}
      >
        Edit
      </Button>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="sm"
        className="size-11 p-0"
        aria-label={`More actions for ${item.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={`More actions for ${item.name}`}
        onClick={() => setOpen((current) => !current)}
      >
        <MoreHorizontal aria-hidden="true" className="size-5" />
      </Button>
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${item.name}`}
          className="absolute right-0 top-full z-20 mt-1 min-w-44 rounded-card border border-line bg-surface p-1 shadow-raised"
        >
          <button
            ref={menuItemRef}
            type="button"
            role="menuitem"
            disabled={busy}
            className={cn(
              'flex min-h-11 w-full items-center rounded-control px-3 text-left text-sm font-semibold disabled:cursor-not-allowed disabled:text-disabled-text',
              item.is_active ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-subtle',
            )}
            onClick={() => {
              setOpen(false);
              onToggle(item);
            }}
          >
            {busy ? 'Saving...' : item.is_active ? 'Deactivate' : 'Activate'}
          </button>
          {onToggleLaunched === undefined ? null : (
            <>
              <div role="separator" className="my-1 h-px bg-line" />
              <button
                type="button"
                role="menuitem"
                disabled={busy}
                className="flex min-h-11 w-full items-center rounded-control px-3 text-left text-sm font-semibold text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:text-disabled-text"
                onClick={() => {
                  setOpen(false);
                  onToggleLaunched(item);
                }}
              >
                {busy
                  ? 'Saving...'
                  : item.is_launched === true
                    ? 'Mark not launched'
                    : 'Mark launched'}
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border border-line bg-surface pl-3 pr-1 text-sm text-ink-secondary">
      <span className="truncate">{label}</span>
      <button
        type="button"
        aria-label={`Remove ${label} filter`}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
        onClick={onRemove}
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </span>
  );
}

interface MasterFilterFieldsProps {
  activeTab: MasterTab;
  idPrefix: string;
  status: AdminMasterStatus;
  onStatusChange: (status: AdminMasterStatus) => void;
  stateId: string;
  onStateIdChange: (stateId: string) => void;
  states: AdminMasterItem[];
  category: string;
  onCategoryChange: (category: string) => void;
  categories: string[];
  classId: string;
  onClassIdChange: (classId: string) => void;
  classes: AdminMasterItem[];
  subjectId: string;
  onSubjectIdChange: (subjectId: string) => void;
  subjects: AdminMasterItem[];
  layout?: 'grid' | 'toolbar';
}

function MasterFilterFields({
  activeTab,
  idPrefix,
  status,
  onStatusChange,
  stateId,
  onStateIdChange,
  states,
  category,
  onCategoryChange,
  categories,
  classId,
  onClassIdChange,
  classes,
  subjectId,
  onSubjectIdChange,
  subjects,
  layout = 'grid',
}: MasterFilterFieldsProps) {
  const toolbar = layout === 'toolbar';
  const fieldClass = toolbar ? 'w-40 shrink-0' : undefined;

  if (activeTab === 'class_subjects') {
    return (
      <div className={toolbar ? 'flex flex-wrap items-end gap-3' : 'grid gap-4 md:grid-cols-2'}>
        <FormField id={`${idPrefix}-class`} label="Class" className={fieldClass}>
          <SearchableSelect
            emptyMessage="No classes match your search."
            options={[
              { value: '', label: 'All classes' },
              ...classes.map((item) => ({
                value: item.id,
                label: `${item.name}${item.is_active ? '' : ' (inactive)'}`,
              })),
            ]}
            placeholder="Choose a class"
            searchPlaceholder="Search classes"
            value={classId}
            onChange={onClassIdChange}
          />
        </FormField>
        <FormField id={`${idPrefix}-subject`} label="Subject" className={fieldClass}>
          <SearchableSelect
            emptyMessage="No subjects match your search."
            options={[
              { value: '', label: 'All subjects' },
              ...subjects.map((item) => ({
                value: item.id,
                label: `${item.name}${item.is_active ? '' : ' (inactive)'}`,
              })),
            ]}
            placeholder="Choose a subject"
            searchPlaceholder="Search subjects"
            value={subjectId}
            onChange={onSubjectIdChange}
          />
        </FormField>
      </div>
    );
  }

  return (
    <div
      className={cn(
        toolbar ? 'flex flex-wrap items-end gap-3' : 'grid gap-4 md:grid-cols-2',
        !toolbar && (activeTab === 'district' || activeTab === 'qualification')
          ? 'lg:grid-cols-3'
          : '',
      )}
    >
      <div className={cn('space-y-1.5', toolbar && 'shrink-0')}>
        <span id={`${idPrefix}-status-label`} className="block text-sm font-semibold text-ink">
          Status
        </span>
        <div
          role="group"
          aria-labelledby={`${idPrefix}-status-label`}
          className="flex h-11 overflow-hidden rounded-control border border-line-strong bg-surface"
        >
          {statusOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={status === option.value}
              className={cn(
                'h-full text-sm font-semibold transition-colors',
                toolbar ? 'px-3' : 'flex-1 px-2',
                status === option.value
                  ? 'bg-primary text-ink-inverse'
                  : 'text-ink-secondary hover:bg-subtle hover:text-ink',
              )}
              onClick={() => onStatusChange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'district' ? (
        <FormField id={`${idPrefix}-state`} label="State" className={fieldClass}>
          <SearchableSelect
            emptyMessage="No states match your search."
            options={[
              { value: '', label: 'All states' },
              ...states.map((item) => ({
                value: item.id,
                label: `${item.name}${item.is_active ? '' : ' (inactive)'}`,
              })),
            ]}
            placeholder="Choose a state"
            searchPlaceholder="Search states"
            value={stateId}
            onChange={onStateIdChange}
          />
        </FormField>
      ) : null}

      {activeTab === 'qualification' ? (
        <FormField id={`${idPrefix}-category`} label="Category" className={fieldClass}>
          <SearchableSelect
            emptyMessage="No categories match your search."
            options={[
              { value: '', label: 'All categories' },
              ...categories.map((item) => ({ value: item, label: item })),
            ]}
            placeholder="Choose a category"
            searchPlaceholder="Search categories"
            value={category}
            onChange={onCategoryChange}
          />
        </FormField>
      ) : null}
    </div>
  );
}

function LoadingPanel({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex min-h-40 items-center justify-center gap-3 rounded-card border border-line bg-surface p-6 text-sm text-ink-secondary"
    >
      <Spinner className="size-4" />
      {label}
    </div>
  );
}

function QueryError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <Alert variant="error" title={title}>
      <div className="space-y-3">
        <p>{message}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Alert>
  );
}

function MasterList({
  activeType,
  items,
  stateNames,
  hasFilters,
  searchTerm,
  busyItemId,
  isBeyondLast,
  lastPage,
  onGoToLastPage,
  onResetFilters,
  onAdd,
  onEdit,
  onToggle,
  onToggleLaunched,
}: {
  activeType: AdminMasterType;
  items: AdminMasterItem[];
  stateNames: Map<string, string>;
  hasFilters: boolean;
  searchTerm: string;
  busyItemId: string | null;
  isBeyondLast: boolean;
  lastPage: number;
  onGoToLastPage: () => void;
  onResetFilters: () => void;
  onAdd: () => void;
  onEdit: (item: AdminMasterItem) => void;
  onToggle: (item: AdminMasterItem) => void;
  onToggleLaunched?: (item: AdminMasterItem) => void;
}) {
  const hasContext = activeType === 'district' || activeType === 'qualification' || activeType === 'experience_level';

  if (items.length === 0) {
    if (isBeyondLast) {
      return (
        <Alert variant="info" title="No values on this page">
          <div className="space-y-3">
            <p>This page is beyond the last page. Your filters are still applied.</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onGoToLastPage}>
              Go to page {lastPage}
            </Button>
          </div>
        </Alert>
      );
    }

    return (
      <Alert
        variant="info"
        title={hasFilters ? 'No matching values' : `No ${tabLabels[activeType]} values`}
      >
        {hasFilters ? (
          <div className="space-y-3">
            <p>
              {searchTerm === ''
                ? 'No values match the selected filters.'
                : `No values match “${searchTerm}” and the selected filters.`}
            </p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onResetFilters}>
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p>No {tabLabels[activeType]} values have been added yet.</p>
            <Button type="button" className="min-h-11" onClick={onAdd}>
              <Plus aria-hidden="true" className="size-4" />
              Add first {tabLabels[activeType]}
            </Button>
          </div>
        )}
      </Alert>
    );
  }

  return (
    <>
      <div className="hidden rounded-card border border-line bg-surface lg:block">
        <table className="min-w-full divide-y divide-line text-left text-sm">
          <caption className="sr-only">Filtered {tabLabels[activeType]} values</caption>
          <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Name</th>
              {hasContext ? (
                <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Context</th>
              ) : null}
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Order</th>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Status</th>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((item) => {
              const busy = busyItemId === item.id;

              return (
                <tr
                  key={item.id}
                  className={cn(
                    'transition-colors',
                    item.is_active ? 'hover:bg-subtle/60' : 'bg-subtle/30 hover:bg-subtle/60',
                  )}
                >
                  <td
                    className={cn(
                      'px-4 py-3 font-semibold',
                      item.is_active ? 'text-ink' : 'text-ink-secondary',
                    )}
                  >
                    {item.name}
                  </td>
                  {hasContext ? (
                    <td className="px-4 py-3 text-ink-secondary">
                      {activeType === 'district' ? (
                        <div className="space-y-1.5">
                          <div>{stateNames.get(item.state_id ?? '') ?? 'Unknown state'}</div>
                          <LaunchedBadge launched={item.is_launched === true} />
                        </div>
                      ) : activeType === 'experience_level' ? (
                        item.min_months === null || item.min_months === undefined
                          ? 'No starting month'
                          : `Starts at ${item.min_months} months`
                      ) : (
                        (item.category ?? 'No category')
                      )}
                    </td>
                  ) : null}
                  <td className="px-4 py-3 text-ink-secondary tabular-nums">
                    {item.display_order}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge active={item.is_active} />
                  </td>
                  <td className="px-4 py-3">
                    <RowActions
                      item={item}
                      busy={busy}
                      onEdit={onEdit}
                      onToggle={onToggle}
                      onToggleLaunched={activeType === 'district' ? onToggleLaunched : undefined}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 lg:hidden">
        {items.map((item) => {
          const busy = busyItemId === item.id;
          const context =
            activeType === 'qualification'
              ? (item.category ?? 'No category')
              : item.min_months === null || item.min_months === undefined
                ? 'No starting month'
                : `Starts at ${item.min_months} months`;

          return (
            <div
              key={item.id}
              className={cn(
                'space-y-3 rounded-card border border-line p-3',
                item.is_active ? 'bg-surface' : 'bg-subtle/40',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={cn(
                      'truncate font-semibold',
                      item.is_active ? 'text-ink' : 'text-ink-secondary',
                    )}
                  >
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-ink-secondary">
                    Order {item.display_order}
                    {hasContext && activeType !== 'district' ? ` · ${context}` : ''}
                  </p>
                  {activeType === 'district' ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-ink-secondary">
                        {stateNames.get(item.state_id ?? '') ?? 'Unknown state'}
                      </span>
                      <LaunchedBadge launched={item.is_launched === true} />
                    </div>
                  ) : null}
                </div>
                <StatusBadge active={item.is_active} />
              </div>
              <div className="border-t border-line pt-2">
                <RowActions
                  item={item}
                  busy={busy}
                  onEdit={onEdit}
                  onToggle={onToggle}
                  onToggleLaunched={activeType === 'district' ? onToggleLaunched : undefined}
                />
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function AddMappingCard({
  classes,
  subjects,
  classId,
  subjectId,
  errors,
  adding,
  onClassChange,
  onSubjectChange,
  onAdd,
}: {
  classes: AdminMasterItem[];
  subjects: AdminMasterItem[];
  classId: string;
  subjectId: string;
  errors: Record<string, string>;
  adding: boolean;
  onClassChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onAdd: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      revealFirstError(formRef.current);
    }
  }, [errors]);

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold text-ink">Add class-subject mapping</h2>
        <p className="text-sm text-ink-secondary">
          Only mapped pairs can be selected by teachers and used in requirements.
        </p>
      </CardHeader>
      <CardContent>
        <form ref={formRef} className="space-y-5" noValidate onSubmit={onAdd}>
          <div className="grid gap-4 md:grid-cols-2">
            <FormField id="mapping-class" label="Class" error={errors.class_id}>
              <SearchableSelect
                emptyMessage="No classes match your search."
                options={classes.map((item) => ({
                  value: item.id,
                  label: `${item.name}${item.is_active ? '' : ' (inactive)'}`,
                }))}
                placeholder="Choose a class"
                searchPlaceholder="Search classes"
                value={classId}
                onChange={onClassChange}
              />
            </FormField>
            <FormField id="mapping-subject" label="Subject" error={errors.subject_id}>
              <SearchableSelect
                emptyMessage="No subjects match your search."
                options={subjects.map((item) => ({
                  value: item.id,
                  label: `${item.name}${item.is_active ? '' : ' (inactive)'}`,
                }))}
                placeholder="Choose a subject"
                searchPlaceholder="Search subjects"
                value={subjectId}
                onChange={onSubjectChange}
              />
            </FormField>
          </div>
          <Button type="submit" loading={adding} className="min-h-11">
            Add mapping
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ClassSubjectList({
  data,
  hasFilters,
  removingKey,
  isBeyondLast,
  lastPage,
  onGoToLastPage,
  onResetFilters,
  onRemove,
}: {
  data: AdminMasterClassSubjectGroupPageResponse;
  hasFilters: boolean;
  removingKey: string | null;
  isBeyondLast: boolean;
  lastPage: number;
  onGoToLastPage: () => void;
  onResetFilters: () => void;
  onRemove: (classId: string, subjectId: string) => void;
}) {
  if (data.classes.length === 0) {
    if (isBeyondLast) {
      return (
        <Alert variant="info" title="No class groups on this page">
          <div className="space-y-3">
            <p>This page is beyond the last page. Your filters are still applied.</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onGoToLastPage}>
              Go to page {lastPage}
            </Button>
          </div>
        </Alert>
      );
    }

    return (
      <Alert
        variant="info"
        title={hasFilters ? 'No matching class groups' : 'No class-subject mappings'}
      >
        {hasFilters ? (
          <div className="space-y-3">
            <p>No class groups match the selected class and subject filters.</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={onResetFilters}>
              Clear filters
            </Button>
          </div>
        ) : (
          'Add the first mapping above.'
        )}
      </Alert>
    );
  }

  return (
    <>
      <div className="hidden rounded-card border border-line bg-surface lg:block">
        <table className="min-w-full divide-y divide-line text-left text-sm">
          <caption className="sr-only">Filtered class-subject mappings</caption>
          <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            <tr>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Class</th>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3">Mapped subjects</th>
              <th className="sticky top-0 z-10 bg-subtle px-4 py-3 text-right">Count</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.classes.map((group) => (
              <ClassSubjectRow
                key={group.id}
                group={group}
                removingKey={removingKey}
                onRemove={onRemove}
              />
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2 lg:hidden">
        {data.classes.map((group) => (
          <ClassSubjectCard
            key={group.id}
            group={group}
            removingKey={removingKey}
            onRemove={onRemove}
          />
        ))}
      </div>
    </>
  );
}

function ClassSubjectRow({
  group,
  removingKey,
  onRemove,
}: {
  group: AdminMasterClassSubjectGroup;
  removingKey: string | null;
  onRemove: (classId: string, subjectId: string) => void;
}) {
  return (
    <tr>
      <td className="px-4 py-3 align-top">
        <p className="font-semibold text-ink">{group.name}</p>
        <div className="mt-1">
          <StatusBadge active={group.is_active} />
        </div>
      </td>
      <td className="px-4 py-3">
        <SubjectChips group={group} removingKey={removingKey} onRemove={onRemove} />
      </td>
      <td className="px-4 py-3 text-right align-top text-ink-secondary tabular-nums">
        {group.subjects.length}
      </td>
    </tr>
  );
}

function ClassSubjectCard({
  group,
  removingKey,
  onRemove,
}: {
  group: AdminMasterClassSubjectGroup;
  removingKey: string | null;
  onRemove: (classId: string, subjectId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div
      className={cn(
        'rounded-card border border-line p-3',
        group.is_active ? 'bg-surface' : 'bg-subtle/40',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="min-w-0">
          <span
            className={cn(
              'block truncate font-semibold',
              group.is_active ? 'text-ink' : 'text-ink-secondary',
            )}
          >
            {group.name}
          </span>
          <span className="mt-0.5 block text-xs text-ink-secondary">
            {group.subjects.length} subject{group.subjects.length === 1 ? '' : 's'}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <StatusBadge active={group.is_active} />
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-4 text-ink-muted transition-transform',
              open ? 'rotate-180' : undefined,
            )}
          />
        </span>
      </button>
      <div id={panelId} hidden={!open} className="mt-3 border-t border-line pt-3">
        <SubjectChips group={group} removingKey={removingKey} onRemove={onRemove} />
      </div>
    </div>
  );
}

function SubjectChips({
  group,
  removingKey,
  onRemove,
}: {
  group: AdminMasterClassSubjectGroup;
  removingKey: string | null;
  onRemove: (classId: string, subjectId: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {group.subjects.map((subject) => {
        const key = `${group.id}:${subject.id}`;
        const removing = removingKey === key;

        return (
          <span
            key={subject.id}
            className="inline-flex min-h-11 items-center gap-1 rounded-full border border-line bg-subtle pl-3 pr-1 text-sm text-ink-secondary"
          >
            <span>
              {subject.name}
              {subject.is_active ? '' : ' (inactive)'}
            </span>
            <button
              type="button"
              aria-label={`Remove ${subject.name} from ${group.name}`}
              aria-busy={removing || undefined}
              disabled={removingKey !== null}
              className="inline-flex size-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-danger disabled:cursor-not-allowed disabled:text-disabled-text lg:size-9"
              onClick={() => onRemove(group.id, subject.id)}
            >
              {removing ? (
                <Spinner className="size-3" />
              ) : (
                <X aria-hidden="true" className="size-4" />
              )}
            </button>
          </span>
        );
      })}
    </div>
  );
}

function AdminMastersContent() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const activeTab = parseTab(params.get('tab'));
  const activeType = activeTab === 'class_subjects' ? null : activeTab;
  const q = activeType === null ? '' : (params.get('q') ?? '').trim();
  const status = parseStatus(params.get('status'));
  const stateId = activeType === 'district' ? (params.get('state_id') ?? '') : '';
  const category = activeType === 'qualification' ? (params.get('category') ?? '') : '';
  const classId = activeTab === 'class_subjects' ? (params.get('class_id') ?? '') : '';
  const subjectId = activeTab === 'class_subjects' ? (params.get('subject_id') ?? '') : '';
  const page = parsePositiveInteger(params.get('page'), 1);
  const pageSize = parsePageSize(params.get('page_size'));

  const { success: showSuccess, error: showError } = useSnackbar();
  const tabsRef = useRef<HTMLDivElement>(null);
  const [tabEdges, setTabEdges] = useState({ start: false, end: false });
  const [searchInput, setSearchInput] = useState(q);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [desktopFiltersOpen, setDesktopFiltersOpen] = useState(true);
  const [draftStatus, setDraftStatus] = useState<AdminMasterStatus>(status);
  const [draftStateId, setDraftStateId] = useState(stateId);
  const [draftCategory, setDraftCategory] = useState(category);
  const [draftClassId, setDraftClassId] = useState(classId);
  const [draftSubjectId, setDraftSubjectId] = useState(subjectId);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const masterFormRef = useRef<HTMLFormElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formBaseline, setFormBaseline] = useState<FormSnapshot | null>(null);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [pendingTab, setPendingTab] = useState<MasterTab | null>(null);
  const [pendingDeactivate, setPendingDeactivate] = useState<AdminMasterItem | null>(null);
  const [name, setName] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [formStateId, setFormStateId] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formMinMonths, setFormMinMonths] = useState('');
  const [formLaunched, setFormLaunched] = useState(false);
  const [mappingClassId, setMappingClassId] = useState('');
  const [mappingSubjectId, setMappingSubjectId] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const isFormDirty =
    formOpen &&
    formBaseline !== null &&
    (name !== formBaseline.name ||
      displayOrder !== formBaseline.displayOrder ||
      isActive !== formBaseline.isActive ||
      formStateId !== formBaseline.stateId ||
      formCategory !== formBaseline.category ||
      formMinMonths !== formBaseline.minMonths ||
      formLaunched !== formBaseline.isLaunched);

  useEffect(() => {
    if (!formOpen) {
      return;
    }

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, 0);

    return () => window.clearTimeout(focusTimer);
  }, [editingId, formOpen]);

  const navigate = useCallback(
    (patch: Record<string, string | null>, options: { resetPage?: boolean } = {}) => {
      const next = new URLSearchParams(params.toString());

      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === '') {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }

      if (options.resetPage === true) {
        next.delete('page');
      }

      const search = next.toString();
      router.replace(search === '' ? pathname : `${pathname}?${search}`, { scroll: false });
    },
    [pathname, params, router],
  );

  const updateTabEdges = useCallback(() => {
    const container = tabsRef.current;

    if (container === null) {
      return;
    }

    setTabEdges({
      start: container.scrollLeft > 1,
      end: container.scrollLeft + container.clientWidth < container.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    const container = tabsRef.current;
    const selected = container?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');

    if (
      container !== null &&
      container !== undefined &&
      selected !== null &&
      selected !== undefined
    ) {
      const containerRect = container.getBoundingClientRect();
      const selectedRect = selected.getBoundingClientRect();
      const padding = 28;

      if (selectedRect.left < containerRect.left) {
        container.scrollLeft += selectedRect.left - containerRect.left - padding;
      } else if (selectedRect.right > containerRect.right) {
        container.scrollLeft += selectedRect.right - containerRect.right + padding;
      }
    }

    updateTabEdges();
    container?.addEventListener('scroll', updateTabEdges, { passive: true });
    window.addEventListener('resize', updateTabEdges);

    return () => {
      container?.removeEventListener('scroll', updateTabEdges);
      window.removeEventListener('resize', updateTabEdges);
    };
  }, [activeTab, updateTabEdges]);

  useEffect(() => {
    const trimmed = searchInput.trim();

    if (trimmed === q) {
      return;
    }

    const timer = window.setTimeout(() => {
      navigate({ q: trimmed === '' ? null : trimmed }, { resetPage: true });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [navigate, q, searchInput]);

  useEffect(() => {
    setEditingId(null);
    setFormOpen(false);
    setPendingDeactivate(null);
    setName('');
    setDisplayOrder('0');
    setIsActive(true);
    setFormStateId('');
    setFormCategory('');
    setFormMinMonths('');
    setMappingClassId('');
    setMappingSubjectId('');
    setFormErrors({});
    setFilterSheetOpen(false);
  }, [activeTab]);

  const optionsQuery = useQuery({
    queryKey: ['admin', 'master', 'form-options'],
    queryFn: api.admin.master.list,
  });

  const listQuery = useQuery({
    queryKey: ['admin', 'master', 'page', activeType, q, status, stateId, category, page, pageSize],
    queryFn: () =>
      api.admin.master.listPage(activeType ?? 'board', {
        ...(q === '' ? {} : { q }),
        status,
        ...(stateId === '' ? {} : { state_id: stateId }),
        ...(category === '' ? {} : { category }),
        page,
        page_size: pageSize,
      }),
    enabled: activeType !== null,
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[3] === activeType ? previousData : undefined,
  });

  const mappingQuery = useQuery({
    queryKey: ['admin', 'master', 'class-subjects', classId, subjectId, page, pageSize],
    queryFn: () =>
      api.admin.master.listClassSubjectsGrouped({
        ...(classId === '' ? {} : { class_id: classId }),
        ...(subjectId === '' ? {} : { subject_id: subjectId }),
        page,
        page_size: pageSize,
      }),
    enabled: activeTab === 'class_subjects',
    placeholderData: keepPreviousData,
  });

  const states = useMemo(() => optionsQuery.data?.states ?? [], [optionsQuery.data?.states]);
  const classes = useMemo(() => optionsQuery.data?.classes ?? [], [optionsQuery.data?.classes]);
  const subjects = useMemo(() => optionsQuery.data?.subjects ?? [], [optionsQuery.data?.subjects]);

  const stateOptions = useMemo(
    () => (activeType === 'district' ? (listQuery.data?.facets?.states ?? states) : []),
    [activeType, listQuery.data?.facets?.states, states],
  );

  const categoryOptions = useMemo(() => {
    if (activeType !== 'qualification') {
      return [];
    }

    return (
      listQuery.data?.facets?.categories ??
      initialCategories(optionsQuery.data?.qualifications ?? [])
    );
  }, [activeType, listQuery.data?.facets?.categories, optionsQuery.data?.qualifications]);

  const stateNames = useMemo(
    () => new Map(stateOptions.map((item) => [item.id, item.name])),
    [stateOptions],
  );
  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);
  const subjectNames = useMemo(
    () => new Map(subjects.map((item) => [item.id, item.name])),
    [subjects],
  );

  const hasFilters =
    q !== '' ||
    (activeType !== null && status !== 'all') ||
    stateId !== '' ||
    category !== '' ||
    classId !== '' ||
    subjectId !== '';

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];

    if (activeType !== null && q !== '') {
      chips.push({
        key: 'q',
        label: `Name: ${q}`,
        onRemove: () => {
          setSearchInput('');
          navigate({ q: null }, { resetPage: true });
        },
      });
    }

    if (activeType !== null && status !== 'all') {
      chips.push({
        key: 'status',
        label: `Status: ${status === 'active' ? 'Active' : 'Inactive'}`,
        onRemove: () => navigate({ status: null }, { resetPage: true }),
      });
    }

    if (stateId !== '') {
      chips.push({
        key: 'state',
        label: `State: ${stateNames.get(stateId) ?? 'Selected state'}`,
        onRemove: () => navigate({ state_id: null }, { resetPage: true }),
      });
    }

    if (category !== '') {
      chips.push({
        key: 'category',
        label: `Category: ${category}`,
        onRemove: () => navigate({ category: null }, { resetPage: true }),
      });
    }

    if (classId !== '') {
      chips.push({
        key: 'class',
        label: `Class: ${classNames.get(classId) ?? 'Selected class'}`,
        onRemove: () => navigate({ class_id: null }, { resetPage: true }),
      });
    }

    if (subjectId !== '') {
      chips.push({
        key: 'subject',
        label: `Subject: ${subjectNames.get(subjectId) ?? 'Selected subject'}`,
        onRemove: () => navigate({ subject_id: null }, { resetPage: true }),
      });
    }

    return chips;
  }, [
    activeType,
    category,
    classId,
    classNames,
    navigate,
    q,
    stateId,
    stateNames,
    status,
    subjectId,
    subjectNames,
  ]);

  const sheetFilterCount =
    (activeType !== null && status !== 'all' ? 1 : 0) +
    (stateId === '' ? 0 : 1) +
    (category === '' ? 0 : 1) +
    (classId === '' ? 0 : 1) +
    (subjectId === '' ? 0 : 1);

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin', 'master'] }),
      queryClient.invalidateQueries({ queryKey: ['master'] }),
    ]);
  }

  const saveMutation = useMutation({
    mutationFn: async (input: {
      type: AdminMasterType;
      id: string | null;
      body: AdminMasterWriteRequest;
    }) =>
      input.id === null
        ? api.admin.master.create(input.type, input.body)
        : api.admin.master.update(input.type, input.id, input.body),
    onSuccess: refresh,
  });

  const toggleMutation = useMutation({
    mutationFn: async (input: { type: AdminMasterType; item: AdminMasterItem }) =>
      api.admin.master.update(input.type, input.item.id, { is_active: !input.item.is_active }),
    onSuccess: async (_data, input) => {
      showSuccess(
        `${input.item.name} ${input.item.is_active ? 'deactivated' : 'activated'}`,
        `${capitalise(tabLabels[input.type])} list updated.`,
      );
      await refresh();
    },
    onError: (error) => {
      showError(
        'Could not update master data',
        error instanceof ApiError ? error.message : 'The change could not be saved.',
      );
    },
  });

  const launchMutation = useMutation({
    mutationFn: async (item: AdminMasterItem) =>
      api.admin.master.update('district', item.id, { is_launched: item.is_launched !== true }),
    onSuccess: async (_data, item) => {
      showSuccess(
        `${item.name} ${item.is_launched === true ? 'marked not launched' : 'marked launched'}`,
        'District launch status updated.',
      );
      await refresh();
    },
    onError: (error) => {
      showError(
        'Could not update launch status',
        error instanceof ApiError ? error.message : 'The change could not be saved.',
      );
    },
  });

  const mappingMutation = useMutation({
    mutationFn: async (input: { classId: string; subjectId: string; remove: boolean }) =>
      input.remove
        ? api.admin.master.removeClassSubject(input.classId, input.subjectId)
        : api.admin.master.addClassSubject({
            class_id: input.classId,
            subject_id: input.subjectId,
          }),
    onSuccess: async (_data, input) => {
      showSuccess(
        input.remove ? 'Mapping removed' : 'Mapping added',
        input.remove
          ? 'The subject is no longer assigned to this class.'
          : 'The class now includes this subject.',
      );
      if (!input.remove) {
        setMappingSubjectId('');
      }
      await refresh();
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setFormErrors(fieldErrors(error));
        showError('Could not update the mapping', error.message);
      } else {
        showError('Could not update the mapping', 'The mapping could not be saved.');
      }
    },
  });

  function applyTab(next: MasterTab): void {
    setSearchInput('');
    setDraftStatus('all');
    setDraftStateId('');
    setDraftCategory('');
    setDraftClassId('');
    setDraftSubjectId('');
    navigate(
      {
        tab: next === 'board' ? null : next,
        q: null,
        status: null,
        state_id: null,
        category: null,
        class_id: null,
        subject_id: null,
      },
      { resetPage: true },
    );
  }

  function selectTab(next: MasterTab): void {
    if (next === activeTab) {
      return;
    }

    if (isFormDirty) {
      setPendingTab(next);
      setDiscardDialogOpen(true);
      return;
    }

    closeForm();
    applyTab(next);
  }

  function scrollToForm(): void {
    window.requestAnimationFrame(() => {
      document.getElementById('master-form-panel')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }

  function startAdd(): void {
    const snapshot: FormSnapshot = {
      name: '',
      displayOrder: '0',
      isActive: true,
      stateId: '',
      category: '',
      minMonths: '',
      isLaunched: false,
    };

    setEditingId(null);
    setName(snapshot.name);
    setDisplayOrder(snapshot.displayOrder);
    setIsActive(snapshot.isActive);
    setFormStateId(snapshot.stateId);
    setFormCategory(snapshot.category);
    setFormMinMonths(snapshot.minMonths);
    setFormLaunched(snapshot.isLaunched);
    setFormErrors({});
    setFormBaseline(snapshot);
    setFormOpen(true);
    scrollToForm();
  }

  function startEdit(item: AdminMasterItem): void {
    const snapshot: FormSnapshot = {
      name: item.name,
      displayOrder: String(item.display_order),
      isActive: item.is_active,
      stateId: item.state_id ?? '',
      category: item.category ?? '',
      minMonths:
        item.min_months === null || item.min_months === undefined ? '' : String(item.min_months),
      isLaunched: item.is_launched ?? false,
    };

    setEditingId(item.id);
    setName(snapshot.name);
    setDisplayOrder(snapshot.displayOrder);
    setIsActive(snapshot.isActive);
    setFormStateId(snapshot.stateId);
    setFormCategory(snapshot.category);
    setFormMinMonths(snapshot.minMonths);
    setFormLaunched(snapshot.isLaunched);
    setFormErrors({});
    setFormBaseline(snapshot);
    setFormOpen(true);
    scrollToForm();
  }

  function resetForm(): void {
    setEditingId(null);
    setName('');
    setDisplayOrder('0');
    setIsActive(true);
    setFormStateId('');
    setFormCategory('');
    setFormMinMonths('');
    setFormLaunched(false);
    setFormErrors({});
    setFormBaseline(null);
    setFormOpen(false);
    setDiscardDialogOpen(false);
    setPendingTab(null);
    window.requestAnimationFrame(() => {
      if (addButtonRef.current !== null) {
        addButtonRef.current.focus({ preventScroll: true });
        return;
      }

      document
        .querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')
        ?.focus({ preventScroll: true });
    });
  }

  function closeForm(): void {
    if (saveMutation.isPending) {
      return;
    }

    resetForm();
  }

  function requestCloseForm(): void {
    if (saveMutation.isPending) {
      return;
    }

    if (isFormDirty) {
      setPendingTab(null);
      setDiscardDialogOpen(true);
      return;
    }

    resetForm();
  }

  function confirmDiscardChanges(): void {
    const nextTab = pendingTab;

    resetForm();

    if (nextTab !== null) {
      applyTab(nextTab);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (activeType === null) {
      return;
    }

    const next: Record<string, string> = {};

    if (name.trim().length === 0) {
      next.name = `Enter the ${tabLabels[activeType]} name.`;
    }

    if (activeType === 'district' && formStateId === '') {
      next.state_id = 'Choose the parent state.';
    }

    if (activeType === 'qualification' && formCategory.trim().length === 0) {
      next.category = 'Enter the qualification category.';
    }

    let minMonths: number | undefined;

    if (activeType === 'experience_level') {
      const rawMinMonths = formMinMonths.trim();

      if (rawMinMonths === '') {
        if (editingId === null || isActive) {
          next.min_months = 'Enter the starting month. Use 0 for less than one year.';
        }
      } else {
        const parsedMinMonths = Number(rawMinMonths);

        if (
          !Number.isInteger(parsedMinMonths) ||
          parsedMinMonths < 0 ||
          parsedMinMonths > 1200
        ) {
          next.min_months = 'Enter a whole number of months from 0 to 1200.';
        } else {
          minMonths = parsedMinMonths;
        }
      }
    }

    const order = Number(displayOrder);

    if (!Number.isInteger(order) || order < 0 || order > 10000) {
      next.display_order = 'Enter a number from 0 to 10000.';
    }

    setFormErrors(next);

    if (Object.keys(next).length > 0) {
      revealFirstError(masterFormRef.current);
      return;
    }

    try {
      const label = capitalise(tabLabels[activeType]);
      await saveMutation.mutateAsync({
        type: activeType,
        id: editingId,
        body: {
          name: name.trim(),
          display_order: order,
          is_active: isActive,
          ...(activeType === 'district' ? { state_id: formStateId, is_launched: formLaunched } : {}),
          ...(activeType === 'qualification' ? { category: formCategory.trim() } : {}),
          ...(activeType === 'experience_level' && minMonths !== undefined
            ? { min_months: minMonths }
            : {}),
        },
      });
      showSuccess(
        editingId === null ? `${label} added` : `${label} updated`,
        `${name.trim()} saved.`,
      );
      resetForm();
    } catch (error) {
      if (error instanceof ApiError) {
        setFormErrors(fieldErrors(error));
        revealFirstError(masterFormRef.current);
        showError('Could not save the master data item', error.message);
      } else {
        showError('Could not save the master data item', 'Refresh the page and try again.');
      }
    }
  }

  async function handleAddMapping(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (mappingClassId === '' || mappingSubjectId === '') {
      setFormErrors({
        ...(mappingClassId === '' ? { class_id: 'Choose a class.' } : {}),
        ...(mappingSubjectId === '' ? { subject_id: 'Choose a subject.' } : {}),
      });
      return;
    }

    setFormErrors({});

    try {
      await mappingMutation.mutateAsync({
        classId: mappingClassId,
        subjectId: mappingSubjectId,
        remove: false,
      });
    } catch {
      return;
    }
  }

  function openFilterSheet(): void {
    setDraftStatus(status);
    setDraftStateId(stateId);
    setDraftCategory(category);
    setDraftClassId(classId);
    setDraftSubjectId(subjectId);
    setFilterSheetOpen(true);
  }

  const closeFilterSheet = useCallback(() => setFilterSheetOpen(false), []);
  const closeDeactivateDialog = useCallback(() => setPendingDeactivate(null), []);

  function applyFilterSheet(): void {
    if (activeTab === 'class_subjects') {
      navigate(
        {
          status: null,
          state_id: null,
          category: null,
          class_id: draftClassId === '' ? null : draftClassId,
          subject_id: draftSubjectId === '' ? null : draftSubjectId,
        },
        { resetPage: true },
      );
    } else {
      navigate(
        {
          status: draftStatus === 'all' ? null : draftStatus,
          state_id: activeTab === 'district' && draftStateId !== '' ? draftStateId : null,
          category: activeTab === 'qualification' && draftCategory !== '' ? draftCategory : null,
          class_id: null,
          subject_id: null,
        },
        { resetPage: true },
      );
    }

    closeFilterSheet();
  }

  function resetSheetFilters(): void {
    setDraftStatus('all');
    setDraftStateId('');
    setDraftCategory('');
    setDraftClassId('');
    setDraftSubjectId('');
  }

  function clearAllFilters(): void {
    setSearchInput('');
    resetSheetFilters();
    closeFilterSheet();
    navigate(
      {
        q: null,
        status: null,
        state_id: null,
        category: null,
        class_id: null,
        subject_id: null,
      },
      { resetPage: true },
    );
  }

  function changePage(nextPage: number): void {
    navigate({ page: nextPage <= 1 ? null : String(nextPage) });
  }

  function changePageSize(nextPageSize: string): void {
    navigate(
      { page_size: nextPageSize === String(PAGE_SIZE) ? null : nextPageSize },
      { resetPage: true },
    );
  }

  function requestToggle(item: AdminMasterItem): void {
    if (item.is_active) {
      setPendingDeactivate(item);
      return;
    }

    if (activeType !== null) {
      toggleMutation.mutate({ type: activeType, item });
    }
  }

  function confirmDeactivate(): void {
    if (pendingDeactivate === null || activeType === null) {
      return;
    }

    const item = pendingDeactivate;
    setPendingDeactivate(null);
    toggleMutation.mutate({ type: activeType, item });
  }

  function requestToggleLaunched(item: AdminMasterItem): void {
    if (launchMutation.isPending) {
      return;
    }

    launchMutation.mutate(item);
  }

  const currentTotal =
    activeTab === 'class_subjects' ? mappingQuery.data?.total : listQuery.data?.total;
  const currentIsFetching =
    activeTab === 'class_subjects' ? mappingQuery.isFetching : listQuery.isFetching;
  const currentIsPending =
    activeTab === 'class_subjects'
      ? mappingQuery.isPending && mappingQuery.data === undefined
      : listQuery.isPending && listQuery.data === undefined;
  const currentError = activeTab === 'class_subjects' ? mappingQuery.error : listQuery.error;
  const currentData = activeTab === 'class_subjects' ? mappingQuery.data : listQuery.data;
  const resultNoun =
    activeTab === 'class_subjects' ? 'class groups' : `${tabLabels[activeType ?? 'board']} values`;
  const totalPages =
    currentTotal === undefined ? 1 : Math.max(1, Math.ceil(currentTotal / pageSize));
  const isBeyondLast = currentTotal !== undefined && currentTotal > 0 && page > totalPages;
  const canGoPrevious =
    activeTab === 'class_subjects'
      ? (mappingQuery.data?.has_previous ?? false)
      : (listQuery.data?.has_previous ?? false);
  const canGoNext =
    activeTab === 'class_subjects'
      ? (mappingQuery.data?.has_next ?? false)
      : (listQuery.data?.has_next ?? false);
  const busyItemId = toggleMutation.isPending
    ? (toggleMutation.variables?.item.id ?? null)
    : launchMutation.isPending
      ? (launchMutation.variables?.id ?? null)
      : null;
  const removingKey =
    mappingMutation.isPending && mappingMutation.variables?.remove === true
      ? `${mappingMutation.variables.classId}:${mappingMutation.variables.subjectId}`
      : null;
  const saving = saveMutation.isPending || toggleMutation.isPending || launchMutation.isPending;

  const filterFields = (idPrefix: string, draft: boolean, layout: 'grid' | 'toolbar' = 'grid') => (
    <MasterFilterFields
      activeTab={activeTab}
      idPrefix={idPrefix}
      layout={layout}
      status={draft ? draftStatus : status}
      onStatusChange={(next) => {
        if (draft) {
          setDraftStatus(next);
        } else {
          navigate({ status: next === 'all' ? null : next }, { resetPage: true });
        }
      }}
      stateId={draft ? draftStateId : stateId}
      onStateIdChange={(next) => {
        if (draft) {
          setDraftStateId(next);
        } else {
          navigate({ state_id: next === '' ? null : next }, { resetPage: true });
        }
      }}
      states={stateOptions}
      category={draft ? draftCategory : category}
      onCategoryChange={(next) => {
        if (draft) {
          setDraftCategory(next);
        } else {
          navigate({ category: next === '' ? null : next }, { resetPage: true });
        }
      }}
      categories={categoryOptions}
      classId={draft ? draftClassId : classId}
      onClassIdChange={(next) => {
        if (draft) {
          setDraftClassId(next);
        } else {
          navigate({ class_id: next === '' ? null : next }, { resetPage: true });
        }
      }}
      classes={classes}
      subjectId={draft ? draftSubjectId : subjectId}
      onSubjectIdChange={(next) => {
        if (draft) {
          setDraftSubjectId(next);
        } else {
          navigate({ subject_id: next === '' ? null : next }, { resetPage: true });
        }
      }}
      subjects={subjects}
    />
  );

  return (
    <AppShell>
      <div className="space-y-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
              Admin
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
              Masters
            </h1>
            <p className="max-w-3xl text-base leading-7 text-ink-secondary">
              Manage the reference lists used by onboarding, requirements and filters. Deactivated
              values stay attached to existing records but disappear from new selections.
            </p>
          </div>
          {activeType !== null && !formOpen ? (
            <Button
              ref={addButtonRef}
              type="button"
              className="min-h-11 w-full sm:w-auto sm:shrink-0"
              onClick={startAdd}
            >
              <Plus aria-hidden="true" className="size-4" />
              Add {tabLabels[activeType]}
            </Button>
          ) : null}
        </header>

        <div className="relative">
          <div
            ref={tabsRef}
            aria-label="Master data lists"
            className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="tablist"
          >
            {tabs.map((tab) => (
              <button
                key={tab.key}
                aria-selected={activeTab === tab.key}
                className={cn(
                  'min-h-11 shrink-0 scroll-mx-4 rounded-control px-3 text-sm font-semibold transition-colors',
                  activeTab === tab.key
                    ? 'bg-primary text-ink-inverse'
                    : 'border border-line bg-surface text-ink-secondary hover:text-primary',
                )}
                role="tab"
                type="button"
                onClick={() => selectTab(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {tabEdges.start ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-canvas to-transparent"
            />
          ) : null}
          {tabEdges.end ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-canvas to-transparent"
            />
          ) : null}
        </div>

        <Card>
          <div className="space-y-3 p-3 sm:p-4">
            {activeType !== null ? (
              <div className="space-y-1.5">
                <Label htmlFor="master-search">Search {tabLabels[activeType]}</Label>
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                  />
                  <Input
                    id="master-search"
                    maxLength={100}
                    className="pl-9 pr-12 [&::-webkit-search-cancel-button]:hidden"
                    type="search"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder={`Find a ${tabLabels[activeType]}`}
                  />
                  {searchInput !== '' ? (
                    <button
                      type="button"
                      aria-label="Clear search"
                      className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-control text-ink-muted hover:text-ink"
                      onClick={() => {
                        setSearchInput('');
                        navigate({ q: null }, { resetPage: true });
                      }}
                    >
                      <X aria-hidden="true" className="size-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="hidden md:block">
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink"
                aria-expanded={desktopFiltersOpen}
                aria-controls="master-desktop-filters"
                onClick={() => setDesktopFiltersOpen((current) => !current)}
              >
                Filters
                {sheetFilterCount === 0 ? null : (
                  <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                    {sheetFilterCount}
                  </span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={`size-4 text-ink-muted transition-transform ${desktopFiltersOpen ? 'rotate-180' : ''}`}
                />
              </button>
              <div
                id="master-desktop-filters"
                hidden={!desktopFiltersOpen}
                className="mt-3 flex flex-wrap items-end gap-3"
              >
                {filterFields('filter', false, 'toolbar')}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 md:hidden"
                  onClick={openFilterSheet}
                >
                  Filters{sheetFilterCount === 0 ? '' : ` (${sheetFilterCount})`}
                </Button>
                {activeFilterChips.length > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11"
                    onClick={clearAllFilters}
                  >
                    Clear all
                  </Button>
                ) : null}
                {currentIsFetching && !currentIsPending ? (
                  <span
                    role="status"
                    className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted"
                  >
                    <Spinner className="size-3" />
                    Updating
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span aria-live="polite" className="text-sm text-ink-secondary">
                  {resultSummary(currentTotal, page, pageSize, resultNoun)}
                </span>
                <label
                  htmlFor="master-page-size"
                  className="flex items-center gap-2 text-xs font-semibold text-ink-secondary"
                >
                  Rows
                  <Select
                    id="master-page-size"
                    className="h-11 w-20"
                    value={String(pageSize)}
                    onChange={(event) => changePageSize(event.target.value)}
                  >
                    {PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </div>

            {activeFilterChips.length > 0 ? (
              <div className="flex flex-wrap gap-2" aria-label="Applied filters">
                {activeFilterChips.map((chip) => (
                  <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
                ))}
              </div>
            ) : null}
          </div>
        </Card>

        {optionsQuery.isError ? (
          <QueryError
            title="Could not load form options"
            message="The list can still load, but editing and adding may be incomplete until the master data options load."
            onRetry={() => void optionsQuery.refetch()}
          />
        ) : null}

        {activeType !== null ? (
          <>
            {formOpen ? (
              <Card
                id="master-form-panel"
                aria-labelledby="master-form-heading"
                className="scroll-mt-24"
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <h2 id="master-form-heading" className="text-lg font-semibold text-ink">
                        {editingId === null
                          ? `Add ${tabLabels[activeType]}`
                          : `Edit ${tabLabels[activeType]}`}
                      </h2>
                      <p className="text-sm text-ink-secondary">
                        Names are unique. Inactive values remain in historical references.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 shrink-0"
                      disabled={saving}
                      onClick={requestCloseForm}
                    >
                      <X aria-hidden="true" className="size-4" />
                      Close
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  <form
                    ref={masterFormRef}
                    className="space-y-5"
                    noValidate
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && !saveMutation.isPending) {
                        event.preventDefault();
                        requestCloseForm();
                      }
                    }}
                    onSubmit={(event) => void handleSave(event)}
                  >
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                      <FormField
                        id="master-name"
                        label="Name"
                        error={formErrors.name}
                        hint="Shown in onboarding, requirements and filters."
                        className="lg:col-span-2"
                      >
                        <Input
                          ref={nameInputRef}
                          maxLength={100}
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          placeholder={nameExamples[activeType]}
                        />
                      </FormField>

                      {activeType === 'district' ? (
                        <FormField
                          id="master-state"
                          label="State"
                          error={formErrors.state_id}
                          className="lg:col-span-2"
                        >
                          <SearchableSelect
                            emptyMessage="No states match your search."
                            options={states.map((state) => ({
                              value: state.id,
                              label: `${state.name}${state.is_active ? '' : ' (inactive)'}`,
                            }))}
                            placeholder="Choose a state"
                            searchPlaceholder="Search states"
                            value={formStateId}
                            onChange={setFormStateId}
                          />
                        </FormField>
                      ) : null}

                      {activeType === 'district' ? (
                        <div className="space-y-1.5 self-end lg:col-span-2">
                          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
                            <input checked={formLaunched} className="size-4" type="checkbox" onChange={(e) => setFormLaunched(e.target.checked)} />
                            Launched district
                          </label>
                          <p className="text-xs text-ink-muted">Only launched districts are treated as serviceable for PIN validation.</p>
                        </div>
                      ) : null}

                      {activeType === 'qualification' ? (
                        <FormField
                          id="master-category"
                          label="Category"
                          error={formErrors.category}
                          className="lg:col-span-2"
                        >
                          <Input
                            value={formCategory}
                            onChange={(event) => setFormCategory(event.target.value)}
                            placeholder="e.g. Graduation"
                          />
                        </FormField>
                      ) : null}

                      {activeType === 'experience_level' ? (
                        <FormField
                          id="master-min-months"
                          label="Starts at (months)"
                          error={formErrors.min_months}
                          hint="The next higher start ends this band. Use 0 for less than one year."
                          className="lg:col-span-2"
                        >
                          <Input
                            inputMode="numeric"
                            value={formMinMonths}
                            onChange={(event) => setFormMinMonths(event.target.value)}
                            placeholder="e.g. 24"
                          />
                        </FormField>
                      ) : null}

                      <FormField
                        id="master-order"
                        label="Display order"
                        error={formErrors.display_order}
                        hint="Lower numbers appear first."
                      >
                        <Input
                          inputMode="numeric"
                          value={displayOrder}
                          onChange={(event) => setDisplayOrder(event.target.value)}
                        />
                      </FormField>

                      <div className="space-y-1.5 self-end">
                        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
                          <input
                            checked={isActive}
                            className="size-4"
                            type="checkbox"
                            onChange={(event) => setIsActive(event.target.checked)}
                          />
                          Active
                        </label>
                        <p className="text-xs text-ink-muted">
                          Inactive values stay in historical records only.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <Button type="submit" loading={saving} className="min-h-11">
                        {editingId === null ? 'Add item' : 'Save changes'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        disabled={saving}
                        onClick={requestCloseForm}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            ) : null}

            {currentIsPending ? <LoadingPanel label="Loading master data" /> : null}

            {currentError !== null ? (
              <QueryError
                title="Could not load master data"
                message={
                  currentError instanceof ApiError
                    ? currentError.message
                    : 'Refresh the page and try again.'
                }
                onRetry={() => void listQuery.refetch()}
              />
            ) : null}

            {currentData !== undefined && activeType !== null ? (
              <MasterList
                activeType={activeType}
                items={listQuery.data?.items ?? []}
                stateNames={stateNames}
                hasFilters={hasFilters}
                searchTerm={q}
                busyItemId={busyItemId}
                isBeyondLast={isBeyondLast}
                lastPage={totalPages}
                onGoToLastPage={() => changePage(totalPages)}
                onResetFilters={clearAllFilters}
                onAdd={startAdd}
                onEdit={startEdit}
                onToggle={requestToggle}
                onToggleLaunched={requestToggleLaunched}
              />
            ) : null}
          </>
        ) : null}

        {activeTab === 'class_subjects' ? (
          <>
            <AddMappingCard
              classes={classes}
              subjects={subjects}
              classId={mappingClassId}
              subjectId={mappingSubjectId}
              errors={formErrors}
              adding={mappingMutation.isPending && mappingMutation.variables?.remove === false}
              onClassChange={setMappingClassId}
              onSubjectChange={setMappingSubjectId}
              onAdd={(event) => void handleAddMapping(event)}
            />

            {currentIsPending ? <LoadingPanel label="Loading class-subject mappings" /> : null}

            {currentError !== null ? (
              <QueryError
                title="Could not load class-subject mappings"
                message={
                  currentError instanceof ApiError
                    ? currentError.message
                    : 'Refresh the page and try again.'
                }
                onRetry={() => void mappingQuery.refetch()}
              />
            ) : null}

            {currentData !== undefined && activeTab === 'class_subjects' ? (
              <ClassSubjectList
                data={currentData as AdminMasterClassSubjectGroupPageResponse}
                hasFilters={hasFilters}
                removingKey={removingKey}
                isBeyondLast={isBeyondLast}
                lastPage={totalPages}
                onGoToLastPage={() => changePage(totalPages)}
                onResetFilters={clearAllFilters}
                onRemove={(classIdToRemove, subjectIdToRemove) => {
                  mappingMutation.mutate({
                    classId: classIdToRemove,
                    subjectId: subjectIdToRemove,
                    remove: true,
                  });
                }}
              />
            ) : null}
          </>
        ) : null}

        {!currentIsPending && currentTotal !== undefined && currentTotal > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-sm text-ink-secondary">
              Page {page} of {totalPages}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={!canGoPrevious}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={!canGoNext}
                onClick={() => changePage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <FilterSheet
        open={filterSheetOpen}
        title={`Filter ${tabLabels[activeTab]}`}
        onClose={closeFilterSheet}
        onSubmit={applyFilterSheet}
        onReset={resetSheetFilters}
      >
        {filterFields('sheet', true)}
      </FilterSheet>

      <ConfirmDialog
        open={discardDialogOpen}
        title="Discard unsaved changes?"
        description={`Your changes to this ${
          activeType === null ? 'item' : tabLabels[activeType]
        } will be lost.`}
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={confirmDiscardChanges}
        onCancel={() => {
          setDiscardDialogOpen(false);
          setPendingTab(null);
        }}
      />

      <ConfirmDialog
        open={pendingDeactivate !== null}
        title={
          pendingDeactivate === null ? 'Deactivate value?' : `Deactivate ${pendingDeactivate.name}?`
        }
        description="Inactive values stay attached to existing records but disappear from new selections."
        confirmLabel="Deactivate"
        tone="danger"
        onConfirm={confirmDeactivate}
        onCancel={closeDeactivateDialog}
      />
    </AppShell>
  );
}

export default function AdminMastersPage() {
  return (
    <RoleGuard role="admin">
      <Suspense fallback={<PageLoader label="Loading master data" />}>
        <AdminMastersContent />
      </Suspense>
    </RoleGuard>
  );
}
