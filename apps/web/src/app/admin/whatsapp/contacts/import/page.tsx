'use client';

import type {
  WhatsappContactField,
  WhatsappImportCommitResponse,
  WhatsappImportMapping,
  WhatsappImportPreviewResponse,
} from '@rbm/contracts';
import { useMutation } from '@tanstack/react-query';
import { FileUp } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type DragEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { ImportTagsPicker } from '@/components/whatsapp/import-tags-picker';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { api, ApiError } from '@/lib/api-client';
import { CsvPreviewError, parseCsvPreview, type ParsedCsv } from '@/lib/csv-preview';
import { revealFirstError } from '@/lib/form-feedback';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 10_000;

const baseFields: readonly { key: WhatsappContactField; label: string; optional: boolean }[] = [
  { key: 'phone', label: 'Phone', optional: false },
  { key: 'full_name', label: 'Full name', optional: true },
  { key: 'email', label: 'Email', optional: true },
  { key: 'city', label: 'City', optional: true },
];

const reservedHeaders = new Set(['phone', 'full_name', 'email', 'city']);

type Step = 1 | 2 | 3 | 'result';

function pickHeader(headers: string[], patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = headers.find((header) => pattern.test(header));
    if (match !== undefined) {
      return match;
    }
  }

  return '';
}

function autoMapping(headers: string[]): Record<WhatsappContactField, string> {
  return {
    phone: pickHeader(headers, [/^phone$/i, /phone|mobile|whatsapp/i]),
    full_name: pickHeader(headers, [/^full.?name$/i, /^name$/i, /name/i]),
    email: pickHeader(headers, [/e-?mail/i]),
    city: pickHeader(headers, [/^city$/i, /city|town/i]),
  };
}

function apiMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The request could not be completed.';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function StepBadge({ step, current, label }: { step: number; current: boolean; label: string }) {
  return (
    <li
      aria-current={current ? 'step' : undefined}
      className={`flex items-center gap-2 text-sm ${current ? 'font-semibold text-ink' : 'text-ink-muted'}`}
    >
      <span
        className={`inline-flex size-7 items-center justify-center rounded-full border text-xs font-semibold ${
          current ? 'border-primary bg-primary text-ink-inverse' : 'border-line text-ink-muted'
        }`}
      >
        {step}
      </span>
      {label}
    </li>
  );
}

