import type {
  ActivityLogEntry,
  AppSettings,
  ExpenseCategory,
  ExpenseRecord,
  Household,
} from '../types/expense';

/**
 * Returns local calendar date formatted as YYYY-MM-DD.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a YYYY-MM-DD string as DD-MM-YYYY.
 */
export function formatDateDDMMYYYY(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const [y, m, d] = parts;
    return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Formats a Date or ISO timestamp strictly as DD-MM-YYYY.
 */
export function formatTimestampDateDDMMYYYY(input: Date | string): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
}

/**
 * Formats a Date or ISO timestamp strictly as HH-MM-SS AM/PM (12-hour format).
 */
export function formatTime12Hour(input: Date | string): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '12-00-00 AM';

  const rawHours = d.getHours();
  const ampm = rawHours >= 12 ? 'PM' : 'AM';
  const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const hh = String(hours12).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');

  return `${hh}-${mm}-${ss} ${ampm}`;
}

/**
 * Formats a Date or ISO timestamp strictly as DD-MM-YYYY HH-MM-SS AM/PM (12-hour format).
 */
export function formatDateTime12Hour(input: Date | string): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);

  return `${formatTimestampDateDDMMYYYY(d)} ${formatTime12Hour(d)}`;
}

/**
 * Formats an expense entry using its expense date (DD-MM-YYYY) and logged time (HH-MM-SS AM/PM).
 */
export function formatEntryDateTime12Hour(record: { date: string; createdAt: string }): string {
  const datePart = formatDateDDMMYYYY(record.date);
  return `${datePart} ${formatTime12Hour(record.createdAt)}`;
}

/**
 * Returns Day 1 of the current calendar month as YYYY-MM-DD.
 */
export function getDefaultCycleStartDate(reference: Date = new Date()): string {
  const firstDay = new Date(reference.getFullYear(), reference.getMonth(), 1);
  return getLocalDateString(firstDay);
}

/**
 * Returns the last day of the current calendar month as YYYY-MM-DD.
 */
export function getDefaultCycleEndDate(reference: Date = new Date()): string {
  const lastDay = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  return getLocalDateString(lastDay);
}

/**
 * Computes the start of the active monthly cycle (1st of month if cycleEndDate is month-end,
 * or same day previous month + 1 day otherwise).
 */
