function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function currentMonthLocal(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function currentDateLocal(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseMonth(month: string): { year: number; monthNumber: number } {
  const [year, monthNumber] = month.split("-").map(Number);
  return { year, monthNumber };
}

export function monthLabel(month: string): string {
  const { year, monthNumber } = parseMonth(month);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

export function shortMonthLabel(month: string): string {
  const { year, monthNumber } = parseMonth(month);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString(undefined, {
    month: "short",
    year: "numeric",
  });
}

export function shiftMonth(month: string, delta: number): string {
  const { year, monthNumber } = parseMonth(month);
  const date = new Date(year, monthNumber - 1 + delta, 1);
  return currentMonthLocal(date);
}

export function daysInMonth(month: string): number {
  const { year, monthNumber } = parseMonth(month);
  return new Date(year, monthNumber, 0).getDate();
}

export function defaultDateForMonth(month: string): string {
  const currentMonth = currentMonthLocal();
  if (month >= currentMonth) return currentDateLocal();
  return `${month}-01`;
}

export function parseDateOnly(dateOnly: string): Date {
  const [year, month, day] = dateOnly.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatExpenseDay(dateOnly: string): string {
  const date = parseDateOnly(dateOnly);
  const today = new Date();
  const todayLabel = currentDateLocal(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayLabel = currentDateLocal(yesterday);

  if (dateOnly === todayLabel) return "Today";
  if (dateOnly === yesterdayLabel) return "Yesterday";

  const includeYear = date.getFullYear() !== today.getFullYear();
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  });
}

export function daysLeftInMonth(month: string, now = new Date()): number {
  if (month !== currentMonthLocal(now)) return 0;
  return daysInMonth(month) - now.getDate();
}

export function elapsedDaysInMonth(month: string, now = new Date()): number {
  if (month === currentMonthLocal(now)) return Math.min(now.getDate(), daysInMonth(month));
  if (month > currentMonthLocal(now)) return 0;
  return daysInMonth(month);
}
