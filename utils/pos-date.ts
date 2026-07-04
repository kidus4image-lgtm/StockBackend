export function parseFlexiblePosDate(value: Date | string | null | undefined): Date | undefined {
  if (!value) return undefined;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }

  const trimmed = String(value).trim();
  if (!trimmed || trimmed.toLowerCase() === 'invalid date') {
    return undefined;
  }

  const candidates = [
    trimmed,
    trimmed.replace(' ', 'T'),
    `${trimmed.replace(' ', 'T')}Z`,
  ];

  for (const candidate of candidates) {
    const date = new Date(candidate);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }

  return undefined;
}
