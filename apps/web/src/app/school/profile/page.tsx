'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { OnboardingSaveExitProvider } from '@/components/onboarding/save-exit';
import { SchoolContactVerification } from '@/components/school/school-contact-verification';
import { SchoolCorrectionsPanel } from '@/components/school/school-corrections-panel';
import { SchoolDocuments } from '@/components/school/school-documents';
import {
  SchoolProfileForm,
  type SchoolProfileSection,
} from '@/components/school/school-profile-form';
import { SchoolStatusBanner } from '@/components/school/school-status-banner';
import { SchoolSubmitPanel } from '@/components/school/school-submit-panel';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { handleTabListKeyDown } from '@/lib/tab-keys';

type ProfileTab = 'identity' | 'location' | 'contact' | 'documents' | 'submit';

const profileTabs: { key: ProfileTab; label: string }[] = [
  { key: 'identity', label: 'Identity' },
  { key: 'location', label: 'Location' },
  { key: 'contact', label: 'Contact' },
  { key: 'documents', label: 'Documents' },
  { key: 'submit', label: 'Submit' },
];

function SchoolProfileContent() {
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me.get });
  const [tab, setTab] = useState<ProfileTab>('identity');
  const [profileSection, setProfileSection] = useState<SchoolProfileSection>('identity');

  function selectTab(next: ProfileTab): void {
    setTab(next);

    if (next === 'identity' || next === 'location' || next === 'contact') {
      setProfileSection(next);
    }
  }

  if (meQuery.isLoading) {
    return <PageLoader label="Loading school profile" />;
  }

  if (meQuery.isError) {
    return (
      <Alert variant="error" title="Could not load the school profile">
        Refresh the page and try again.
      </Alert>
    );
  }

  const school = meQuery.data?.school;

  if (school === undefined) {
    return (
      <Alert variant="error" title="School profile missing">
        Contact the admin team. Your account has no school profile row.
      </Alert>
    );
  }

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">School</p>
        <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
          School profile
        </h1>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          Keep the identity, location and contact details accurate. Profile edits are allowed even
          while the account is blocked.
        </p>
      </header>

      <SchoolStatusBanner school={school} />
      <SchoolCorrectionsPanel school={school} />

      <div className="sticky top-0 z-20 -mx-5 border-y border-line bg-canvas px-5 py-2">
        <div
          className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="School profile sections"
          onKeyDown={(event) =>
            handleTabListKeyDown(
              event,
              profileTabs.map((item) => item.key),
              tab,
              selectTab,
            )
          }
        >
          {profileTabs.map((item) => (
            <Button
              key={item.key}
              type="button"
              variant={tab === item.key ? 'secondary' : 'outline'}
              size="md"
              role="tab"
              id={`profile-tab-${item.key}`}
              aria-selected={tab === item.key}
              tabIndex={tab === item.key ? 0 : -1}
              aria-controls={
                item.key === 'documents'
                  ? 'school-documents'
                  : item.key === 'submit'
                    ? 'school-submit'
                    : 'school-profile-details'
              }
              className="shrink-0"
              onClick={() => selectTab(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      <div
        id="school-profile-details"
        role="tabpanel"
        aria-labelledby={`profile-tab-${profileSection}`}
        hidden={tab === 'documents' || tab === 'submit'}
        className="scroll-mt-24"
      >
        <SchoolProfileForm
          key={school.school_id}
          school={school}
          section={profileSection}
        />
        {tab === 'contact' ? (
          <div className="mt-6">
            <SchoolContactVerification school={school} />
          </div>
        ) : null}
      </div>
      <div
        id="school-documents"
        role="tabpanel"
        aria-labelledby="profile-tab-documents"
        hidden={tab !== 'documents'}
        className="scroll-mt-24"
      >
        <SchoolDocuments school={school} />
      </div>
      <div
        id="school-submit"
        role="tabpanel"
        aria-labelledby="profile-tab-submit"
        hidden={tab !== 'submit'}
        className="scroll-mt-24"
      >
        <SchoolSubmitPanel school={school} />
      </div>
    </div>
  );
}

export default function SchoolProfilePage() {
  return (
    <RoleGuard role="school">
      <OnboardingSaveExitProvider>
        <AppShell>
          <SchoolProfileContent />
        </AppShell>
      </OnboardingSaveExitProvider>
    </RoleGuard>
  );
}
