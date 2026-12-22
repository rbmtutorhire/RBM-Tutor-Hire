'use client';

import { useId } from 'react';

import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useWhatsappAccount } from '@/components/whatsapp/whatsapp-account-provider';
import { setWhatsappAudienceId } from '@/lib/api-client';

export function WhatsappAudienceSwitcher() {
  const inputId = useId();
  const { audiences, selectedAccountId, selectedAudienceId } = useWhatsappAccount();
  const options = audiences.map((audience) => ({
    value: audience.audience_id,
    label: `${audience.name}${audience.is_default ? ' (default)' : ''}${audience.is_active ? '' : ' (inactive)'}`,
  }));

  function switchAudience(audienceId: string): void {
    if (audienceId === selectedAudienceId || selectedAccountId === null) {
      return;
    }

    const audience = audiences.find((item) => item.audience_id === audienceId);

    if (audience === undefined) {
      return;
    }

    window.sessionStorage.setItem(
      `rbm:whatsapp-audience-id:${selectedAccountId}`,
      audience.audience_id,
    );
    const next = new URL(window.location.href);
    next.searchParams.set('audience', audience.audience_id);
    next.searchParams.delete('thread');
    setWhatsappAudienceId(audience.audience_id);
    window.location.assign(`${next.pathname}${next.search}${next.hash}`);
  }

  return (
    <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
      <Label htmlFor={inputId} className="shrink-0 text-xs font-semibold text-ink-secondary">
        Audience
      </Label>
      <SearchableSelect
        id={inputId}
        className="min-w-0 sm:w-52"
        value={selectedAudienceId ?? ''}
        options={options}
        onChange={switchAudience}
        placeholder="Select audience"
        searchPlaceholder="Search audiences"
        emptyMessage="No matching audiences."
      />
    </div>
  );
}
