import type {
  DebtPaymentRecord,
  DebtRecord,
  InvestmentAssetClass,
  InvestmentRecord,
} from '../types/expense';
import { formatDateDDMMYYYY, formatTime12Hour, getLocalDateString } from './finance';

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const seg = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${seg()}${seg()}-${seg()}-4${seg().slice(1)}-a${seg().slice(1)}-${seg()}${seg()}${seg()}`;
}

export function getCurrentTime12Hour(date: Date = new Date()): string {
  return formatTime12Hour(date);
}

/**
 * Parses DD-MM-YYYY (or YYYY-MM-DD / DD/MM/YYYY) into canonical YYYY-MM-DD.
 */
export function parseFlexibleDateToISO(input: string, fallback = getLocalDateString()): string {
  const raw = (input || '').trim();
  if (!raw) return fallback;

  // Already YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(raw);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalDateString(parsed);
  }
  return fallback;
}

/**
 * Splits a legacy combined date-time cell (e.g., "03-12-2026 09-15-00 PM") cleanly into
 * canonical { dateISO: YYYY-MM-DD, time12h: HH-MM-SS AM/PM }.
 */
export function splitLegacyDateTime(
  dateCell: string,
  timeCell: string,
  fallbackDateISO = getLocalDateString()
): { dateISO: string; time12h: string } {
  const rawDate = (dateCell || '').trim();
  const rawTime = (timeCell || '').trim();

  if (rawDate && !rawTime) {
    // Check for combined date + time separated by whitespace (e.g. "03-12-2026 09-15-00 PM")
    const combinedMatch = /^(\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}-\d{1,2}-\d{1,2})\s+(.+)$/.exec(rawDate);
    if (combinedMatch) {
      const dateISO = parseFlexibleDateToISO(combinedMatch[1], fallbackDateISO);
      const time12h = normalizeTime12Hour(combinedMatch[2]);
      return { dateISO, time12h };
    }
  }

  return {
    dateISO: parseFlexibleDateToISO(rawDate, fallbackDateISO),
    time12h: rawTime ? normalizeTime12Hour(rawTime) : '12-00-00 PM',
  };
}

/**
 * Normalizes flexible time strings (HH:MM:SS, HH-MM-SS AM/PM, HH:MM AM/PM) into HH-MM-SS AM/PM.
 */
export function normalizeTime12Hour(input: string): string {
  const trimmed = (input || '').trim().toUpperCase();
  if (!trimmed) return '12-00-00 PM';

  const m12 = /^(\d{1,2})[-:](\d{1,2})(?:[-:](\d{1,2}))?\s*(AM|PM)$/.exec(trimmed);
  if (m12) {
    const h = Math.min(12, Math.max(1, parseInt(m12[1], 10)));
    const min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    const sec = Math.min(59, Math.max(0, parseInt(m12[3] || '0', 10)));
    return `${String(h).padStart(2, '0')}-${String(min).padStart(2, '0')}-${String(sec).padStart(2, '0')} ${m12[4]}`;
  }

  const m24 = /^(\d{1,2})[-:](\d{1,2})(?:[-:](\d{1,2}))?$/.exec(trimmed);
  if (m24) {
    const rawH = Math.min(23, Math.max(0, parseInt(m24[1], 10)));
    const min = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    const sec = Math.min(59, Math.max(0, parseInt(m24[3] || '0', 10)));
    const ampm = rawH >= 12 ? 'PM' : 'AM';
    const h12 = rawH % 12 === 0 ? 12 : rawH % 12;
    return `${String(h12).padStart(2, '0')}-${String(min).padStart(2, '0')}-${String(sec).padStart(2, '0')} ${ampm}`;
  }

  return trimmed.slice(0, 20);
}

/**
 * Combines YYYY-MM-DD and HH-MM-SS AM/PM into an ISO timestamp string.
 */
export function combineDateAndTimeToISO(dateISO: string, time12h: string): string {
  const [y, m, d] = parseFlexibleDateToISO(dateISO).split('-').map(Number);
  const norm = normalizeTime12Hour(time12h);
  const match = /^(\d{2})-(\d{2})-(\d{2})\s+(AM|PM)$/.exec(norm);
  let hours = 12;
  let minutes = 0;
  let seconds = 0;
  if (match) {
    let h = parseInt(match[1], 10);
    minutes = parseInt(match[2], 10);
    seconds = parseInt(match[3], 10);
    const ampm = match[4];
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    hours = h;
  }
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, hours, minutes, seconds);
  return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
}

/**
 * Converts HH-MM-SS AM/PM to HTML <input type="time" step="1"> value (HH:MM:SS 24h).
 */
export function time12HourToHtml24(time12h: string): string {
  const norm = normalizeTime12Hour(time12h);
  const match = /^(\d{2})-(\d{2})-(\d{2})\s+(AM|PM)$/.exec(norm);
  if (!match) return '12:00:00';
  let h = parseInt(match[1], 10);
  const min = match[2];
  const sec = match[3];
  const ampm = match[4];
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${min}:${sec}`;
}

