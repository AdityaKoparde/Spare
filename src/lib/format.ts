import type { CurrencyCode } from "@shared/types";

export function formatMoney(
  cents: number,
  currency: CurrencyCode,
  options: { alwaysCents?: boolean } = {},
): string {
  const showCents = options.alwaysCents ?? cents % 100 !== 0;
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function currencySymbol(currency: CurrencyCode): string {
  const parts = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  }).formatToParts(0);
  return parts.find((part) => part.type === "currency")?.value ?? currency;
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return "0%";
  return `${Math.round(fraction * 100)}%`;
}

export function formatDaysLeft(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "1 day";
  return `${days} days`;
}
