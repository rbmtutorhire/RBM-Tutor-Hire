import type { SchoolSummary } from '@rbm/contracts';

import { Card, CardContent, CardHeader } from '@/components/ui/card';

const sections = [
  {
    id: 'school-profile-details',
    label: 'School details',
    description: 'Name, type, board, location and contact details.',
  },
  {
    id: 'school-contacts',
    label: 'Contact verification',
    description: 'Verify the phone and email the admin team reviews.',
  },
  {
    id: 'school-documents',
    label: 'Documents',
    description:
      'Registration certificate, board recognition, address proof and signatory ID.',
  },
  {
    id: 'school-submit',
    label: 'Resubmit',
    description: 'Send the corrected profile back to the admin team for review.',
  },
] as const;

export function SchoolCorrectionsPanel({ school }: { school: SchoolSummary }) {
  if (school.approval_status !== 'rejected') {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold text-ink">Corrections checklist</h2>
        <p className="text-sm text-ink-secondary">
          {school.rejection_reason === null
            ? 'The admin team asked for changes before approval. Work through the sections below.'
            : `Admin note: ${school.rejection_reason}`}
        </p>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {sections.map((section, index) => (
            <li
              key={section.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded-control border border-line p-3"
            >
              <div>
                <p className="text-sm font-semibold text-ink">
                  {index + 1}. {section.label}
                </p>
                <p className="text-sm text-ink-secondary">{section.description}</p>
              </div>
              <a
                className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
                href={`#${section.id}`}
              >
                Go to section
              </a>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
