import type {
  DebtPaymentRecord,
  DebtPaymentType,
  DebtRecord,
  DebtType,
  ExpenseCategory,
  ExpenseRecord,
  Household,
  InvestmentAction,
  InvestmentAssetClass,
  InvestmentRecord,
} from '../types/expense';
import { formatDateDDMMYYYY, formatEntryDateTime12Hour, formatINR } from './finance';

export interface DuplicateMatchItem {
  id: string;
  confidence: 'exact' | 'similar';
  headline: string;
  subline: string;
  note?: string;
}

const AMOUNT_EPSILON = 0.01;
const DUPLICATE_COOLDOWN_MS = 5000;

// In-flight synchronous locks & short cooldown map to prevent double-tap / rapid repeat saves
const inFlightKeys = new Set<string>();
const recentSuccessKeys = new Map<string, number>();

export function normalizeText(value: string | undefined | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseYmdToDayNumber(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.floor(utc / 86_400_000);
}

function daysApart(a: string, b: string): number {
  const da = parseYmdToDayNumber(a);
  const db = parseYmdToDayNumber(b);
  if (da === null || db === null) return a === b ? 0 : 999;
  return Math.abs(da - db);
}

function amountsMatch(a: number, b: number): boolean {
  return Math.abs(a - b) <= AMOUNT_EPSILON;
}

/**
 * Synchronous double-tap + rapid re-submit guard.
 * Returns false if an identical submission is currently in-flight or just succeeded within 5 seconds.
 */
export function claimSaveSubmission(fingerprint: string, cooldownMs: number = DUPLICATE_COOLDOWN_MS): boolean {
  const now = Date.now();
  // Clean up expired entries
  for (const [key, ts] of recentSuccessKeys.entries()) {
    if (now - ts > Math.max(cooldownMs, DUPLICATE_COOLDOWN_MS)) {
      recentSuccessKeys.delete(key);
    }
  }

  if (inFlightKeys.has(fingerprint)) return false;

  const lastDone = recentSuccessKeys.get(fingerprint);
  if (lastDone !== undefined && now - lastDone < cooldownMs) {
    return false;
  }

  inFlightKeys.add(fingerprint);
  return true;
}

export function completeSaveSubmission(fingerprint: string, succeeded: boolean): void {
  inFlightKeys.delete(fingerprint);
  if (succeeded) {
    recentSuccessKeys.set(fingerprint, Date.now());
  }
}

export function findDuplicateExpenses(
  expenses: ExpenseRecord[],
  candidate: {
    date: string;
    home: Household;
    amount: number;
    category: ExpenseCategory | '';
    subCategory: string;
  }
): DuplicateMatchItem[] {
  if (!candidate.amount || candidate.amount <= 0 || !candidate.category) return [];

  const normHome = normalizeText(candidate.home);
  const normCat = normalizeText(candidate.category);
  const normSub = normalizeText(candidate.subCategory);

  const matches: DuplicateMatchItem[] = [];

  for (const exp of expenses) {
    if (!amountsMatch(exp.amount, candidate.amount)) continue;
    const diffDays = daysApart(exp.date, candidate.date);
    if (diffDays > 1) continue;

    const sameHome = normalizeText(exp.home) === normHome;
    const sameCat = normalizeText(exp.category) === normCat;
    const sameSub = normSub !== '' && normalizeText(exp.subCategory) === normSub;

    if (diffDays === 0 && sameHome && (sameCat || sameSub)) {
      matches.push({
        id: exp.id,
        confidence: 'exact',
        headline: `${formatINR(exp.amount)} · ${exp.category}${exp.subCategory ? ` · ${exp.subCategory}` : ''}`,
        subline: `${exp.home} · ${formatEntryDateTime12Hour(exp)} · by ${exp.logger}`,
        note: exp.note || undefined,
      });
    } else if (diffDays <= 1 && sameHome && sameSub) {
      matches.push({
        id: exp.id,
        confidence: 'similar',
        headline: `${formatINR(exp.amount)} · ${exp.category} · ${exp.subCategory}`,
        subline: `${exp.home} · ${formatEntryDateTime12Hour(exp)} · by ${exp.logger}`,
        note: exp.note || undefined,
      });
    }
  }

  return matches
    .sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'exact' ? -1 : 1))
    .slice(0, 3);
}