export function getCycleStartDate(cycleEndDateStr: string): string {
  const [y, m, d] = cycleEndDateStr.split('-').map(Number);
  if (!y || !m || !d) return getLocalDateString(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const endDate = new Date(y, m - 1, d);
  const nextDay = new Date(y, m - 1, d + 1);
  if (nextDay.getDate() === 1) {
    return getLocalDateString(new Date(y, m - 1, 1));
  }
  const startDate = new Date(endDate.getFullYear(), endDate.getMonth() - 1, endDate.getDate() + 1);
  return getLocalDateString(startDate);
}

function parseLocalMidnight(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function daysBetween(startDateStr: string, endDateStr: string): number {
  const start = parseLocalMidnight(startDateStr);
  const end = parseLocalMidnight(endDateStr);
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round((end.getTime() - start.getTime()) / msPerDay);
}

export function getDaysRemaining(cycleEndDateStr: string, todayStr: string = getLocalDateString()): number {
  return Math.max(1, daysBetween(todayStr, cycleEndDateStr) + 1);
}

export function formatINR(amount: number, options?: { showDecimalsIfWhole?: boolean; includeSymbol?: boolean }): string {
  const includeSymbol = options?.includeSymbol ?? true;
  const showDecimalsIfWhole = options?.showDecimalsIfWhole ?? false;
  const isNegative = amount < 0;
  const absVal = Math.abs(Number.isFinite(amount) ? amount : 0);

  const hasFraction = Math.abs(absVal - Math.round(absVal)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimalsIfWhole || hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(absVal);

  const prefix = isNegative ? '-' : '';
  return includeSymbol ? `${prefix}₹${formatted}` : `${prefix}${formatted}`;
}

export function formatRawINRDisplay(raw: string): string {
  if (!raw) return '0';
  const hasDot = raw.includes('.');
  const [intPartRaw, decPartRaw = ''] = raw.split('.');
  const intNum = parseInt(intPartRaw || '0', 10);
  const formattedInt = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Number.isFinite(intNum) ? intNum : 0);

  if (hasDot) {
    return `${formattedInt}.${decPartRaw}`;
  }
  return formattedInt;
}

export interface HomeAllowanceSummary {
  home: Household;
  monthlyBudget: number;
  daysRemaining: number;
  cycleSpend: number;
  todaysSpend: number;
  remainingBudget: number;
  startOfDayQuota: number;
  dailyAllowance: number;
  percentUsed: number;
}

/**
 * Dynamic Daily Allowance Engine:
 * daysRemaining = Math.max(1, daysBetween(today, cycleEndDate) + 1)
 * dailyAllowance = Math.max(0, (remainingBudget + todaysSpend) / daysRemaining) - todaysSpend
 */
export function computeHomeAllowance(
  home: Household,
  expenses: ExpenseRecord[],
  settings: AppSettings,
  draft?: { amount: number; home: Household; date: string }
): HomeAllowanceSummary {
  const todayStr = getLocalDateString();
  const cycleEndStr = settings.cycleEndDate || getDefaultCycleEndDate();
  const cycleStartStr = settings.cycleStartDate || getCycleStartDate(cycleEndStr);
  const daysRemaining = getDaysRemaining(cycleEndStr, todayStr);
  const homeConfig = settings.homes.find((h) => h.name === home);
  const monthlyBudget = Math.max(0, homeConfig?.monthlyBudget ?? 0);

  let cycleSpend = 0;
  let todaysSpend = 0;

  for (const exp of expenses) {
    if (exp.home !== home) continue;
    if (exp.date >= cycleStartStr && exp.date <= cycleEndStr) {
      cycleSpend += exp.amount;
    }
    if (exp.date === todayStr) {
      todaysSpend += exp.amount;
    }
  }

  if (draft && draft.home === home && draft.amount > 0) {
    if (draft.date >= cycleStartStr && draft.date <= cycleEndStr) {
      cycleSpend += draft.amount;
    }
    if (draft.date === todayStr) {
      todaysSpend += draft.amount;
    }
  }

  const remainingBudget = monthlyBudget - cycleSpend;
  const startOfDayQuota = Math.max(0, (remainingBudget + todaysSpend) / daysRemaining);
  const dailyAllowance = startOfDayQuota - todaysSpend;
  const percentUsed = monthlyBudget > 0 ? Math.min(100, Math.max(0, (cycleSpend / monthlyBudget) * 100)) : 0;

  return {
    home,
    monthlyBudget,
    daysRemaining,
    cycleSpend,
    todaysSpend,
    remainingBudget,
    startOfDayQuota,
    dailyAllowance,
    percentUsed,
  };
}

export interface HomeSpendSummary {
  home: Household;
  todaysSpend: number;
  thisMonthSpend: number;
  allTimeSpend: number;
  todayCount: number;
  thisMonthCount: number;
  totalCount: number;
}

/**
 * Pure spend tracking summary for a household (Today, This Calendar Month, All-Time).
 */
export function computeHomeSpendSummary(
  home: Household,
  expenses: ExpenseRecord[],
  draft?: { amount: number; home: Household; date: string }
): HomeSpendSummary {
  const todayStr = getLocalDateString();
  const monthPrefix = todayStr.slice(0, 7); // YYYY-MM

  let todaysSpend = 0;
  let thisMonthSpend = 0;
  let allTimeSpend = 0;
  let todayCount = 0;
  let thisMonthCount = 0;
  let totalCount = 0;

  for (const exp of expenses) {
    if (exp.home !== home) continue;
    allTimeSpend += exp.amount;
    totalCount += 1;
    if (exp.date.startsWith(monthPrefix)) {
      thisMonthSpend += exp.amount;
      thisMonthCount += 1;
    }
    if (exp.date === todayStr) {
      todaysSpend += exp.amount;
      todayCount += 1;
    }
  }

  if (draft && draft.home === home && draft.amount > 0) {
    allTimeSpend += draft.amount;
    totalCount += 1;
    if (draft.date.startsWith(monthPrefix)) {
      thisMonthSpend += draft.amount;
      thisMonthCount += 1;
    }
    if (draft.date === todayStr) {
      todaysSpend += draft.amount;
      todayCount += 1;
    }
  }

  return {
    home,
    todaysSpend: Math.round(todaysSpend * 100) / 100,
    thisMonthSpend: Math.round(thisMonthSpend * 100) / 100,
    allTimeSpend: Math.round(allTimeSpend * 100) / 100,
    todayCount,
    thisMonthCount,
    totalCount,
  };
}

export function getCurrentMonthExpenses(expenses: ExpenseRecord[]): ExpenseRecord[] {
  const monthPrefix = getLocalDateString().slice(0, 7);
  return expenses.filter((e) => e.date.startsWith(monthPrefix));
}

export function formatFriendlyDate(dateStr: string): string {
  const todayStr = getLocalDateString();
  if (dateStr === todayStr) return 'Today';

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dateStr === getLocalDateString(yesterday)) return 'Yesterday';

  const d = parseLocalMidnight(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function formatGroupDateHeader(dateStr: string): string {
  const todayStr = getLocalDateString();
  const d = parseLocalMidnight(dateStr);
  const shortMonthDay = d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  if (dateStr === todayStr) return `Today · ${shortMonthDay}`;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dateStr === getLocalDateString(yesterday)) return `Yesterday · ${shortMonthDay}`;

  return shortMonthDay;
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  total: number;
  count: number;
  sharePercent: number;
}

export function computeCategoryBreakdown(expenses: ExpenseRecord[]): CategoryBreakdownItem[] {
  const grandTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
  const map = new Map<ExpenseCategory, { total: number; count: number }>();

  for (const e of expenses) {
    const prev = map.get(e.category) || { total: 0, count: 0 };
    map.set(e.category, { total: prev.total + e.amount, count: prev.count + 1 });
  }

  return Array.from(map.entries())
    .map(([category, stats]) => ({
      category,
      total: stats.total,
      count: stats.count,
      sharePercent: grandTotal > 0 ? (stats.total / grandTotal) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

export interface DateExpenseGroup {
  date: string;
  label: string;
  total: number;
  items: ExpenseRecord[];
}

export function groupExpensesByDate(expenses: ExpenseRecord[]): DateExpenseGroup[] {
  const sorted = [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });

  const groups: DateExpenseGroup[] = [];
  for (const item of sorted) {
    const existing = groups[groups.length - 1];
    if (existing && existing.date === item.date) {
      existing.items.push(item);
      existing.total += item.amount;
    } else {
      groups.push({
        date: item.date,
        label: formatGroupDateHeader(item.date),
        total: item.amount,
        items: [item],
      });
    }
  }
  return groups;
}

export function getCurrentCycleExpenses(
  expenses: ExpenseRecord[],
  settings: AppSettings
): ExpenseRecord[] {
  const cycleEndStr = settings.cycleEndDate || getDefaultCycleEndDate();
  const cycleStartStr = settings.cycleStartDate || getCycleStartDate(cycleEndStr);
  return expenses.filter((e) => e.date >= cycleStartStr && e.date <= cycleEndStr);
}

export interface MonthlyTrendRow {
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g. "Nov"
  totalSpend: number;
  totalBudget: number;
  [homeName: string]: string | number;
}

/**
 * Computes monthly spending per household across the last N months (ending at the active month),
 * alongside each household's defined monthly budget for Recharts visualization.
 */
export function computeMonthlyHouseholdTrends(
  expenses: ExpenseRecord[],
  settings: AppSettings,
  monthCount: number = 6
): MonthlyTrendRow[] {
  const now = new Date();
  const totalBudget = settings.homes.reduce((sum, h) => sum + Math.max(0, h.monthlyBudget), 0);
  const rows: MonthlyTrendRow[] = [];

  for (let i = monthCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${y}-${m}`;
    const monthLabel = d.toLocaleDateString('en-IN', { month: 'short' });

    const row: MonthlyTrendRow = {
      monthKey,
      monthLabel,
      totalSpend: 0,
      totalBudget,
    };

    for (const h of settings.homes) {
      row[h.name] = 0;
    }

    for (const exp of expenses) {
      if (!exp.date.startsWith(monthKey)) continue;
      row.totalSpend += exp.amount;
      const currentVal = typeof row[exp.home] === 'number' ? (row[exp.home] as number) : 0;
      row[exp.home] = Math.round((currentVal + exp.amount) * 100) / 100;
    }

    row.totalSpend = Math.round(row.totalSpend * 100) / 100;
    rows.push(row);
  }

  return rows;
}

export function exportExpensesToCSV(expenses: ExpenseRecord[]): void {
  const headers = [
    'Date (DD-MM-YYYY)',
    'Time (HH-MM-SS)',
    'Home',
    'Amount (INR)',
    'Category',
    'Sub-Category',
    'Payment Mode',
    'Logged By',
    'Note',
    'Source',
  ];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = expenses.map((e) => [
    formatDateDDMMYYYY(e.date),
    formatTime12Hour(e.createdAt),
    e.home,
    e.amount.toFixed(2),
    e.category,
    e.subCategory,
    e.paymentMode,
    e.logger,
    e.note,
    e.recurringRuleId ? 'Recurring' : 'Manual',
  ]);

  const csvContent = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nidhi-ledger-${formatDateDDMMYYYY(getLocalDateString())}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLogsToCSV(logs: ActivityLogEntry[]): void {
  const headers = ['Date (DD-MM-YYYY)', 'Time (HH-MM-SS)', 'Action', 'Title', 'Details', 'Role', 'User'];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = logs.map((l) => [
    formatTimestampDateDDMMYYYY(l.timestamp),
    formatTime12Hour(l.timestamp),
    l.action,
    l.title,
    l.details,
    l.role === 'admin' ? 'Admin' : 'Contributor',
    l.actor,
  ]);

  const csvContent = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nidhi-activity-logs-${formatDateDDMMYYYY(getLocalDateString())}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
