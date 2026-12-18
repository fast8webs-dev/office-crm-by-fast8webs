import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { CurrencyCode } from '../types/crm';

export const PATTERNS = {
  id: /^[a-zA-Z0-9_\-]+$/,
  code: /^[A-Za-z0-9\-_]{2,20}$/,
  longCode: /^[A-Za-z0-9\-_]{2,40}$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  month: /^\d{4}-\d{2}$/,
  time: /^\d{2}:\d{2}$/,
};

export function sanitizeStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function clampNum(val: number | string | undefined | null, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

export function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function currentMonthISO(): string {
  return format(new Date(), 'yyyy-MM');
}

export function nowTimeHHMM(): string {
  return format(new Date(), 'HH:mm');
}

export function formatMoney(amount: number, currency: CurrencyCode = 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'PKR') {
    return `Rs. ${safe.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: safe % 1 === 0 ? 0 : 2,
  }).format(safe);
}

export function formatShortDate(isoDate?: string): string {
  if (!isoDate || !PATTERNS.date.test(isoDate)) return isoDate || '—';
  try {
    return format(parseISO(isoDate), 'MMM d, yyyy');
  } catch {
    return isoDate;
  }
}

export function calculateHours(checkIn?: string, checkOut?: string): number {
  if (!checkIn || !checkOut || !PATTERNS.time.test(checkIn) || !PATTERNS.time.test(checkOut)) {
    return 0;
  }
  const [inH, inM] = checkIn.split(':').map(Number);
  const [outH, outM] = checkOut.split(':').map(Number);
  let start = inH * 60 + inM;
  let end = outH * 60 + outM;
  if (end < start) {
    // Handle overnight shifts (e.g., 18:00 -> 03:00)
    end += 24 * 60;
  }
  const hours = (end - start) / 60;
  return Math.min(24, Math.max(0, Math.round(hours * 100) / 100));
}

export function getAgingDays(submittedDate?: string): number {
  if (!submittedDate || !PATTERNS.date.test(submittedDate)) return 0;
  try {
    return Math.max(0, differenceInCalendarDays(new Date(), parseISO(submittedDate)));
  } catch {
    return 0;
  }
}

export function getAgingBucket(days: number): '0-30' | '31-60' | '61-90' | '90+' {
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  return '90+';
}

export function isTimeLate(checkIn: string, shiftStart: string, graceMinutes: number): boolean {
  if (!PATTERNS.time.test(checkIn) || !PATTERNS.time.test(shiftStart)) return false;
  const [inH, inM] = checkIn.split(':').map(Number);
  const [stH, stM] = shiftStart.split(':').map(Number);
  return inH * 60 + inM > stH * 60 + stM + graceMinutes;
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number | undefined)[][]): void {
  const escape = (cell: string | number | undefined) => {
    const str = String(cell ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escape).join(','),
    ...rows.map((r) => r.map(escape).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const stamp = Date.now().toString(36);
  return `${prefix}-${stamp}-${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

export function humanizeLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'NA';
}
