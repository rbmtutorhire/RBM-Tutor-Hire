const MAX_ENVIRONMENT_LABEL_LENGTH = 24;

export function resolveAdminEnvironmentLabel(value: string | undefined): string {
  const trimmed = value?.trim();

  if (trimmed === undefined || trimmed === '') {
    return 'Admin console';
  }

  switch (trimmed.toLowerCase()) {
    case 'local':
      return 'Local';
    case 'staging':
      return 'Staging';
    case 'production':
      return 'Production';
    default:
      return trimmed.length <= MAX_ENVIRONMENT_LABEL_LENGTH ? trimmed : 'Admin console';
  }
}

export function getAdminEnvironmentLabel(): string {
  return resolveAdminEnvironmentLabel(process.env.NEXT_PUBLIC_APP_ENV);
}
