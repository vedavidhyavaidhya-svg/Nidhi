import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase';
import type { ActivityLogEntry, AppSettings, ExpenseRecord } from '../types/expense';
import {
  formatDateDDMMYYYY,
  formatTime12Hour,
  formatTimestampDateDDMMYYYY,
} from './finance';
import { formatOrdinalDay } from './recurring';

export const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const AUTO_SHEET_BACKUP_KEY_PREFIX = 'nidhi_auto_sheet_backup_v1_';
const TOKEN_TTL_MS = 50 * 60 * 1000; // Refresh/expire proactively before Google's 60m access token lifetime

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
    // Use login_hint so Google skips the account chooser for already signed-in users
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

/**
 * Extracts a Google Spreadsheet ID from either a full Google Sheets URL or a raw spreadsheet ID.
 */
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
    title: data.properties?.title || 'Nidhi Backup Sheet',
    sheetNames: (data.sheets || [])
      .map((s) => s.properties?.title || '')
      .filter(Boolean),
  };
}

export async function createNidhiBackupSpreadsheet(
  accessToken: string
): Promise<LinkedSpreadsheetInfo> {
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
      sheets: [
        { properties: { title: 'Ledger' } },
        { properties: { title: 'Activity Logs' } },
        { properties: { title: 'Recurring & Homes' } },
      ],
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

export async function backupNidhiToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  payload: {
    settings: AppSettings;
    expenses: ExpenseRecord[];
    logs: ActivityLogEntry[];
  }
): Promise<LinkedSpreadsheetInfo> {
  // Always fetch live spreadsheet metadata first (never hardcode default sheet names)
  const info = await verifyLinkedSpreadsheet(accessToken, spreadsheetId);
  const requiredTabs = ['Ledger', 'Activity Logs', 'Recurring & Homes'];
  await ensureBackupTabsExist(accessToken, spreadsheetId, info.sheetNames, requiredTabs);

  const ledgerRows: (string | number)[][] = [
    [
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
      'Entry ID',
    ],
    ...payload.expenses.map((e) => [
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
    ['Date (DD-MM-YYYY)', 'Time (HH-MM-SS)', 'Role', 'User', 'Action', 'Title', 'Details'],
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
    ['Section', 'Name / Title', 'Household', 'Amount / Budget (INR)', 'Schedule / Category', 'Status'],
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

  return info;
}
