import type { WhatsappCampaign } from '@rbm/contracts';

const statusStyles: Record<WhatsappCampaign['status'], string> = {
  draft: 'bg-subtle text-ink-secondary',
  scheduled: 'bg-info-soft text-info',
  running: 'bg-primary-soft text-primary',
  paused: 'bg-warning-soft text-warning',
  completed: 'bg-success-soft text-success',
  cancelled: 'bg-subtle text-ink-muted',
  failed: 'bg-danger-soft text-danger',
};

const statusLabels: Record<WhatsappCampaign['status'], string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  running: 'Running',
  paused: 'Paused',
  completed: 'Completed',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

export function optionalCampaignNote(campaign: WhatsappCampaign): string | null {
  if (campaign.status === 'paused') {
    if (campaign.paused_reason === 'quality_guard') {
      return 'Paused - number health';
    }

    if (campaign.paused_reason === 'usage_guard') {
      return 'Paused - daily limit';
    }

    return 'Paused by operator';
  }

  if (campaign.status === 'scheduled' && campaign.waiting_reason !== null) {
    return campaign.waiting_reason === 'quality_guard'
      ? 'Waiting - number health'
      : 'Waiting - daily limit';
  }

  return null;
}

export function CampaignStatusPill({ campaign }: { campaign: WhatsappCampaign }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyles[campaign.status]}`}
    >
      {statusLabels[campaign.status]}
    </span>
  );
}

export function CampaignNoteBadge({ campaign }: { campaign: WhatsappCampaign }) {
  const note = optionalCampaignNote(campaign);

  if (note === null) {
    return null;
  }

  const warning = campaign.status === 'paused' || campaign.waiting_reason !== null;

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        warning ? 'bg-warning-soft text-warning' : 'bg-subtle text-ink-secondary'
      }`}
    >
      {note}
    </span>
  );
}