export function findDuplicateInvestments(
  investments: InvestmentRecord[],
  candidate: {
    date: string;
    home: string;
    assetClass: InvestmentAssetClass;
    schemeName: string;
    action: InvestmentAction;
    amount: number;
  }
): DuplicateMatchItem[] {
  if (!candidate.amount || candidate.amount <= 0 || !candidate.schemeName.trim()) return [];

  const normHome = normalizeText(candidate.home);
  const normScheme = normalizeText(candidate.schemeName);

  const matches: DuplicateMatchItem[] = [];

  for (const inv of investments) {
    if (!amountsMatch(inv.amount, candidate.amount)) continue;
    if (inv.action !== candidate.action) continue;
    const diffDays = daysApart(inv.date, candidate.date);
    if (diffDays > 1) continue;

    const sameHome = normalizeText(inv.home) === normHome;
    const sameScheme = normalizeText(inv.schemeName) === normScheme;

    if (sameHome && sameScheme) {
      matches.push({
        id: inv.id,
        confidence: diffDays === 0 ? 'exact' : 'similar',
        headline: `${formatINR(inv.amount)} · ${inv.action} · ${inv.schemeName}`,
        subline: `${inv.home} · ${formatDateDDMMYYYY(inv.date)}${inv.time ? ` ${inv.time}` : ''} · ${inv.investor}`,
        note: inv.note || undefined,
      });
    }
  }

  return matches
    .sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'exact' ? -1 : 1))
    .slice(0, 3);
}

export function findDuplicateLoans(
  debts: DebtRecord[],
  candidate: {
    editingLoanId?: string | null;
    loanName: string;
    lender: string;
    debtType: DebtType;
    home: string;
    originalPrincipal: number;
  }
): DuplicateMatchItem[] {
  const normName = normalizeText(candidate.loanName);
  const normLender = normalizeText(candidate.lender);
  const normHome = normalizeText(candidate.home);

  if (!normName && !normLender) return [];

  const matches: DuplicateMatchItem[] = [];

  for (const loan of debts) {
    if (candidate.editingLoanId && loan.id === candidate.editingLoanId) continue;

    const sameName = normName !== '' && normalizeText(loan.loanName) === normName;
    const sameLender = normLender !== '' && normalizeText(loan.lender) === normLender;
    const sameType = loan.debtType === candidate.debtType;
    const sameHome = normalizeText(loan.home) === normHome;
    const samePrincipal =
      candidate.originalPrincipal > 0 && amountsMatch(loan.originalPrincipal, candidate.originalPrincipal);

    if (sameName && (sameLender || sameType)) {
      matches.push({
        id: loan.id,
        confidence: 'exact',
        headline: `${loan.loanName} (${loan.status})`,
        subline: `${loan.debtType} · ${loan.lender} · ${loan.home} · ${formatINR(loan.originalPrincipal)}`,
        note: loan.note || undefined,
      });
    } else if (sameType && sameLender && sameHome && samePrincipal) {
      matches.push({
        id: loan.id,
        confidence: 'similar',
        headline: `${loan.loanName} (${loan.status})`,
        subline: `${loan.debtType} · ${loan.lender} · ${loan.home} · ${formatINR(loan.originalPrincipal)}`,
        note: loan.note || undefined,
      });
    }
  }

  return matches
    .sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'exact' ? -1 : 1))
    .slice(0, 3);
}

export function findDuplicateDebtPayments(
  payments: DebtPaymentRecord[],
  candidate: {
    loanId: string;
    date: string;
    totalPaid: number;
    paymentType: DebtPaymentType;
  }
): DuplicateMatchItem[] {
  if (!candidate.loanId || !candidate.totalPaid || candidate.totalPaid <= 0) return [];

  const matches: DuplicateMatchItem[] = [];

  for (const p of payments) {
    if (p.loanId !== candidate.loanId) continue;
    if (!amountsMatch(p.totalPaid, candidate.totalPaid)) continue;
    const diffDays = daysApart(p.date, candidate.date);
    if (diffDays > 1) continue;

    if (diffDays === 0 || p.paymentType === candidate.paymentType) {
      matches.push({
        id: p.id,
        confidence: diffDays === 0 ? 'exact' : 'similar',
        headline: `${formatINR(p.totalPaid)} · ${p.paymentType}`,
        subline: `${p.loanName} · ${formatDateDDMMYYYY(p.date)}${p.time ? ` ${p.time}` : ''} · by ${p.loggedBy}`,
        note: p.note || undefined,
      });
    }
  }

  return matches
    .sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === 'exact' ? -1 : 1))
    .slice(0, 3);
}
