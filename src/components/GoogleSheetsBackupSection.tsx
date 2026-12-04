import {
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import { formatDateTime12Hour } from '../utils/finance';
import {
  extractSpreadsheetId,
  type LinkedSpreadsheetInfo,
} from '../utils/googleSheets';
import { triggerHaptic } from '../utils/haptics';

interface GoogleSheetsBackupSectionProps {
  googleUser: User | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  sheetId: string;
  sheetUrl: string;
  sheetTitle: string;
  lastBackupAt: string;
  autoBackupEnabled: boolean;
  isAutoBackingUp: boolean;
  expenseCount: number;
  logCount: number;
  investmentCount: number;
  debtCount: number;
  debtPaymentCount: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onToggleAutoBackup: (enabled: boolean) => void;
  onCreateNewSheet: () => Promise<LinkedSpreadsheetInfo | null>;
  onLinkExistingSheet: (spreadsheetId: string) => Promise<LinkedSpreadsheetInfo | null>;
  onUnlinkSheet: () => void;
  onBackupToSheet: () => Promise<boolean>;
  onRestoreFromSheet: () => Promise<string | null>;
}

export function GoogleSheetsBackupSection({
  googleUser,
  hasAccessToken,
  isSigningIn,
  sheetId,
  sheetUrl,
  sheetTitle,
  lastBackupAt,
  autoBackupEnabled,
  isAutoBackingUp,
  expenseCount,
  logCount,
  investmentCount,
  debtCount,
  debtPaymentCount,
  onSignIn,
  onToggleAutoBackup,
  onCreateNewSheet,
  onLinkExistingSheet,
  onUnlinkSheet,
  onBackupToSheet,
  onRestoreFromSheet,
}: GoogleSheetsBackupSectionProps) {
  const [sheetInput, setSheetInput] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [busyAction, setBusyAction] = useState<'create' | 'link' | 'backup' | 'restore' | null>(null);
  const [confirmBackupOpen, setConfirmBackupOpen] = useState(false);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const [confirmEnableAutoOpen, setConfirmEnableAutoOpen] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  const handleSignInClick = async () => {
    triggerHaptic('selection');
    setStatusError(null);
    setStatusSuccess(null);
    try {
      await onSignIn();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    }
  };

  const handleCreateClick = async () => {
    triggerHaptic('selection');
    setStatusError(null);
    setStatusSuccess(null);
    setBusyAction('create');
    try {
      const info = await onCreateNewSheet();
      if (info) {
        setStatusSuccess(`Created & linked "${info.title}".`);
        setShowLinkInput(false);
        setSheetInput('');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to create Google Sheet.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkClick = async () => {
    setStatusError(null);
    setStatusSuccess(null);
    const extracted = extractSpreadsheetId(sheetInput);
    if (!extracted) {
      triggerHaptic('error');
      setStatusError('Paste a valid Google Sheets URL or Spreadsheet ID.');
      return;
    }

    triggerHaptic('selection');
    setBusyAction('link');
    try {
      const info = await onLinkExistingSheet(extracted);
      if (info) {
        setStatusSuccess(`Linked "${info.title}".`);
        setShowLinkInput(false);
        setSheetInput('');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not link that Google Sheet.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmBackup = async () => {
    setConfirmBackupOpen(false);
    setStatusError(null);
    setStatusSuccess(null);
    setBusyAction('backup');
    try {
      const ok = await onBackupToSheet();
      if (ok) {
        setStatusSuccess('Backup synced to all 6 Google Sheets tabs.');
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Google Sheets backup failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmRestore = async () => {
    setConfirmRestoreOpen(false);
    setStatusError(null);
    setStatusSuccess(null);
    setBusyAction('restore');
    try {
      const summary = await onRestoreFromSheet();
      if (summary) {
        setStatusSuccess(summary);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not import from Google Sheet.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-m3-on-surface-variant">
          <FileSpreadsheet className="w-3.5 h-3.5 text-m3-primary shrink-0" />
          <span>Google Sheets backup</span>
        </span>
        {googleUser && hasAccessToken && (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-primary">
            <CheckCircle2 className="w-3 h-3" />
            <span>Connected</span>
          </span>
        )}
      </div>

      {/* Linked Google Sheet Info Card (with direct link to Google Sheet) */}
      {sheetId && sheetUrl && (
        <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                {sheetTitle || 'Nidhi Backup Sheet'}
              </div>
              <div className="text-[11px] text-m3-on-surface-variant mt-0.5 tabular-nums">
                {lastBackupAt
                  ? `Last backup: ${formatDateTime12Hour(lastBackupAt)}`
                  : 'Linked · Not backed up yet'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('backspace');
                setStatusError(null);
                setStatusSuccess(null);
                onUnlinkSheet();
              }}
              aria-label="Unlink Google Sheet"
              title="Unlink Sheet"
              className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/60 shrink-0 cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[40px] px-3 rounded-full bg-m3-primary-container hover:bg-m3-primary-container/80 text-m3-on-primary-container font-display text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>Open Google Sheet</span>
            </a>

            {hasAccessToken && (
              <button
                type="button"
                disabled={busyAction !== null || isAutoBackingUp}
                onClick={() => {
                  triggerHaptic('selection');
                  setStatusError(null);
                  setStatusSuccess(null);
                  setConfirmBackupOpen(true);
                }}
                className="flex-1 min-h-[40px] px-3 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-55 cursor-pointer"
              >
                {busyAction === 'backup' || isAutoBackingUp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {busyAction === 'backup' || isAutoBackingUp ? 'Syncing…' : 'Back up now'}
                </span>
              </button>
            )}
          </div>

          {hasAccessToken && (
            <button
              type="button"
              disabled={busyAction !== null || isAutoBackingUp}
              onClick={() => {
                triggerHaptic('selection');
                setStatusError(null);
                setStatusSuccess(null);
                setConfirmRestoreOpen(true);
              }}
              className="w-full min-h-[38px] px-3 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-55 cursor-pointer"
            >
              {busyAction === 'restore' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {busyAction === 'restore' ? 'Importing from Sheet…' : 'Import / Merge from Sheet'}
              </span>
            </button>
          )}

          {/* Automatic Google Sheets Sync Toggle */}
          <div className="pt-2 border-t border-m3-outline-variant/35 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-m3-on-surface">
                Auto-backup to Google Sheet
              </div>
              <div className="text-[11px] text-m3-on-surface-variant leading-snug">
                {autoBackupEnabled
                  ? isAutoBackingUp
                    ? 'Syncing latest changes automatically…'
                    : hasAccessToken
                      ? 'Automatically syncs whenever entries or settings change.'
                      : 'Paused after restart — tap below to resume auto-sync.'
                  : 'Automatically keep this sheet updated on every change.'}
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={autoBackupEnabled}
              aria-label="Toggle automatic Google Sheets backup"
              onClick={() => {
                triggerHaptic('selection');
                setStatusError(null);
                setStatusSuccess(null);
                if (autoBackupEnabled) {
                  onToggleAutoBackup(false);
                } else {
                  setConfirmEnableAutoOpen(true);
                }
              }}
              className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 flex items-center cursor-pointer ${
                autoBackupEnabled
                  ? 'bg-m3-primary justify-end'
                  : 'bg-m3-surface-highest justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
            </button>
          </div>
        </div>
      )}

      {/* Official "Sign in with Google" Button when unauthenticated or token needs refresh */}
      {!hasAccessToken ? (
        <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-2.5">
          <p className="text-xs text-m3-on-surface-variant leading-relaxed">
            {sheetId
              ? 'Reconnect once for this session to resume automatic Google Sheets backups (your Nidhi Cloud backup stays automatic at all times).'
              : 'Connect your Google account to create or link a Google Sheet for automated backups.'}
          </p>

          <button
            type="button"
            disabled={isSigningIn}
            onClick={() => void handleSignInClick()}
            className="w-full min-h-[44px] px-4 rounded-full bg-white dark:bg-[#131314] border border-[#747775] dark:border-[#8E918F] hover:bg-[#F8FAFD] dark:hover:bg-[#1F2022] text-[#1F1F1F] dark:text-[#E3E3E3] font-medium text-sm inline-flex items-center justify-center gap-3 shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
          >
            {isSigningIn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-[18px] h-[18px] shrink-0 block"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
            )}
            <span>{isSigningIn ? 'Connecting…' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {googleUser?.email && (
            <p className="text-[11px] text-m3-on-surface-variant">
              Connected as <span className="font-semibold text-m3-on-surface">{googleUser.email}</span>
            </p>
          )}

          {!sheetId && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleCreateClick()}
                className="min-h-[42px] px-3 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-55 cursor-pointer"
              >
                {busyAction === 'create' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                )}
                <span>Create backup Sheet</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => {
                  triggerHaptic('selection');
                  setShowLinkInput((v) => !v);
                  setStatusError(null);
                }}
                className="min-h-[42px] px-3 rounded-full bg-m3-surface border border-m3-outline-variant/70 hover:bg-m3-surface-low text-m3-on-surface font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link existing Sheet</span>
              </button>
            </div>
          )}

          {sheetId && !showLinkInput && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowLinkInput(true);
                setStatusError(null);
              }}
              className="text-[11px] font-semibold text-m3-primary hover:underline cursor-pointer"
            >
              Change linked Google Sheet
            </button>
          )}

          {showLinkInput && (
            <div className="p-3 rounded-2xl bg-m3-surface border border-m3-primary/40 space-y-2">
              <label
                htmlFor="google-sheet-url-input"
                className="block text-[11px] font-medium text-m3-on-surface-variant"
              >
                Paste Google Sheet URL or Spreadsheet ID
              </label>
              <input
                id="google-sheet-url-input"
                type="text"
                value={sheetInput}
                onChange={(e) => {
                  setStatusError(null);
                  setSheetInput(e.target.value);
                }}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowLinkInput(false);
                    setSheetInput('');
                    setStatusError(null);
                  }}
                  className="flex-1 h-9 rounded-full bg-m3-surface-container text-m3-on-surface text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleLinkClick()}
                  className="flex-1 h-9 rounded-full bg-m3-primary text-m3-on-primary text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-55 cursor-pointer"
                >
                  {busyAction === 'link' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Link Sheet</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {statusError && <p className="text-xs font-semibold text-m3-error">{statusError}</p>}
      {statusSuccess && (
        <p className="text-xs font-semibold text-m3-primary inline-flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{statusSuccess}</span>
        </p>
      )}

      {/* Mandatory Explicit Confirmation Dialog before overwriting Google Sheet contents */}
      {confirmBackupOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-backup-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setConfirmBackupOpen(false)}
        >
          <div
            className="w-full max-w-[360px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-sheet-backup-title"
                className="font-display text-base font-extrabold text-m3-on-surface"
              >
                Confirm Google Sheets backup?
              </h3>
              <p className="text-xs text-m3-on-surface-variant leading-relaxed">
                This will sync <span className="font-semibold text-m3-on-surface">Ledger</span> ({expenseCount}),{' '}
                <span className="font-semibold text-m3-on-surface">Activity Logs</span> ({logCount}),{' '}
                <span className="font-semibold text-m3-on-surface">Recurring &amp; Homes</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Investments Log</span> ({investmentCount}),{' '}
                <span className="font-semibold text-m3-on-surface">Debts Master</span> ({debtCount}), and{' '}
                <span className="font-semibold text-m3-on-surface">Debt Payments</span> ({debtPaymentCount}) in{' '}
                <span className="font-semibold text-m3-on-surface">
                  &ldquo;{sheetTitle || 'Nidhi Backup Sheet'}&rdquo;
                </span>{' '}
                using split Date &amp; Time columns.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setConfirmBackupOpen(false);
                }}
                className="flex-1 h-11 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBackup()}
                className="flex-1 h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold cursor-pointer"
              >
                Confirm backup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog before restoring/importing from Google Sheet */}
      {confirmRestoreOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-sheet-restore-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setConfirmRestoreOpen(false)}
        >
          <div
            className="w-full max-w-[360px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-sheet-restore-title"
                className="font-display text-base font-extrabold text-m3-on-surface"
              >
                Import &amp; merge from Google Sheet?
              </h3>
              <p className="text-xs text-m3-on-surface-variant leading-relaxed">
                This will read <span className="font-semibold text-m3-on-surface">Ledger</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Investments Log</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Debts Master</span>, and{' '}
                <span className="font-semibold text-m3-on-surface">Debt Payments</span> from{' '}
                <span className="font-semibold text-m3-on-surface">
                  &ldquo;{sheetTitle || 'Nidhi Backup Sheet'}&rdquo;
                </span>{' '}
                and merge entries into Nidhi Cloud using Entry ID / Loan ID deduplication.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setConfirmRestoreOpen(false);
                }}
                className="flex-1 h-11 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                className="flex-1 h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold cursor-pointer"
              >
                Import now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog before enabling automated Google Sheet updates */}
      {confirmEnableAutoOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-auto-sheet-backup-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setConfirmEnableAutoOpen(false)}
        >
          <div
            className="w-full max-w-[360px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3
                id="confirm-auto-sheet-backup-title"
                className="font-display text-base font-extrabold text-m3-on-surface"
              >
                Enable automatic Google Sheets backup?
              </h3>
              <p className="text-xs text-m3-on-surface-variant leading-relaxed">
                Whenever expenses, investments, debts, or settings change, Nidhi will automatically update all 6 tabs (
                <span className="font-semibold text-m3-on-surface">Ledger</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Activity Logs</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Recurring &amp; Homes</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Investments Log</span>,{' '}
                <span className="font-semibold text-m3-on-surface">Debts Master</span>, and{' '}
                <span className="font-semibold text-m3-on-surface">Debt Payments</span>) in{' '}
                <span className="font-semibold text-m3-on-surface">
                  &ldquo;{sheetTitle || 'Nidhi Backup Sheet'}&rdquo;
                </span>
                .
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setConfirmEnableAutoOpen(false);
                }}
                className="flex-1 h-11 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('saveSuccess');
                  setConfirmEnableAutoOpen(false);
                  onToggleAutoBackup(true);
                  setStatusSuccess('Automatic Google Sheets backup enabled.');
                }}
                className="flex-1 h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold cursor-pointer"
              >
                Enable auto-backup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
