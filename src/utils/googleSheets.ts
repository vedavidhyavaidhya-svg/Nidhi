import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';
import {
  DEBT_PAYMENT_TYPES,
  DEBT_TYPES,
  INVESTMENT_ACTIONS,
  INVESTMENT_ASSET_CLASSES,
  PAYMENT_MODES,
  type ActivityLogEntry,
  type AppSettings,
  type DebtPaymentRecord,
  type DebtPaymentType,
  type DebtRecord,
  type DebtType,
  type ExpenseRecord,
  type InvestmentAction,
  type InvestmentAssetClass,
  type InvestmentRecord,
  type PaymentMode,
} from '../types/expense';
import {
  formatDateDDMMYYYY,
  formatTime12Hour,
  formatTimestampDateDDMMYYYY,
} from './finance';
import {
  combineDateAndTimeToISO,
  createUuid,
  parseFlexibleDateToISO,
  splitLegacyDateTime,
} from './portfolioMath';
import { formatOrdinalDay } from './recurring';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const AUTO_SHEET_BACKUP_KEY_PREFIX = 'nidhi_auto_sheet_backup_v1_';
const TOKEN_TTL_MS = 50 * 60 * 1000; // Proactively expire before Google's 60m access token lifetime

const appAuthProvider = new GoogleAuthProvider();
appAuthProvider.setCustomParameters({ prompt: 'select_account' });
for (const scope of SCOPES) {
  appAuthProvider.addScope(scope);
}

// Strictly in-memory OAuth access token cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

export function isAutoSheetBackupEnabled(uid: string): boolean {
  if (!uid) return false;
  try {
    return window.localStorage.getItem(`${AUTO_SHEET_BACKUP_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function setAutoSheetBackupEnabled(uid: string, enabled: boolean): void {
  if (!uid) return;
  try {
    window.localStorage.setItem(`${AUTO_SHEET_BACKUP_KEY_PREFIX}${uid}`, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

export function initGoogleAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (signedInUser: User | null) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const token = getCachedGoogleAccessToken();
      if (token) {
        onAuthSuccess?.(user, token);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenExpiresAt = 0;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      onAuthFailure?.(null);
    }
  });
}

export async function signInWithGoogleApp(): Promise<{ user: User; accessToken: string | null }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, appAuthProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
      cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    }
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInForSheets(
  loginHintEmail?: string | null
): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const provider = new GoogleAuthProvider();
    for (const scope of SCOPES) {
      provider.addScope(scope);
    }
    if (loginHintEmail && loginHintEmail.trim()) {
      provider.setCustomParameters({ login_hint: loginHintEmail.trim() });
    }
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Sheets access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedGoogleAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (cachedTokenExpiresAt > 0 && Date.now() >= cachedTokenExpiresAt) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearCachedGoogleAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  await auth.signOut();
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

export interface LinkedSpreadsheetInfo {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheetNames: string[];
}

async function parseSheetsError(res: Response, fallback: string): Promise<string> {
  if (res.status === 401) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return 'Google Sheets session expired. Reconnect in Settings to resume syncing.';
  }
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body?.error?.message) return body.error.message;
  } catch {
    // Ignore parse error
  }
  if (res.status === 403) {
    return 'Permission denied. Check that your Google account has edit access to this sheet.';
  }
  if (res.status === 404) {
    return 'Spreadsheet not found. Double-check the Google Sheet link or ID.';
  }
  return fallback;
}

export async function verifyLinkedSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<LinkedSpreadsheetInfo> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(await parseSheetsError(res, 'Could not access that Google Sheet.'));
  }
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl: data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId),
    title: data.properties?.title || 'Nidhi — Expense & Activity Backup',
    sheetNames: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function createNidhiBackupSpreadsheet(
  accessToken: string,
  includeAdminTabs = true
): Promise<LinkedSpreadsheetInfo> {
  const baseSheets = [
    { properties: { title: 'Ledger' } },
    { properties: { title: 'Activity Logs' } },
    { properties: { title: 'Recurring & Homes' } },
  ];
  const adminSheets = includeAdminTabs
    ? [
        { properties: { title: 'Investments Log' } },
        { properties: { title: 'Debts Master' } },
        { properties: { title: 'Debt Payments' } },
      ]
    : [];

  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: 'Nidhi — Expense & Activity Backup',
      },
      sheets: [...baseSheets, ...adminSheets],
    }),
  });

  if (!res.ok) {
    throw new Error(await parseSheetsError(res, 'Could not create backup Google Sheet.'));
  }

  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  };

  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl: data.spreadsheetUrl || buildSpreadsheetUrl(data.spreadsheetId),
    title: data.properties?.title || 'Nidhi — Expense & Activity Backup',
    sheetNames: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

async function ensureBackupTabsExist(
  accessToken: string,
  spreadsheetId: string,
  existingNames: string[],
  requiredTabs: string[]
): Promise<void> {
  const missing = requiredTabs.filter((tab) => !existingNames.includes(tab));
  if (missing.length === 0) return;

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    }
  );

  if (!res.ok) {
    throw new Error(await parseSheetsError(res, 'Could not prepare backup tabs in Google Sheet.'));
  }
}

async function replaceSheetValues(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  rows: (string | number)[][]
): Promise<void> {
  const escapedTab = `'${tabName.replace(/'/g, "''")}'`;

  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:Z`)}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );

  if (!clearRes.ok) {
    throw new Error(await parseSheetsError(clearRes, `Could not clear "${tabName}" tab.`));
  }

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A1`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );

  if (!updateRes.ok) {
    throw new Error(await parseSheetsError(updateRes, `Could not write to "${tabName}" tab.`));
  }
}