/**
 * Converts HTML <input type="time" step="1"> value (HH:MM or HH:MM:SS 24h) to HH-MM-SS AM/PM.
 */
export function html24ToTime12Hour(htmlTime: string): string {
  return normalizeTime12Hour(htmlTime);
}

// ---------------------------------------------------------------------------
// Investments Portfolio Grouping & Alerts Math
// ---------------------------------------------------------------------------
export interface InvestmentHoldingSummary {
  key: string;
  schemeName: string;
  assetClass: InvestmentAssetClass;
  folioPlatform: string;
  home: string;
  investor: string;
  totalInvested: number;
  totalRedeemed: number;
  netInvested: number;
  currentValue: number;
  gainLoss: number;
  gainLossPercent: number;
  activeSipAmount: number;
  sipDay?: number;
  maturityDate?: string;
  interestRate?: number;
  latestActivityDate: string;
  entryCount: number;
  entries: InvestmentRecord[];
}

export interface PortfolioKpiSummary {
  totalInvested: number;
  currentValue: number;
  overallGainLoss: number;
  overallGainLossPercent: number;
  monthlySipCommitment: number;
  holdings: InvestmentHoldingSummary[];
}

export interface UpcomingInvestmentAlert {
  id: string;
  kind: 'sip' | 'maturity';
  schemeName: string;
  home: string;
  assetClass: InvestmentAssetClass;
  daysUntil: number;
  dueDateLabel: string;
  amount: number;
}

function sortEntryChronologically(a: InvestmentRecord, b: InvestmentRecord): number {
  const aIso = combineDateAndTimeToISO(a.date, a.time);
  const bIso = combineDateAndTimeToISO(b.date, b.time);
  if (aIso !== bIso) return aIso.localeCompare(bIso);
  return a.createdAt.localeCompare(b.createdAt);
}

