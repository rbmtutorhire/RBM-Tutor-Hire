import type { WhatsappTagColor } from '@rbm/contracts';

export const TAG_COLORS: { value: WhatsappTagColor; label: string }[] = [
  { value: 'neutral', label: 'Neutral' },
  { value: 'primary', label: 'Blue' },
  { value: 'success', label: 'Green' },
  { value: 'warning', label: 'Orange' },
  { value: 'danger', label: 'Red' },
  { value: 'info', label: 'Indigo' },
  { value: 'accent', label: 'Amber' },
];

const CHIP_CLASSES: Record<WhatsappTagColor, string> = {
  neutral: 'border-line bg-subtle text-ink-secondary',
  primary: 'border-primary-soft bg-primary-soft text-primary',
  success: 'border-success-soft bg-success-soft text-success',
  warning: 'border-warning-soft bg-warning-soft text-warning',
  danger: 'border-danger-soft bg-danger-soft text-danger',
  info: 'border-info-soft bg-info-soft text-info',
  accent: 'border-accent-soft bg-accent-soft text-accent-text',
};

const DOT_CLASSES: Record<WhatsappTagColor, string> = {
  neutral: 'bg-ink-muted',
  primary: 'bg-primary',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  accent: 'bg-accent',
};

export function tagChipClasses(color: WhatsappTagColor | null | undefined): string {
  return color === null || color === undefined ? CHIP_CLASSES.neutral : CHIP_CLASSES[color];
}

export function tagDotClasses(color: WhatsappTagColor | null | undefined): string {
  return color === null || color === undefined ? DOT_CLASSES.neutral : DOT_CLASSES[color];
}
