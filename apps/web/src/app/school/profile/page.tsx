'use client';

import { useQuery } from '@tanstack/react-query';
import { Building2, FileText, Mail, MapPin, Send } from 'lucide-react';
import { useState } from 'react';

import { AppShell } from '@/components/app-shell';
import { RoleGuard } from '@/components/auth-guard';
import { OnboardingSaveExitProvider } from '@/components/onboarding/save-exit';
import { SchoolContactVerification } from '@/components/school/school-contact-verification';
import { SchoolDocuments } from '@/components/school/school-documents';
import {
  SchoolProfileForm,
  type SchoolProfileSection,
} from '@/components/school/school-profile-form';
import { SchoolStatusCard } from '@/components/school/school-status-card';
import { SchoolSubmitPanel } from '@/components/school/school-submit-panel';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageLoader } from '@/components/ui/page-loader';
import { api } from '@/lib/api-client';
import { handleTabListKeyDown } from '@/lib/tab-keys';

type ProfileTab = 'identity' | 'location' | 'contact' | 'documents' | 'submit';

const profileTabs: { key: ProfileTab; label: string; icon: typeof Building2 }[] = [
  { key: 'identity', label: 'Identity', icon: Building2 },
  { key: 'location', label: 'Location', icon: MapPin },
  { key: 'contact', label: 'Contact', icon: Mail },
  { key: 'documents', label: 'Documents', icon: FileText },
  { key: 'submit', label: 'Submit', icon: Send },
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
    <div className="space-y-7">
      <header className="space-y-2.5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-text">
          School workspace
        </p>
        <h1 className="font-serif text-4xl font-semibold leading-tight text-primary">
          School profile
        </h1>
        <p className="max-w-3xl text-base leading-7 text-ink-secondary">
          Keep the identity, location and contact details accurate. Profile edits are allowed even
          while the account is blocked.
        </p>
      </header>

      <SchoolStatusCard school={school} showSteps={false} />

      <div className="sticky top-16 z-20 -mx-4 border-y border-white/80 bg-canvas/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div
          className="flex gap-1.5 overflow-x-auto rounded-card border border-line bg-surface/85 p-1.5 shadow-[0_8px_24px_rgb(15_23_42/0.05)] [scrollbar-width:none] sm:w-fit sm:max-w-full sm:overflow-visible [&::-webkit-scrollbar]:hidden"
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
          {profileTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;

            return (
              <Button
                key={item.key}
                type="button"
                variant={active ? 'secondary' : 'ghost'}
                size="sm"
                role="tab"
                id={`profile-tab-${item.key}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                aria-controls={
                  item.key === 'documents'
                    ? 'school-documents'
                    : item.key === 'submit'
                      ? 'school-submit'
                      : 'school-profile-details'
                }
                className="shrink-0 px-3.5 transition-none"
                leadingIcon={<Icon aria-hidden="true" className="size-4" />}
                onClick={() => selectTab(item.key)}
              >
                {item.label}
              </Button>
            );
          })}
        </div>
      </div>

      <div
        id="school-profile-details"
        role="tabpanel"
        aria-labelledby={`profile-tab-${profileSection}`}
        hidden={tab === 'documents' || tab === 'submit'}
        className="scroll-mt-40"
      >
        <SchoolProfileForm key={school.school_id} school={school} section={profileSection} />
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
        className="scroll-mt-40"
      >
        <SchoolDocuments school={school} />
      </div>
      <div
        id="school-submit"
        role="tabpanel"
        aria-labelledby="profile-tab-submit"
        hidden={tab !== 'submit'}
        className="scroll-mt-40"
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