export function computePortfolioSummary(records: InvestmentRecord[]): PortfolioKpiSummary {
  const grouped = new Map<string, InvestmentRecord[]>();

  for (const rec of records) {
    const key = rec.schemeName.trim().toLowerCase();
    const list = grouped.get(key) || [];
    list.push(rec);
    grouped.set(key, list);
  }

  const holdings: InvestmentHoldingSummary[] = [];

  for (const [key, list] of grouped.entries()) {
    const ordered = [...list].sort(sortEntryChronologically);
    const latest = ordered[ordered.length - 1];

    let grossInvested = 0;
    let totalRedeemed = 0;
    let latestValuationIndex = -1;
    let latestValuationAmount = 0;
    let activeSipAmount = 0;
    let sipDay: number | undefined;
    let maturityDate: string | undefined;
    let interestRate: number | undefined;

    ordered.forEach((entry, idx) => {
      if (entry.action === 'Buy / Lump Sum' || entry.action === 'SIP Installment') {
        grossInvested += entry.amount;
      } else if (entry.action === 'Redeem / Withdraw') {
        totalRedeemed += entry.amount;
      } else if (entry.action === 'Update Value') {
        latestValuationIndex = idx;
        latestValuationAmount = entry.amount;
      }

      if (entry.sipDay && entry.sipDay >= 1 && entry.sipDay <= 31) {
        sipDay = entry.sipDay;
        if (entry.action === 'SIP Installment' || entry.action === 'Buy / Lump Sum') {
          activeSipAmount = entry.amount;
        }
      }
      if (entry.maturityDate) maturityDate = entry.maturityDate;
      if (typeof entry.interestRate === 'number' && entry.interestRate > 0) {
        interestRate = entry.interestRate;
      }
    });

    const netInvested = Math.max(0, Math.round((grossInvested - totalRedeemed) * 100) / 100);

    let currentValue = netInvested;
    if (latestValuationIndex >= 0) {
      let postValDelta = 0;
      for (let i = latestValuationIndex + 1; i < ordered.length; i++) {
        const e = ordered[i];
        if (e.action === 'Buy / Lump Sum' || e.action === 'SIP Installment') {
          postValDelta += e.amount;
        } else if (e.action === 'Redeem / Withdraw') {
          postValDelta -= e.amount;
        }
      }
      currentValue = Math.max(0, Math.round((latestValuationAmount + postValDelta) * 100) / 100);
    }

    const gainLoss = Math.round((currentValue - netInvested) * 100) / 100;
    const gainLossPercent = netInvested > 0 ? (gainLoss / netInvested) * 100 : 0;

    // If holding is fully redeemed with 0 current value, do not count active SIP
    const effectiveSip = currentValue > 0 || netInvested > 0 ? activeSipAmount : 0;

    holdings.push({
      key,
      schemeName: latest.schemeName,
      assetClass: latest.assetClass,
      folioPlatform: latest.folioPlatform,
      home: latest.home,
      investor: latest.investor,
      totalInvested: Math.round(grossInvested * 100) / 100,
      totalRedeemed: Math.round(totalRedeemed * 100) / 100,
      netInvested,
      currentValue,
      gainLoss,
      gainLossPercent,
      activeSipAmount: effectiveSip,
      sipDay,
      maturityDate,
      interestRate,
      latestActivityDate: latest.date,
      entryCount: ordered.length,
      entries: [...ordered].reverse(),
    });
  }

  holdings.sort((a, b) => b.currentValue - a.currentValue);

  const totalInvested = Math.round(holdings.reduce((s, h) => s + h.netInvested, 0) * 100) / 100;
  const currentValue = Math.round(holdings.reduce((s, h) => s + h.currentValue, 0) * 100) / 100;
  const overallGainLoss = Math.round((currentValue - totalInvested) * 100) / 100;
  const overallGainLossPercent = totalInvested > 0 ? (overallGainLoss / totalInvested) * 100 : 0;
  const monthlySipCommitment =
    Math.round(holdings.reduce((s, h) => s + h.activeSipAmount, 0) * 100) / 100;

  return {
    totalInvested,
    currentValue,
    overallGainLoss,
    overallGainLossPercent,
    monthlySipCommitment,
    holdings,
  };
}

function daysUntilNextDayOfMonth(dayOfMonth: number, now: Date): { days: number; date: Date } {
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const clampedThis = Math.min(dayOfMonth, daysInThisMonth);
  let target = new Date(now.getFullYear(), now.getMonth(), clampedThis);

  if (target < todayMid) {
    const daysInNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate();
    const clampedNext = Math.min(dayOfMonth, daysInNextMonth);
    target = new Date(now.getFullYear(), now.getMonth() + 1, clampedNext);
  }

  const diffDays = Math.round((target.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24));
  return { days: diffDays, date: target };
}

