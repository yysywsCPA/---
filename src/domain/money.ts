import type { Cents } from '@/data/types';

/** Parse a yuan string/number into integer cents. Returns null on invalid input. */
export function parseYuanToCents(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  let text = typeof input === 'number' ? (Number.isFinite(input) ? String(input) : '') : input.trim();
  text = text.replace(/^¥/, '').replace(/,/g, '').trim();
  if (!text) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}

export function centsToInput(cents: Cents | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toFixed(2);
}

export function formatCents(cents: Cents | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '¥0.00';
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}¥${whole}.${frac}`;
}

export function formatCentsPlain(cents: Cents | null | undefined): string {
  return formatCents(cents).replace('¥', '');
}
