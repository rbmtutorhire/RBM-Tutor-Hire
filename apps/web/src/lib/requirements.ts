export function salaryLabel(minimum: number, maximum: number): string {
  if (maximum > 0 && maximum !== minimum) {
    return `INR ${minimum.toLocaleString('en-IN')} - ${maximum.toLocaleString('en-IN')}`;
  }

  return `INR ${minimum.toLocaleString('en-IN')}`;
}

export function requirementDate(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(iso));
}
