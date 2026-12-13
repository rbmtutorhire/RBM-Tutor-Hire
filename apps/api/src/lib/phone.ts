const e164Pattern = /^\+[1-9][0-9]{7,14}$/;
const indiaCountryCode = '91';

function clean(value: string): string {
  return value.trim().replace(/[\s\-()._/]/g, '');
}

export function normalizePhoneE164(
  value: string | null | undefined,
  defaultCountryCode = indiaCountryCode,
): string | null {
  if (value == null) {
    return null;
  }

  const cleaned = clean(value);

  if (cleaned.length === 0) {
    return null;
  }

  if (cleaned.startsWith('+')) {
    const candidate = `+${cleaned.slice(1).replace(/\D/g, '')}`;
    return e164Pattern.test(candidate) ? candidate : null;
  }

  if (cleaned.startsWith('00')) {
    const candidate = `+${cleaned.slice(2)}`;
    return e164Pattern.test(candidate) ? candidate : null;
  }

  if (!/^[0-9]+$/.test(cleaned)) {
    return null;
  }

  let national = cleaned;

  if (national.length === 11 && national.startsWith('0')) {
    national = national.slice(1);
  }

  if (national.length === 10 && /^[6-9]/.test(national)) {
    return `+${defaultCountryCode}${national}`;
  }

  if (national.startsWith(defaultCountryCode) && national.length >= 11) {
    const candidate = `+${national}`;
    return e164Pattern.test(candidate) ? candidate : null;
  }

  return null;
}