export default function WhatsAppContactImportPage() {
  const { selectedAudience } = useWhatsappAccount();
  const inactiveAudience = selectedAudience?.is_active === false;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<Record<WhatsappContactField, string>>({
    phone: '',
    full_name: '',
    email: '',
    city: '',
  });
  const [attributes, setAttributes] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [optIn, setOptIn] = useState(false);
  const [step, setStep] = useState<Step>(1);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<WhatsappImportCommitResponse | null>(null);

  useEffect(() => {
    if (fileError !== null) {
      revealFirstError(pageRef.current);
      window.setTimeout(() => fileInputRef.current?.focus({ preventScroll: true }), 0);
    }
  }, [fileError]);

  const previewMutation = useMutation({
    mutationFn: ({
      selectedFile,
      selectedMapping,
    }: {
      selectedFile: File;
      selectedMapping: WhatsappImportMapping;
    }) => api.admin.whatsapp.imports.preview(selectedFile, selectedMapping),
  });

  const commitMutation = useMutation({
    mutationFn: ({
      selectedFile,
      selectedMapping,
    }: {
      selectedFile: File;
      selectedMapping: WhatsappImportMapping;
    }) => api.admin.whatsapp.imports.commit(selectedFile, selectedMapping, optIn, tags),
    onSuccess: (data) => {
      setResult(data);
      setStep('result');
    },
  });

  const mappedHeaders = Object.values(mapping).filter((header) => header !== '');
  const duplicateMapping = new Set(mappedHeaders).size !== mappedHeaders.length;
  const remainingHeaders = csv?.headers.filter((header) => !mappedHeaders.includes(header)) ?? [];
  const attributeHeaders = remainingHeaders.filter((header) => !reservedHeaders.has(header));
  const selectedAttributes = attributes.filter((header) => attributeHeaders.includes(header));
  const mappingReady = mapping.phone !== '' && !duplicateMapping;
  const attributeLimitExceeded = selectedAttributes.length > 10;

  function buildMapping(): WhatsappImportMapping {
    const selected: Record<string, string> = {};

    for (const field of baseFields) {
      const header = mapping[field.key];

      if (header !== '') {
        selected[field.key] = header;
      }
    }

    for (const header of selectedAttributes) {
      selected[header] = header;
    }

    return selected;
  }

  function resetFileState(): void {
    if (fileInputRef.current !== null) {
      fileInputRef.current.value = '';
    }

    setFile(null);
    setCsv(null);
    setMapping({ phone: '', full_name: '', email: '', city: '' });
    setAttributes([]);
    setTags([]);
    setOptIn(false);
    setStep(1);
    setFileError(null);
    setResult(null);
    previewMutation.reset();
    commitMutation.reset();
  }

  async function acceptFile(selected: File): Promise<void> {
    if (inactiveAudience) {
      return;
    }

    if (fileInputRef.current !== null) {
      fileInputRef.current.value = '';
    }

    previewMutation.reset();
    commitMutation.reset();
    setResult(null);
    setAttributes([]);
    setOptIn(false);
    setStep(1);

    if (!selected.name.toLowerCase().endsWith('.csv')) {
      setFile(null);
      setCsv(null);
      setFileError('Choose a file with a .csv extension.');
      return;
    }

    if (selected.size > MAX_BYTES) {
      setFile(null);
      setCsv(null);
      setFileError('The CSV must be 5 MB or smaller.');
      return;
    }

    try {
      const text = await selected.text();
      const parsed = parseCsvPreview(text);

      if (parsed.rows.length === 0) {
        setFile(null);
        setCsv(null);
        setFileError('The CSV has a header row but no contact rows.');
        return;
      }

      if (parsed.rows.length > MAX_ROWS) {
        setFile(null);
        setCsv(null);
        setFileError('The CSV must contain 10,000 rows or fewer.');
        return;
      }

      setFile(selected);
      setCsv(parsed);
      setMapping(autoMapping(parsed.headers));
      setFileError(null);
      setStep(1);
    } catch (error) {
      setFile(null);
      setCsv(null);
      setFileError(error instanceof CsvPreviewError ? error.message : 'The CSV could not be read.');
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>): void {
    event.preventDefault();
    setDragging(false);

    if (inactiveAudience) {
      return;
    }

    const selected = event.dataTransfer.files[0];

    if (selected !== undefined) {
      void acceptFile(selected);
    }
  }

  function goToPreview(): void {
    if (
      inactiveAudience ||
      file === null ||
      !mappingReady ||
      attributeLimitExceeded ||
      tags.length === 0
    ) {
      return;
    }

    setStep(3);
    previewMutation.mutate({ selectedFile: file, selectedMapping: buildMapping() });
  }

  function commitImport(): void {
    if (
      inactiveAudience ||
      file === null ||
      !mappingReady ||
      attributeLimitExceeded ||
      tags.length === 0
    ) {
      return;
    }

    commitMutation.mutate({ selectedFile: file, selectedMapping: buildMapping() });
  }

  const preview: WhatsappImportPreviewResponse | undefined = previewMutation.data;

  return (
    <RoleGuard role="admin">
      <AppShell>
        <div ref={pageRef} className="space-y-6">
          <header className="space-y-2">
            <Link
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
              href="/admin/whatsapp/contacts"
            >
              Back to contacts
            </Link>
            <h1 className="text-2xl font-semibold text-ink">Import contacts</h1>
            <p className="text-sm text-ink-secondary">
              Upload, map columns and preview the import before saving any contacts.
            </p>
          </header>

          {inactiveAudience ? (
            <Alert variant="warning" title="This audience is inactive">
              Imports into an inactive audience are blocked. Reactivate it in Settings or choose
              another audience from the header.
            </Alert>
          ) : null}

          <ol className="flex flex-wrap gap-x-6 gap-y-3" aria-label="Import steps">
            <StepBadge step={1} current={step === 1} label="Upload" />
            <StepBadge step={2} current={step === 2} label="Map columns" />
            <StepBadge
              step={3}
              current={step === 3 || step === 'result'}
              label="Preview and import"
            />
          </ol>

          {step === 1 ? (
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-ink">Upload CSV</h2>
              </CardHeader>
              <CardContent className="space-y-4">
                <label
                  htmlFor="contact-csv"
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  aria-disabled={inactiveAudience}
                  className={`flex flex-col items-center justify-center gap-3 rounded-card border-2 border-dashed px-5 py-12 text-center ${
                    inactiveAudience
                      ? 'cursor-not-allowed border-line bg-subtle/40 opacity-60'
                      : dragging
                        ? 'cursor-pointer border-primary bg-primary-soft'
                        : 'cursor-pointer border-line-strong bg-subtle/40'
                  }`}
                >
                  <FileUp aria-hidden="true" className="size-8 text-primary" />
                  <span className="text-sm font-semibold text-ink">
                    Drop a CSV here or choose a file
                  </span>
                  <span className="text-xs text-ink-muted">
                    .csv only, up to 5 MB and 10,000 rows.
                  </span>
                  <input
                    ref={fileInputRef}
                    id="contact-csv"
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    disabled={inactiveAudience}
                    onChange={(event) => {
                      const selected = event.target.files?.[0];

                      if (selected !== undefined) {
                        void acceptFile(selected);
                      }
                    }}
                  />
                  <span className="inline-flex min-h-11 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-semibold text-ink">
                    Choose file
                  </span>
                </label>

                {file !== null && csv !== null ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line px-4 py-3 text-sm">
                    <div>
                      <p className="font-semibold text-ink">{file.name}</p>
                      <p className="text-ink-secondary">
                        {formatBytes(file.size)} - {csv.rows.length} data rows -{' '}
                        {csv.headers.length} columns
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        onClick={resetFileState}
                      >
                        Remove
                      </Button>
                      <Button
                        type="button"
                        className="min-h-11"
                        disabled={inactiveAudience}
                        onClick={() => setStep(2)}
                      >
                        Continue
                      </Button>
                    </div>
                  </div>
                ) : null}

                <ImportTagsPicker
                  value={tags}
                  onChange={setTags}
                  disabled={file === null || csv === null}
                />

                {fileError !== null ? (
                  <Alert variant="error" title="File not accepted">
                    {fileError}
                  </Alert>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {step === 2 && csv !== null ? (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Map columns</h2>
                  <p className="text-sm text-ink-secondary">
                    Choose which CSV column supplies each contact field. Phone is required.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {baseFields.map((field) => {
                      const usedByOther = Object.entries(mapping)
                        .filter(([key]) => key !== field.key)
                        .map(([, header]) => header)
                        .filter((header) => header !== '');

                      return (
                        <FormField
                          key={field.key}
                          id={`mapping-${field.key}`}
                          label={field.label}
                          optional={field.optional}
                          error={
                            field.key === 'phone' && mapping.phone === ''
                              ? 'Choose the phone column.'
                              : undefined
                          }
                        >
                          <Select
                            id={`mapping-${field.key}`}
                            value={mapping[field.key]}
                            onChange={(event) =>
                              setMapping((current) => ({
                                ...current,
                                [field.key]: event.target.value,
                              }))
                            }
                          >
                            <option value="">
                              {field.optional ? 'Not mapped' : 'Select a column'}
                            </option>
                            {csv.headers.map((header) => (
                              <option
                                key={header}
                                value={header}
                                disabled={usedByOther.includes(header)}
                              >
                                {header}
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">Attributes</h3>
                      <p className="text-sm text-ink-secondary">
                        Extra CSV columns can be stored as contact attributes. Up to 10 are allowed.
                      </p>
                    </div>
                    {attributeHeaders.length === 0 ? (
                      <p className="text-sm text-ink-muted">No other columns are available.</p>
                    ) : (
                      <ul className="grid gap-2 sm:grid-cols-2">
                        {attributeHeaders.map((header) => (
                          <li key={header}>
                            <label className="flex min-h-11 items-center gap-3 rounded-control border border-line px-3 text-sm text-ink">
                              <input
                                type="checkbox"
                                className="size-5 rounded border-line-strong"
                                checked={selectedAttributes.includes(header)}
                                onChange={(event) =>
                                  setAttributes((current) =>
                                    event.target.checked
                                      ? [...current, header]
                                      : current.filter((item) => item !== header),
                                  )
                                }
                              />
                              {header}
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-xs text-ink-muted">
                      {selectedAttributes.length} of 10 attribute columns selected.
                    </p>
                  </div>

                  {attributeLimitExceeded ? (
                    <Alert variant="error" title="Too many attributes">
                      Select 10 or fewer extra columns.
                    </Alert>
                  ) : null}

                  {duplicateMapping ? (
                    <Alert variant="error" title="A column is mapped twice">
                      Choose a different CSV column for each contact field.
                    </Alert>
                  ) : null}

                  <div className="overflow-x-auto rounded-control border border-line">
                    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                      <thead className="bg-subtle/60 text-xs uppercase tracking-wide text-ink-muted">
                        <tr>
                          {csv.headers.map((header) => (
                            <th key={header} scope="col" className="whitespace-nowrap px-3 py-2">
                              {header}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {csv.rows.slice(0, 5).map((row, rowIndex) => (
                          <tr key={rowIndex} className="border-t border-line">
                            {csv.headers.map((header, index) => (
                              <td
                                key={header}
                                className="max-w-56 truncate px-3 py-2 text-ink-secondary"
                              >
                                {row[index] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-ink-muted">Showing the first 5 data rows.</p>
                </CardContent>
              </Card>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setStep(1)}
                >
                  Back
                </Button>
                <div className="flex flex-col items-end gap-1">
                  {tags.length === 0 ? (
                    <p role="alert" className="text-sm text-danger">
                      Add at least one tag on the Upload step before previewing.
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={
                      inactiveAudience ||
                      !mappingReady ||
                      attributeLimitExceeded ||
                      tags.length === 0
                    }
                    onClick={goToPreview}
                  >
                    Preview import
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {step === 3 && file !== null ? (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <h2 className="text-base font-semibold text-ink">Preview and import</h2>
                  <p className="text-sm text-ink-secondary">
                    Preview writes nothing. Import re-uploads {file.name} and saves the good rows.
                  </p>
                </CardHeader>
                <CardContent className="space-y-5">
                  <ImportTagsPicker value={tags} onChange={setTags} />

                  {tags.length === 0 ? (
                    <Alert variant="warning" title="A tag is required">
                      Add at least one tag before importing these contacts.
                    </Alert>
                  ) : null}

                  {previewMutation.isPending ? (
                    <div className="flex justify-center py-12">
                      <Spinner className="size-6" />
                    </div>
                  ) : previewMutation.isError ? (
                    <Alert
                      variant="error"
                      title={
                        previewMutation.error instanceof ApiError &&
                        previewMutation.error.code === 'IMPORT_IN_PROGRESS'
                          ? 'Another import is running'
                          : 'Preview failed'
                      }
                    >
                      <p>{apiMessage(previewMutation.error)}</p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-3 min-h-11"
                        onClick={goToPreview}
                      >
                        Retry preview
                      </Button>
                    </Alert>
                  ) : preview !== undefined ? (
                    <>
                      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {[
                          ['Rows', preview.rows_total],
                          ['Importable', preview.importable],
                          ['Duplicates in file', preview.duplicates_in_file],
                          ['Existing contacts', preview.duplicates_existing],
                          ['Invalid', preview.invalid],
                          ['Missing name', preview.missing_name],
                          ['No opt-in', preview.no_opt_in],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-control border border-line p-3">
                            <dt className="text-xs text-ink-muted">{label}</dt>
                            <dd className="text-lg font-semibold text-ink">{value}</dd>
                          </div>
                        ))}
                      </dl>

                      <Alert variant="warning" title="Consent is not implied">
                        Existing phone numbers and later duplicates in the file are skipped, never
                        updated. {preview.no_opt_in} importable contacts have no marketing opt-in
                        recorded.
                      </Alert>

                      <label className="flex items-start gap-3 rounded-card border border-line p-4 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-5 rounded border-line-strong"
                          checked={optIn}
                          onChange={(event) => setOptIn(event.target.checked)}
                        />
                        <span>
                          <span className="block font-semibold text-ink">
                            Mark newly created contacts as opted in
                          </span>
                          <span className="block text-ink-secondary">
                            Only apply this when these contacts gave consent. It does not update
                            existing contacts.
                          </span>
                        </span>
                      </label>

                      {preview.sample.length > 0 ? (
                        <div className="space-y-2">
                          <h3 className="text-sm font-semibold text-ink">Importable sample</h3>
                          <ul className="divide-y divide-line rounded-control border border-line text-sm">
                            {preview.sample.map((row) => (
                              <li
                                key={row.phone_e164}
                                className="flex flex-wrap justify-between gap-2 px-3 py-2"
                              >
                                <span className="font-semibold text-ink">{row.full_name}</span>
                                <span className="text-ink-secondary">{row.phone_e164}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}

                      {preview.rejected.length > 0 ? (
                        <div className="space-y-2">
                          <h3 className="text-sm font-semibold text-ink">
                            Skipped and rejected rows
                          </h3>
                          <div className="max-h-72 overflow-auto rounded-control border border-line">
                            <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                              <thead className="sticky top-0 bg-subtle text-xs uppercase tracking-wide text-ink-muted">
                                <tr>
                                  <th scope="col" className="px-3 py-2">
                                    Row
                                  </th>
                                  <th scope="col" className="px-3 py-2">
                                    Phone
                                  </th>
                                  <th scope="col" className="px-3 py-2">
                                    Reason
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {preview.rejected.map((row) => (
                                  <tr
                                    key={`${row.row}-${row.reason}`}
                                    className="border-t border-line"
                                  >
                                    <td className="px-3 py-2 text-ink-secondary">{row.row}</td>
                                    <td className="px-3 py-2 text-ink-secondary">
                                      {row.phone ?? 'None'}
                                    </td>
                                    <td className="px-3 py-2 text-ink-secondary">
                                      {row.reason.replaceAll('_', ' ').toLowerCase()}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : null}

                      {commitMutation.isError ? (
                        <Alert variant="error" title="Import failed">
                          <p>{apiMessage(commitMutation.error)}</p>
                        </Alert>
                      ) : null}
                    </>
                  ) : null}
                </CardContent>
              </Card>

              <div className="flex flex-wrap justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setStep(2)}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  className="min-h-11"
                  loading={commitMutation.isPending}
                  disabled={
                    inactiveAudience ||
                    preview === undefined ||
                    previewMutation.isPending ||
                    previewMutation.isError ||
                    commitMutation.isPending ||
                    preview.importable === 0 ||
                    tags.length === 0
                  }
                  onClick={commitImport}
                >
                  Import {preview?.importable ?? 0} contacts
                </Button>
              </div>
            </div>
          ) : null}

          {step === 'result' && result !== null ? (
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-ink">Import complete</h2>
              </CardHeader>
              <CardContent className="space-y-5">
                <dl className="grid grid-cols-3 gap-3">
                  {[
                    ['Imported', result.imported],
                    ['Skipped', result.skipped],
                    ['Invalid', result.invalid],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-control border border-line p-3">
                      <dt className="text-xs text-ink-muted">{label}</dt>
                      <dd className="text-2xl font-semibold text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>

                <div className="space-y-2 rounded-control border border-line bg-subtle/40 p-3 text-sm">
                  <p className="text-ink-secondary">
                    <span className="font-semibold text-ink">Skipped</span> rows are duplicates in
                    the file or existing contacts.{' '}
                    <span className="font-semibold text-ink">Invalid</span> rows have a missing name
                    or an unusable phone. The table below lists both, with the reason, and none of
                    them were imported.
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-ink">Tags applied</h3>
                  {result.tags.length === 0 ? (
                    <p className="text-sm text-ink-muted">No tags were added by this import.</p>
                  ) : (
                    <ul className="flex flex-wrap gap-2" aria-label="Tags applied">
                      {result.tags.map((tag) => (
                        <li
                          key={tag}
                          className="rounded-full border border-line bg-subtle px-3 py-1 text-xs font-medium text-ink"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {result.rejected.length > 0 ? (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-ink">Skipped and rejected rows</h3>
                    <div className="max-h-72 overflow-auto rounded-control border border-line">
                      <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                        <thead className="sticky top-0 bg-subtle text-xs uppercase tracking-wide text-ink-muted">
                          <tr>
                            <th scope="col" className="px-3 py-2">
                              Row
                            </th>
                            <th scope="col" className="px-3 py-2">
                              Phone
                            </th>
                            <th scope="col" className="px-3 py-2">
                              Reason
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {result.rejected.map((row) => (
                            <tr key={`${row.row}-${row.reason}`} className="border-t border-line">
                              <td className="px-3 py-2 text-ink-secondary">{row.row}</td>
                              <td className="px-3 py-2 text-ink-secondary">
                                {row.phone ?? 'None'}
                              </td>
                              <td className="px-3 py-2 text-ink-secondary">
                                {row.reason.replaceAll('_', ' ').toLowerCase()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-3">
                  <Link
                    className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-semibold text-accent-contrast"
                    href="/admin/whatsapp/contacts"
                  >
                    Go to contacts
                  </Link>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    onClick={resetFileState}
                  >
                    Import another file
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </AppShell>
    </RoleGuard>
  );
}
