import type { AppSettings, ExpenseRecord, RecurringExpenseRule } from '../types/expense';
import { getLocalDateString } from './finance';

export function formatOrdinalDay(day: number): string {
  const d = Math.min(31, Math.max(1, Math.round(day)));
  const mod100 = d % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${d}th`;
  switch (d % 10) {
    case 1:
      return `${d}st`;
    case 2:
      return `${d}nd`;
    case 3:
      return `${d}rd`;
    default:
      return `${d}th`;
  }
}

export function getMonthKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getScheduledDateForMonth(year: number, month1Based: number, dayOfMonth: number): string {
  const daysInMonth = new Date(year, month1Based, 0).getDate();
  const effectiveDay = Math.min(Math.max(1, Math.round(dayOfMonth)), daysInMonth);
  const m = String(month1Based).padStart(2, '0');
  const d = String(effectiveDay).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return { year, month };
}

function nextMonth({ year, month }: { year: number; month: number }): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

function compareYearMonth(
  a: { year: number; month: number },
  b: { year: number; month: number }
): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
}

export function formatScheduledDateShort(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

export function getNextScheduledDateLabel(
  rule: RecurringExpenseRule,
  reference: Date = new Date()
): string {
  if (!rule.enabled) return 'Paused';

  const todayStr = getLocalDateString(reference);
  const currentYM = { year: reference.getFullYear(), month: reference.getMonth() + 1 };
  const currentMonthKey = getMonthKey(reference);
  const thisMonthDate = getScheduledDateForMonth(currentYM.year, currentYM.month, rule.dayOfMonth);

  const alreadyLoggedThisMonth =
    rule.lastGeneratedMonth !== undefined && rule.lastGeneratedMonth >= currentMonthKey;

  if (!alreadyLoggedThisMonth && thisMonthDate >= todayStr) {
    return thisMonthDate === todayStr
      ? 'Due today'
      : `Next: ${formatScheduledDateShort(thisMonthDate)}`;
  }

  const upcomingYM = nextMonth(currentYM);
  const nextDate = getScheduledDateForMonth(upcomingYM.year, upcomingYM.month, rule.dayOfMonth);
  return `Next: ${formatScheduledDateShort(nextDate)}`;
}

export interface RecurringGenerationResult {
  generatedEntries: ExpenseRecord[];
  updatedRules: RecurringExpenseRule[];
  changed: boolean;
}

/**
 * Evaluates all enabled recurring expense rules against the current local date and
 * generates any due monthly ledger entries that have not yet been generated.
 */
export function generateDueRecurringExpenses(
  settings: AppSettings,
  existingExpenses: ExpenseRecord[],
  reference: Date = new Date()
): RecurringGenerationResult {
  const rules = settings.recurringExpenses || [];
  if (rules.length === 0) {
    return { generatedEntries: [], updatedRules: rules, changed: false };
  }

  const todayStr = getLocalDateString(reference);
  const currentYM = { year: reference.getFullYear(), month: reference.getMonth() + 1 };
  const generatedEntries: ExpenseRecord[] = [];
  let rulesChanged = false;

  const updatedRules = rules.map((rule) => {
    if (!rule.enabled || rule.amount <= 0) return rule;

    const monthsToCheck: Array<{ year: number; month: number }> = [];
    const parsedLast = rule.lastGeneratedMonth ? parseMonthKey(rule.lastGeneratedMonth) : null;

    if (parsedLast) {
      let cursor = nextMonth(parsedLast);
      let safetyCounter = 0;
      while (compareYearMonth(cursor, currentYM) <= 0 && safetyCounter < 12) {
        monthsToCheck.push(cursor);
        cursor = nextMonth(cursor);
        safetyCounter += 1;
      }
    } else {
      monthsToCheck.push(currentYM);
    }

    let latestMonthGenerated = rule.lastGeneratedMonth;

    for (const ym of monthsToCheck) {
      const monthKey = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
      const scheduledDate = getScheduledDateForMonth(ym.year, ym.month, rule.dayOfMonth);

      // Only generate once the scheduled day of the month has arrived
      if (scheduledDate > todayStr) continue;

      // Avoid duplicating if an entry for this rule & month already exists in ledger
      const alreadyInLedger = existingExpenses.some(
        (exp) => exp.recurringRuleId === rule.id && exp.date.startsWith(monthKey)
      );

      if (!alreadyInLedger) {
        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `rec_exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

        const noteParts: string[] = [];
        if (rule.title.trim() && rule.title.trim().toLowerCase() !== rule.subCategory.trim().toLowerCase()) {
          noteParts.push(rule.title.trim());
        }
        if (rule.note.trim()) {
          noteParts.push(rule.note.trim());
        }

        generatedEntries.push({
          id,
          amount: Math.round(rule.amount * 100) / 100,
          category: rule.category,
          subCategory: rule.subCategory || rule.title.trim() || 'General',
          home: rule.home,
          paymentMode: rule.paymentMode,
          date: scheduledDate,
          logger: settings.activeLogger,
          note: noteParts.join(' · ') || 'Auto-logged monthly recurring expense',
          createdAt: new Date().toISOString(),
          recurringRuleId: rule.id,
        });
      }

      latestMonthGenerated = monthKey;
    }

    if (latestMonthGenerated !== rule.lastGeneratedMonth) {
      rulesChanged = true;
      return { ...rule, lastGeneratedMonth: latestMonthGenerated };
    }

    return rule;
  });

  return {
    generatedEntries,
    updatedRules,
    changed: rulesChanged || generatedEntries.length > 0,
  };
}