export function computeUpcomingInvestmentAlerts(
  holdings: InvestmentHoldingSummary[],
  now: Date = new Date()
): UpcomingInvestmentAlert[] {
  const alerts: UpcomingInvestmentAlert[] = [];
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  for (const h of holdings) {
    // 1. SIPs due within the next 7 days
    if (h.sipDay && h.sipDay >= 1 && h.activeSipAmount > 0) {
      const next = daysUntilNextDayOfMonth(h.sipDay, now);
      if (next.days >= 0 && next.days <= 7) {
        alerts.push({
          id: `sip-${h.key}`,
          kind: 'sip',
          schemeName: h.schemeName,
          home: h.home,
          assetClass: h.assetClass,
          daysUntil: next.days,
          dueDateLabel:
            next.days === 0
              ? 'Due today'
              : next.days === 1
                ? 'Due tomorrow'
                : `In ${next.days} days (${formatDateDDMMYYYY(getLocalDateString(next.date))})`,
          amount: h.activeSipAmount,
        });
      }
    }

    // 2. FDs / RDs / Gold-SGBs maturing within 30 days
    if (h.maturityDate && h.currentValue > 0) {
      const [y, m, d] = h.maturityDate.split('-').map(Number);
      if (y && m && d) {
        const matDate = new Date(y, m - 1, d);
        const diffDays = Math.round((matDate.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays >= 0 && diffDays <= 30) {
          alerts.push({
            id: `mat-${h.key}`,
            kind: 'maturity',
            schemeName: h.schemeName,
            home: h.home,
            assetClass: h.assetClass,
            daysUntil: diffDays,
            dueDateLabel:
              diffDays === 0
                ? 'Matures today'
                : diffDays === 1
                  ? 'Matures tomorrow'
                  : `Matures in ${diffDays} days (${formatDateDDMMYYYY(h.maturityDate)})`,
            amount: h.currentValue,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => a.daysUntil - b.daysUntil);
}

// ---------------------------------------------------------------------------
// Debts & Amortization Math
// ---------------------------------------------------------------------------
export interface DebtPortfolioSummary {
  totalOutstanding: number;
  totalMonthlyEmi: number;
  activeCount: number;
  closedCount: number;
  estimatedDebtFreeDate: string; // e.g. "Aug 2031" or "Debt-Free"
}

export function estimateMonthsToPayoff(loan: DebtRecord): number {
  if (loan.status === 'Closed' || loan.currentOutstanding <= 0) return 0;

  const monthlyRate = Math.max(0, loan.interestRate) / 12 / 100;
  const emi = loan.monthlyEmi;

  if (emi <= 0) {
    return Math.max(1, loan.tenureMonths || 12);
  }

  if (monthlyRate === 0) {
    return Math.max(1, Math.ceil(loan.currentOutstanding / emi));
  }

  let balance = loan.currentOutstanding;
  let months = 0;
  const maxMonths = 600;
  while (balance > 0.5 && months < maxMonths) {
    const interest = balance * monthlyRate;
    const principalPaid = emi - interest;
    if (principalPaid <= 0) {
      return Math.max(1, loan.tenureMonths || maxMonths);
    }
    balance -= principalPaid;
    months += 1;
  }
  return months;
}

export function computeDebtSummary(
  debts: DebtRecord[],
  now: Date = new Date()
): DebtPortfolioSummary {
  const active = debts.filter((d) => d.status === 'Active' && d.currentOutstanding > 0);
  const closed = debts.filter((d) => d.status === 'Closed' || d.currentOutstanding <= 0);

  const totalOutstanding =
    Math.round(active.reduce((s, d) => s + Math.max(0, d.currentOutstanding), 0) * 100) / 100;
  const totalMonthlyEmi =
    Math.round(active.reduce((s, d) => s + Math.max(0, d.monthlyEmi), 0) * 100) / 100;

  if (active.length === 0) {
    return {
      totalOutstanding: 0,
      totalMonthlyEmi: 0,
      activeCount: 0,
      closedCount: closed.length,
      estimatedDebtFreeDate: 'Debt-Free',
    };
  }

  let maxMonths = 0;
  for (const loan of active) {
    const m = estimateMonthsToPayoff(loan);
    if (m > maxMonths) maxMonths = m;
  }

  const targetDate = new Date(now.getFullYear(), now.getMonth() + maxMonths, 1);
  const estimatedDebtFreeDate = targetDate.toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
  });

  return {
    totalOutstanding,
    totalMonthlyEmi,
    activeCount: active.length,
    closedCount: closed.length,
    estimatedDebtFreeDate,
  };
}

/**
 * Estimates principal and interest components for a given payment on a loan.
 */
export function estimatePaymentSplit(
  loan: DebtRecord,
  totalPaid: number,
  paymentType: DebtPaymentRecord['paymentType']
): { principal: number; interest: number } {
  const cleanPaid = Math.max(0, Math.round(totalPaid * 100) / 100);
  if (cleanPaid === 0) return { principal: 0, interest: 0 };

  if (paymentType === 'Extra Prepayment (Principal)') {
    return {
      principal: Math.min(cleanPaid, loan.currentOutstanding),
      interest: Math.max(0, Math.round((cleanPaid - Math.min(cleanPaid, loan.currentOutstanding)) * 100) / 100),
    };
  }

  if (paymentType === 'Full Closure') {
    const principal = Math.min(cleanPaid, loan.currentOutstanding);
    const interest = Math.max(0, Math.round((cleanPaid - principal) * 100) / 100);
    return { principal, interest };
  }

  // Regular EMI or Part-Settlement: monthly interest = outstanding * (rate / 12 / 100)
  const monthlyRate = Math.max(0, loan.interestRate) / 12 / 100;
  const estimatedInterest =
    monthlyRate > 0 ? Math.min(cleanPaid, Math.round(loan.currentOutstanding * monthlyRate * 100) / 100) : 0;
  const principal = Math.max(0, Math.round((cleanPaid - estimatedInterest) * 100) / 100);

  return { principal, interest: estimatedInterest };
}
