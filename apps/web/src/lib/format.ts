const dateFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});
const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const digitsCache = new Map<string, number>();

export function currencyDigits(code: string): number {
  const cached = digitsCache.get(code);
  if (cached !== undefined) return cached;
  let digits = 2;
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  digitsCache.set(code, digits);
  return digits;
}

export function formatMoney(minor: string | number | null | undefined, currency: string): string {
  if (minor === null || minor === undefined || minor === '') return '—';
  const digits = currencyDigits(currency);
  const value = Number(minor) / 10 ** digits;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    }).format(value);
  } catch {
    return `${value.toFixed(digits)} ${currency}`;
  }
}

/** Parses a whole amount typed by a person into minor units, without floats. */
export function toMinor(input: string, currency: string): string | null {
  const digits = currencyDigits(currency);
  const cleaned = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{0,6})?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.split('.');
  if (fraction.length > digits) return null;
  const padded = fraction.padEnd(digits, '0');
  const value = `${whole}${padded}`.replace(/^0+(?=\d)/, '');
  return value === '' ? '0' : value;
}

/** Matches the reconciliation rule: round each quantity × unit price to minor units. */
export function lineSubtotalMinor(quantityThousandths: string, unitPriceMinor: string): bigint {
  return (BigInt(quantityThousandths) * BigInt(unitPriceMinor) + 500n) / 1000n;
}

/** Quantities are thousandths of the stated unit (`1.25` is sent as `1250`). */
export function toThousandths(input: string): string | null {
  const cleaned = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{0,3})?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.split('.');
  const value = `${whole}${fraction.padEnd(3, '0')}`.replace(/^0+(?=\d)/, '');
  return value === '' ? '0' : value;
}

export function formatQuantity(thousandths: string | number | null | undefined): string {
  if (thousandths === null || thousandths === undefined || thousandths === '') return '—';
  const value = Number(thousandths) / 1000;
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value);
}

export function parseDateOnly(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDateOnly(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return dateTimeFormatter.format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 60) return 'just now';
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86_400],
    ['week', 604_800],
    ['month', 2_629_800],
    ['year', 31_557_600]
  ];
  let chosen: [Intl.RelativeTimeFormatUnit, number] = units[0];
  for (const unit of units) if (absolute >= unit[1]) chosen = unit;
  const amount = Math.round(seconds / chosen[1]);
  if (Math.abs(amount) > 14 && chosen[0] === 'day') return formatDate(value);
  return relativeFormatter.format(amount, chosen[0]);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function shortId(value: string | null | undefined, length = 8): string {
  if (!value) return '—';
  return value.slice(0, length);
}

/** Shorten generated references for display only. The prefix is still searchable. */
export function displayOrderReference(reference: string): string {
  return /^PO-[0-9a-f]{32}$/i.test(reference) ? reference.slice(0, 11) : reference;
}

export function truncateMiddle(value: string, start = 8, end = 6): string {
  if (value.length <= start + end + 1) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function timezones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Africa/Lagos', 'America/New_York', 'Asia/Dubai', 'Europe/London'];
  }
}

export function currencies(): string[] {
  try {
    return Intl.supportedValuesOf('currency');
  } catch {
    return ['USD', 'EUR', 'GBP'];
  }
}
