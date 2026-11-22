import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { AssetClass } from '../types/trading';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, options?: { compact?: boolean; signed?: boolean }): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : options?.signed && value > 0 ? '+' : '';

  if (options?.compact && abs >= 1000) {
    const k = abs / 1000;
    return `${sign}$${k >= 100 ? k.toFixed(0) : k.toFixed(1)}k`;
  }

  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPrice(price: number, assetClass: AssetClass, symbol?: string): string {
  if (assetClass === 'FOREX' || symbol?.includes('/')) {
    const hasFifthDecimal = Math.abs(price * 10000 - Math.round(price * 10000)) > 0.001;
    return price.toFixed(hasFifthDecimal ? 5 : 4);
  }
  return price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatPercent(value: number, signed = true): string {
  const sign = value < 0 ? '-' : signed && value > 0 ? '+' : '';
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

export function formatRMultiple(value: number): string {
  const sign = value < 0 ? '-' : value > 0 ? '+' : '';
  return `${sign}${Math.abs(value).toFixed(2)}R`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${Math.max(1, Math.round(seconds))}s`;
  }
  const mins = Math.floor(seconds / 60);
  if (mins < 60) {
    const remSec = Math.round(seconds % 60);
    return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTimeShort(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function toDateKey(isoOrDate: string | Date): string {
  if (typeof isoOrDate === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
    const d = new Date(isoOrDate);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const yyyy = isoOrDate.getFullYear();
  const mm = String(isoOrDate.getMonth() + 1).padStart(2, '0');
  const dd = String(isoOrDate.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getContractMultiplier(symbol: string, assetClass: AssetClass): number {
  const upper = symbol.toUpperCase();
  if (assetClass === 'FUTURES') {
    if (upper.startsWith('ES')) return 50;
    if (upper.startsWith('MES')) return 5;
    if (upper.startsWith('NQ')) return 20;
    if (upper.startsWith('MNQ')) return 2;
    if (upper.startsWith('CL')) return 1000;
    if (upper.startsWith('GC')) return 100;
    return 50;
  }
  if (assetClass === 'OPTIONS') return 100;
  if (assetClass === 'FOREX') return 100000; // standard lot units when quantity = lots
  return 1;
}