async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  tabName: string
): Promise<string[][]> {
  const escapedTab = `'${tabName.replace(/'/g, "''")}'`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:Z`)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    if (res.status === 400 || res.status === 404) return [];
    throw new Error(await parseSheetsError(res, `Could not read "${tabName}" tab.`));
  }
  const data = (await res.json()) as { values?: string[][] };
  return Array.isArray(data.values) ? data.values : [];
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = item.id.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Exact 6-Tab Schema Headers (Aligned with Nidhi Google Sheet Spec)
// ---------------------------------------------------------------------------
export const LEDGER_HEADERS = [
  'Date',
  'Time',
  'Home',
  'Amount (INR)',
  'Category',
  'Sub-Category',
  'Payment Mode',
  'Logged By',
  'Note',
  'Source',
  'Entry ID',
] as const;

export const ACTIVITY_LOG_HEADERS = [
  'Date',
  'Time',
  'Role',
  'User',
  'Action',
  'Title',
  'Details',
] as const;

export const RECURRING_HOMES_HEADERS = [
  'Section',
  'Name / Title',
  'Household',
  'Amount / Budget (INR)',
  'Schedule / Category',
  'Status',
] as const;

export const INVESTMENTS_LOG_HEADERS = [
  'Date',
  'Time',
  'Home',
  'Investor',
  'Action',
  'Asset Class',
  'Scheme Name',
  'Folio / Platform',
  'Amount (INR)',
  'SIP Day',
  'Maturity Date',
  'Interest Rate (%)',
  'Logged By',
  'Note',
  'Source',
  'Entry ID',
] as const;

export const DEBTS_MASTER_HEADERS = [
  'Loan ID',
  'Loan Name',
  'Debt Type',
  'Lender',
  'Home',
  'Borrower',
  'Original Principal (INR)',
  'Current Outstanding (INR)',
  'Interest Rate (%)',
  'Monthly EMI (INR)',
  'EMI Day',
  'Start Date',
  'Tenure (Months)',
  'Status',
  'Note',
] as const;

export const DEBT_PAYMENTS_HEADERS = [
  'Date',
  'Time',
  'Loan ID',
  'Loan Name',
  'Home',
  'Payment Type',
  'Total Paid (INR)',
  'Principal Component (INR)',
  'Interest Component (INR)',
  'Count as Expense',
  'Logged By',
  'Note',
  'Source',
  'Entry ID',
] as const;

export async function backupNidhiToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: {
    isAdmin: boolean;
    settings: AppSettings;
    expenses: ExpenseRecord[];
    logs: ActivityLogEntry[];
    investments?: InvestmentRecord[];
    debts?: DebtRecord[];
    debtPayments?: DebtPaymentRecord[];
  }
): Promise<LinkedSpreadsheetInfo> {
  // Always fetch live spreadsheet metadata first (never hardcode default sheet names)
  const info = await verifyLinkedSpreadsheet(accessToken, spreadsheetId);
  const requiredTabs = payload.isAdmin
    ? [
        'Ledger',
        'Activity Logs',
        'Recurring & Homes',
        'Investments Log',
        'Debts Master',
        'Debt Payments',
      ]
    : ['Ledger', 'Activity Logs', 'Recurring & Homes'];

  await ensureBackupTabsExist(accessToken, spreadsheetId, info.sheetNames, requiredTabs);

  const uniqueExpenses = dedupeById(payload.expenses);
  const ledgerRows: (string | number)[][] = [
    [...LEDGER_HEADERS],
    ...uniqueExpenses.map((e) => [
      formatDateDDMMYYYY(e.date),
      formatTime12Hour(e.createdAt),
      e.home,
      Number(e.amount.toFixed(2)),
      e.category,
      e.subCategory,
      e.paymentMode,
      e.logger,
      e.note,
      e.recurringRuleId ? 'Recurring' : 'Manual',
      e.id,
    ]),
  ];

  const logRows: (string | number)[][] = [
    [...ACTIVITY_LOG_HEADERS],
    ...payload.logs.map((l) => [
      formatTimestampDateDDMMYYYY(l.timestamp),
      formatTime12Hour(l.timestamp),
      l.role === 'admin' ? 'Admin' : 'Contributor',
      l.actor,
      l.action,
      l.title,
      l.details,
    ]),
  ];

  const configRows: (string | number)[][] = [
    [...RECURRING_HOMES_HEADERS],
    ...payload.settings.homes.map((h) => [
      'Home Budget',
      h.name,
      h.name,
      h.monthlyBudget,
      `Cycle: ${payload.settings.cycleStartDate} to ${payload.settings.cycleEndDate}`,
      `Alert at ${payload.settings.budgetAlertThreshold}%`,
    ]),
    ...payload.settings.recurringExpenses.map((r) => [
      'Recurring Expense',
      r.title,
      r.home,
      r.amount,
      `Every ${formatOrdinalDay(r.dayOfMonth)} · ${r.category} / ${r.subCategory} · ${r.paymentMode}`,
      r.enabled ? 'Active' : 'Paused',
    ]),
  ];

  await replaceSheetValues(accessToken, spreadsheetId, 'Ledger', ledgerRows);
  await replaceSheetValues(accessToken, spreadsheetId, 'Activity Logs', logRows);
  await replaceSheetValues(accessToken, spreadsheetId, 'Recurring & Homes', configRows);

  // Strictly Admin-only tabs: skipped completely on Contributor sessions
  if (payload.isAdmin) {
    const uniqueInvestments = dedupeById(payload.investments || []);
    const investmentRows: (string | number)[][] = [
      [...INVESTMENTS_LOG_HEADERS],
      ...uniqueInvestments.map((inv) => [
        formatDateDDMMYYYY(inv.date),
        inv.time || formatTime12Hour(inv.createdAt),
        inv.home,
        inv.investor,
        inv.action,
        inv.assetClass,
        inv.schemeName,
        inv.folioPlatform,
        Number(inv.amount.toFixed(2)),
        inv.sipDay ? inv.sipDay : '',
        inv.maturityDate ? formatDateDDMMYYYY(inv.maturityDate) : '',
        typeof inv.interestRate === 'number' && inv.interestRate > 0 ? inv.interestRate : '',
        inv.loggedBy,
        inv.note,
        inv.source,
        inv.id,
      ]),
    ];

    const uniqueDebts = dedupeById(payload.debts || []);
    const debtRows: (string | number)[][] = [
      [...DEBTS_MASTER_HEADERS],
      ...uniqueDebts.map((d) => [
        d.id,
        d.loanName,
        d.debtType,
        d.lender,
        d.home,
        d.borrower,
        Number(d.originalPrincipal.toFixed(2)),
        Number(d.currentOutstanding.toFixed(2)),
        Number(d.interestRate),
        Number(d.monthlyEmi.toFixed(2)),
        d.emiDay,
        formatDateDDMMYYYY(d.startDate),
        d.tenureMonths,
        d.status,
        d.note,
      ]),
    ];

    const uniquePayments = dedupeById(payload.debtPayments || []);
    const debtPaymentRows: (string | number)[][] = [
      [...DEBT_PAYMENTS_HEADERS],
      ...uniquePayments.map((p) => [
        formatDateDDMMYYYY(p.date),
        p.time || formatTime12Hour(p.createdAt),
        p.loanId,
        p.loanName,
        p.home,
        p.paymentType,
        Number(p.totalPaid.toFixed(2)),
        Number(p.principalComponent.toFixed(2)),
        Number(p.interestComponent.toFixed(2)),
        p.countAsExpense ? 'Yes' : 'No',
        p.loggedBy,
        p.note,
        p.source,
        p.id,
      ]),
    ];

    await replaceSheetValues(accessToken, spreadsheetId, 'Investments Log', investmentRows);
    await replaceSheetValues(accessToken, spreadsheetId, 'Debts Master', debtRows);
    await replaceSheetValues(accessToken, spreadsheetId, 'Debt Payments', debtPaymentRows);
  }

  return info;
}

// ---------------------------------------------------------------------------
// Google Sheets Read / Restore Parser (With Legacy Split Date/Time Fallback)
// ---------------------------------------------------------------------------
function toNumber(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  const cleaned = val.replace(/[₹,\s%]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function buildHeaderIndex(headerRow: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    map.set(cell.trim().toLowerCase(), idx);
  });
  return map;
}

function getCellByNames(row: string[], headerMap: Map<string, number>, names: string[], fallbackIdx: number): string {
  for (const name of names) {
    const idx = headerMap.get(name.toLowerCase());
    if (typeof idx === 'number') {
      return (row[idx] ?? '').trim();
    }
  }
  return (row[fallbackIdx] ?? '').trim();
}

const VALID_PAYMENT_MODE_SET = new Set<string>(PAYMENT_MODES.map((m) => m.id));
const VALID_INVESTMENT_ACTION_SET = new Set<string>(INVESTMENT_ACTIONS);
const VALID_INVESTMENT_CLASS_SET = new Set<string>(INVESTMENT_ASSET_CLASSES);
const VALID_DEBT_TYPE_SET = new Set<string>(DEBT_TYPES);
const VALID_DEBT_PAYMENT_TYPE_SET = new Set<string>(DEBT_PAYMENT_TYPES);

export interface SheetImportResult {
  info: LinkedSpreadsheetInfo;
  expenses: ExpenseRecord[];
  investments: InvestmentRecord[];
  debts: DebtRecord[];
  debtPayments: DebtPaymentRecord[];
}

export async function readNidhiFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  options: { isAdmin: boolean }
): Promise<SheetImportResult> {
  const info = await verifyLinkedSpreadsheet(accessToken, spreadsheetId);

  // 1. Parse Ledger (handles both new 11-col split Date/Time and legacy 10-col combined Date & Time)
  const expenses: ExpenseRecord[] = [];
  if (info.sheetNames.includes('Ledger')) {
    const rows = await readSheetValues(accessToken, spreadsheetId, 'Ledger');
    if (rows.length > 1) {
      const headerMap = buildHeaderIndex(rows[0]);
      const isLegacySingleDateTime =
        headerMap.has('date & time (dd-mm-yyyy hh-mm-ss)') && !headerMap.has('time') && !headerMap.has('time (hh-mm-ss)');

      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.every((c) => !c.trim())) continue;

        const dateCell = getCellByNames(
          r,
          headerMap,
          ['Date', 'Date (DD-MM-YYYY)', 'Date & Time (DD-MM-YYYY HH-MM-SS)'],
          0
        );
        const timeCell = isLegacySingleDateTime
          ? ''
          : getCellByNames(r, headerMap, ['Time', 'Time (HH-MM-SS)'], 1);
        const { dateISO, time12h } = splitLegacyDateTime(dateCell, timeCell);

        const shift = isLegacySingleDateTime ? -1 : 0;
        const home = getCellByNames(r, headerMap, ['Home'], 2 + shift) || 'JKB';
        const amount = toNumber(getCellByNames(r, headerMap, ['Amount (INR)', 'Amount'], 3 + shift), 0);
        if (amount <= 0) continue;

        const category = getCellByNames(r, headerMap, ['Category'], 4 + shift) || 'Other';
        const subCategory = getCellByNames(r, headerMap, ['Sub-Category'], 5 + shift) || 'General';
        const rawMode = getCellByNames(r, headerMap, ['Payment Mode'], 6 + shift);
        const paymentMode: PaymentMode = VALID_PAYMENT_MODE_SET.has(rawMode)
          ? (rawMode as PaymentMode)
          : 'UPI';
        const logger = getCellByNames(r, headerMap, ['Logged By'], 7 + shift) || 'User';
        const note = getCellByNames(r, headerMap, ['Note'], 8 + shift);
        const entryId = getCellByNames(r, headerMap, ['Entry ID'], 10 + shift) || createUuid();

        expenses.push({
          id: entryId,
          date: dateISO,
          home,
          amount,
          category,
          subCategory,
          paymentMode,
          logger,
          note,
          createdAt: combineDateAndTimeToISO(dateISO, time12h),
        });
      }
    }
  }

  // Strictly skip reading Admin-only sheets on Contributor sessions
  if (!options.isAdmin) {
    return {
      info,
      expenses: dedupeById(expenses),
      investments: [],
      debts: [],
      debtPayments: [],
    };
  }

  // 2. Parse Investments Log (16 columns)
  const investments: InvestmentRecord[] = [];
  if (info.sheetNames.includes('Investments Log')) {
    const rows = await readSheetValues(accessToken, spreadsheetId, 'Investments Log');
    if (rows.length > 1) {
      const headerMap = buildHeaderIndex(rows[0]);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.every((c) => !c.trim())) continue;

        const dateCell = getCellByNames(r, headerMap, ['Date', 'Date (DD-MM-YYYY)'], 0);
        const timeCell = getCellByNames(r, headerMap, ['Time', 'Time (HH-MM-SS)'], 1);
        const { dateISO, time12h } = splitLegacyDateTime(dateCell, timeCell);

        const home = getCellByNames(r, headerMap, ['Home'], 2) || 'JKB';
        const investor = getCellByNames(r, headerMap, ['Investor'], 3) || 'Prabhushankar MS';
        const rawAction = getCellByNames(r, headerMap, ['Action'], 4);
        const action: InvestmentAction = VALID_INVESTMENT_ACTION_SET.has(rawAction)
          ? (rawAction as InvestmentAction)
          : 'Buy / Lump Sum';
        const rawClass = getCellByNames(r, headerMap, ['Asset Class'], 5);
        const assetClass: InvestmentAssetClass = VALID_INVESTMENT_CLASS_SET.has(rawClass)
          ? (rawClass as InvestmentAssetClass)
          : 'Other';
        const schemeName = getCellByNames(r, headerMap, ['Scheme Name'], 6);
        if (!schemeName) continue;

        const folioPlatform = getCellByNames(r, headerMap, ['Folio / Platform'], 7);
        const amount = toNumber(getCellByNames(r, headerMap, ['Amount (INR)'], 8), 0);
        const sipDayVal = Math.round(toNumber(getCellByNames(r, headerMap, ['SIP Day'], 9), 0));
        const rawMaturity = getCellByNames(r, headerMap, ['Maturity Date'], 10);
        const interestRateVal = toNumber(getCellByNames(r, headerMap, ['Interest Rate (%)'], 11), 0);
        const loggedBy = getCellByNames(r, headerMap, ['Logged By'], 12) || 'Admin';
        const note = getCellByNames(r, headerMap, ['Note'], 13);
        const rawSource = getCellByNames(r, headerMap, ['Source'], 14);
        const source: InvestmentRecord['source'] =
          rawSource === 'SIP Auto' ? 'SIP Auto' : rawSource === 'Sheet Sync' ? 'Sheet Sync' : 'Manual';
        const entryId = getCellByNames(r, headerMap, ['Entry ID'], 15) || createUuid();

        investments.push({
          id: entryId,
          date: dateISO,
          time: time12h,
          home,
          investor,
          action,
          assetClass,
          schemeName,
          folioPlatform,
          amount,
          ...(sipDayVal >= 1 && sipDayVal <= 31 ? { sipDay: sipDayVal } : {}),
          ...(rawMaturity ? { maturityDate: parseFlexibleDateToISO(rawMaturity, '') } : {}),
          ...(interestRateVal > 0 ? { interestRate: interestRateVal } : {}),
          loggedBy,
          note,
          source,
          createdAt: combineDateAndTimeToISO(dateISO, time12h),
        });
      }
    }
  }

  // 3. Parse Debts Master (15 columns)
  const debts: DebtRecord[] = [];
  if (info.sheetNames.includes('Debts Master')) {
    const rows = await readSheetValues(accessToken, spreadsheetId, 'Debts Master');
    if (rows.length > 1) {
      const headerMap = buildHeaderIndex(rows[0]);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.every((c) => !c.trim())) continue;

        const loanId = getCellByNames(r, headerMap, ['Loan ID'], 0) || createUuid();
        const loanName = getCellByNames(r, headerMap, ['Loan Name'], 1);
        if (!loanName) continue;

        const rawType = getCellByNames(r, headerMap, ['Debt Type'], 2);
        const debtType: DebtType = VALID_DEBT_TYPE_SET.has(rawType)
          ? (rawType as DebtType)
          : 'Personal Loan';
        const lender = getCellByNames(r, headerMap, ['Lender'], 3) || 'Lender';
        const home = getCellByNames(r, headerMap, ['Home'], 4) || 'JKB';
        const borrower = getCellByNames(r, headerMap, ['Borrower'], 5) || 'Prabhushankar MS';
        const originalPrincipal = Math.max(
          1,
          toNumber(getCellByNames(r, headerMap, ['Original Principal (INR)'], 6), 1)
        );
        const currentOutstanding = Math.max(
          0,
          toNumber(getCellByNames(r, headerMap, ['Current Outstanding (INR)'], 7), 0)
        );
        const interestRate = Math.max(
          0,
          toNumber(getCellByNames(r, headerMap, ['Interest Rate (%)'], 8), 0)
        );
        const monthlyEmi = Math.max(
          0,
          toNumber(getCellByNames(r, headerMap, ['Monthly EMI (INR)'], 9), 0)
        );
        const emiDay = Math.min(31, Math.max(1, Math.round(toNumber(getCellByNames(r, headerMap, ['EMI Day'], 10), 1))));
        const startDate = parseFlexibleDateToISO(getCellByNames(r, headerMap, ['Start Date'], 11));
        const tenureMonths = Math.max(
          0,
          Math.round(toNumber(getCellByNames(r, headerMap, ['Tenure (Months)'], 12), 0))
        );
        const rawStatus = getCellByNames(r, headerMap, ['Status'], 13);
        const status: DebtRecord['status'] =
          rawStatus.toLowerCase() === 'closed' || currentOutstanding <= 0 ? 'Closed' : 'Active';
        const note = getCellByNames(r, headerMap, ['Note'], 14);

        debts.push({
          id: loanId,
          loanName,
          debtType,
          lender,
          home,
          borrower,
          originalPrincipal,
          currentOutstanding,
          interestRate,
          monthlyEmi,
          emiDay,
          startDate,
          tenureMonths,
          status,
          note,
          createdAt: combineDateAndTimeToISO(startDate, '12-00-00 PM'),
        });
      }
    }
  }

  // 4. Parse Debt Payments (14 columns)
  const debtPayments: DebtPaymentRecord[] = [];
  if (info.sheetNames.includes('Debt Payments')) {
    const rows = await readSheetValues(accessToken, spreadsheetId, 'Debt Payments');
    if (rows.length > 1) {
      const headerMap = buildHeaderIndex(rows[0]);
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        if (!r || r.every((c) => !c.trim())) continue;

        const dateCell = getCellByNames(r, headerMap, ['Date', 'Date (DD-MM-YYYY)'], 0);
        const timeCell = getCellByNames(r, headerMap, ['Time', 'Time (HH-MM-SS)'], 1);
        const { dateISO, time12h } = splitLegacyDateTime(dateCell, timeCell);

        const loanId = getCellByNames(r, headerMap, ['Loan ID'], 2);
        const loanName = getCellByNames(r, headerMap, ['Loan Name'], 3);
        if (!loanId || !loanName) continue;

        const home = getCellByNames(r, headerMap, ['Home'], 4) || 'JKB';
        const rawPayType = getCellByNames(r, headerMap, ['Payment Type'], 5);
        const paymentType: DebtPaymentType = VALID_DEBT_PAYMENT_TYPE_SET.has(rawPayType)
          ? (rawPayType as DebtPaymentType)
          : 'Regular EMI';
        const totalPaid = toNumber(getCellByNames(r, headerMap, ['Total Paid (INR)'], 6), 0);
        if (totalPaid <= 0) continue;

        const principalComponent = toNumber(
          getCellByNames(r, headerMap, ['Principal Component (INR)'], 7),
          0
        );
        const interestComponent = toNumber(
          getCellByNames(r, headerMap, ['Interest Component (INR)'], 8),
          0
        );
        const rawCountExp = getCellByNames(r, headerMap, ['Count as Expense'], 9).toLowerCase();
        const countAsExpense = rawCountExp === 'yes' || rawCountExp === 'true' || rawCountExp === '1';
        const loggedBy = getCellByNames(r, headerMap, ['Logged By'], 10) || 'Admin';
        const note = getCellByNames(r, headerMap, ['Note'], 11);
        const rawSource = getCellByNames(r, headerMap, ['Source'], 12);
        const source: DebtPaymentRecord['source'] =
          rawSource === 'Sheet Sync' ? 'Sheet Sync' : 'Manual';
        const entryId = getCellByNames(r, headerMap, ['Entry ID'], 13) || createUuid();

        debtPayments.push({
          id: entryId,
          date: dateISO,
          time: time12h,
          loanId,
          loanName,
          home,
          paymentType,
          totalPaid,
          principalComponent,
          interestComponent,
          countAsExpense,
          loggedBy,
          note,
          source,
          createdAt: combineDateAndTimeToISO(dateISO, time12h),
        });
      }
    }
  }

  return {
    info,
    expenses: dedupeById(expenses),
    investments: dedupeById(investments),
    debts: dedupeById(debts),
    debtPayments: dedupeById(debtPayments),
  };
}
