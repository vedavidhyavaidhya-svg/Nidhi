import {
  BellRing,
  Cloud,
  Download,
  HardDriveDownload,
  HardDriveUpload,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  Vibrate,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  type AppSettings,
  type ExpenseCategory,
  type HomeConfig,
  type RecurringExpenseRule,
  type ThemeMode,
} from '../types/expense';
import type { CloudInvite, CloudMember } from '../utils/cloudSync';
import {
  getDaysRemaining,
  getDefaultCycleEndDate,
  getDefaultCycleStartDate,
  getLocalDateString,
} from '../utils/finance';
import type { LinkedSpreadsheetInfo } from '../utils/googleSheets';
import { triggerHaptic } from '../utils/haptics';
import { createHomeId, type CustomSubCategoryMap } from '../utils/storage';
import { GoogleSheetsBackupSection } from './GoogleSheetsBackupSection';
import { HouseholdMembersSection } from './HouseholdMembersSection';
import { PWAInstallButton } from './PWAInstallButton';
import { RecurringExpensesSection } from './RecurringExpensesSection';

interface SettingsSheetProps {
  isOpen: boolean;
  settings: AppSettings;
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  expenseCount: number;
  logCount: number;
  googleUser: User;
  hasGoogleToken: boolean;
  isSigningInGoogle: boolean;
  members: CloudMember[];
  invites: CloudInvite[];
  onClose: () => void;
  onPreviewTheme: (theme: ThemeMode) => void;
  onSaveSettings: (next: AppSettings, renamedHomes: Array<{ from: string; to: string }>) => void;
  onGoogleSignInForSheets: () => Promise<void>;
  onSignOutApp: () => Promise<void>;
  onInviteContributor: (email: string) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onRemoveMember: (member: CloudMember) => Promise<void>;
  onCreateGoogleSheet: () => Promise<LinkedSpreadsheetInfo | null>;
  onLinkGoogleSheet: (spreadsheetId: string) => Promise<LinkedSpreadsheetInfo | null>;
  onUnlinkGoogleSheet: () => void;
  onBackupToGoogleSheet: () => Promise<boolean>;
  onExportCSV: () => void;
  onBackupJSON: () => void;
  onRestoreJSON: (jsonText: string) => void;
  onClearAllExpenses: () => void;
}

interface EditableHomeRow {
  id: string;
  originalName: string;
  name: string;
  budgetStr: string;
}

const ALERT_PRESETS = [70, 80, 90, 100];

export function SettingsSheet({
  isOpen,
  settings,
  categories,
  customSubs,
  expenseCount,
  logCount,
  googleUser,
  hasGoogleToken,
  isSigningInGoogle,
  members,
  invites,
  onClose,
  onPreviewTheme,
  onSaveSettings,
  onGoogleSignInForSheets,
  onSignOutApp,
  onInviteContributor,
  onRevokeInvite,
  onRemoveMember,
  onCreateGoogleSheet,
  onLinkGoogleSheet,
  onUnlinkGoogleSheet,
  onBackupToGoogleSheet,
  onExportCSV,
  onBackupJSON,
  onRestoreJSON,
  onClearAllExpenses,
}: SettingsSheetProps) {
  const isAdmin = settings.activeRole === 'admin';

  const [homeRows, setHomeRows] = useState<EditableHomeRow[]>(() =>
    settings.homes.map((h) => ({
      id: h.id,
      originalName: h.name,
      name: h.name,
      budgetStr: String(h.monthlyBudget),
    }))
  );
  const [cycleStartDate, setCycleStartDate] = useState(
    settings.cycleStartDate || getDefaultCycleStartDate()
  );
  const [cycleEndDate, setCycleEndDate] = useState(
    settings.cycleEndDate || getDefaultCycleEndDate()
  );
  const [hapticsEnabled, setHapticsEnabled] = useState(settings.hapticsEnabled);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [budgetAlertThreshold, setBudgetAlertThreshold] = useState<number>(
    settings.budgetAlertThreshold
  );
  const [recurringRules, setRecurringRules] = useState<RecurringExpenseRule[]>(() =>
    (settings.recurringExpenses || []).map((r) => ({ ...r }))
  );
  const [confirmClear, setConfirmClear] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const liveHomeNames = useMemo(() => {
    const names = homeRows.map((r) => r.name.trim()).filter(Boolean);
    return names.length > 0 ? Array.from(new Set(names)) : ['Own Home'];
  }, [homeRows]);

  if (!isOpen) return null;

  const daysRemaining = getDaysRemaining(cycleEndDate || getLocalDateString());

  const handleCloseCancel = () => {
    if (theme !== settings.theme) {
      onPreviewTheme(settings.theme);
    }
    onClose();
  };

  const handleToggleTheme = () => {
    triggerHaptic('selection');
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    onPreviewTheme(nextTheme);
  };

  const handleAddHomeRow = () => {
    triggerHaptic('selection');
    setFormError(null);
    setHomeRows((prev) => [
      ...prev,
      {
        id: createHomeId(`home-${prev.length + 1}`),
        originalName: '',
        name: '',
        budgetStr: '10000',
      },
    ]);
  };

  const handleRemoveHomeRow = (id: string) => {
    if (homeRows.length <= 1) {
      triggerHaptic('error');
      return;
    }
    triggerHaptic('backspace');
    setFormError(null);
    setHomeRows((prev) => prev.filter((row) => row.id !== id));
  };

  const handleUpdateRow = (id: string, field: 'name' | 'budgetStr', value: string) => {
    setFormError(null);
    setHomeRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    if (!isAdmin) {
      // Contributors only save their own personal preferences (theme & haptics)
      onSaveSettings(
        {
          ...settings,
          hapticsEnabled,
          theme,
        },
        []
      );
      onClose();
      return;
    }

    if (cycleStartDate && cycleEndDate && cycleStartDate > cycleEndDate) {
      triggerHaptic('error');
      setFormError('Cycle start date cannot be after cycle end date.');
      return;
    }

    const cleanedHomes: HomeConfig[] = [];
    const seen = new Set<string>();
    const renamedHomes: Array<{ from: string; to: string }> = [];

    for (const row of homeRows) {
      const trimmedName = row.name.trim();
      if (!trimmedName) {
        triggerHaptic('error');
        setFormError('Every household needs a name.');
        return;
      }
      const lower = trimmedName.toLowerCase();
      if (seen.has(lower)) {
        triggerHaptic('error');
        setFormError(`Duplicate home name: "${trimmedName}"`);
        return;
      }
      seen.add(lower);

      if (row.originalName && row.originalName !== trimmedName) {
        renamedHomes.push({ from: row.originalName, to: trimmedName });
      }

      cleanedHomes.push({
        id: row.id,
        name: trimmedName,
        monthlyBudget: Math.max(0, Number(row.budgetStr) || 0),
      });
    }

    if (cleanedHomes.length === 0) {
      triggerHaptic('error');
      setFormError('Keep at least one household.');
      return;
    }

    const renameMap = new Map(renamedHomes.map((r) => [r.from, r.to]));
    const validHomeNames = new Set(cleanedHomes.map((h) => h.name));
    const fallbackHomeName = cleanedHomes[0].name;

    const reconciledRecurring = recurringRules.map((rule) => {
      const renamed = renameMap.get(rule.home);
      const nextHome = renamed
        ? renamed
        : validHomeNames.has(rule.home)
          ? rule.home
          : fallbackHomeName;
      return nextHome === rule.home ? rule : { ...rule, home: nextHome };
    });

    onSaveSettings(
      {
        ...settings,
        homes: cleanedHomes,
        cycleStartDate: cycleStartDate || getDefaultCycleStartDate(),
        cycleEndDate: cycleEndDate || getDefaultCycleEndDate(),
        hapticsEnabled,
        theme,
        budgetAlertThreshold: Math.min(100, Math.max(50, Math.round(budgetAlertThreshold))),
        recurringExpenses: reconciledRecurring,
      },
      renamedHomes
    );
    onClose();
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onRestoreJSON(reader.result);
        onClose();
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const isDark = theme === 'dark';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={handleCloseCancel}
    >
      <div
        className="w-full max-w-[430px] max-h-[90dvh] bg-m3-bg rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden shadow-2xl border border-m3-outline-variant/45"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle & header */}
        <div className="pt-2.5 pb-3 px-5 border-b border-m3-outline-variant/45 shrink-0">
          <div className="w-9 h-1 rounded-full bg-m3-outline-variant mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-m3-on-surface">
                Settings
              </h2>
              <p className="text-[11px] text-m3-on-surface-variant">
                {isAdmin
                  ? 'Account, members, homes, recurring bills & backups'
                  : 'Account, theme, haptics & personal exports'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseCancel}
              aria-label="Close settings"
              className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Settings Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Signed-in Google Account & Verified Role Card */}
          <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-3">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  {isAdmin ? (
                    <ShieldCheck className="w-5 h-5" strokeWidth={2.2} />
                  ) : (
                    <UserCheck className="w-5 h-5" strokeWidth={2.2} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                    {googleUser.displayName || googleUser.email?.split('@')[0] || 'Signed in'}
                  </div>
                  <div className="text-[11px] text-m3-on-surface-variant truncate">
                    {googleUser.email}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  triggerHaptic('selection');
                  onClose();
                  await onSignOutApp();
                }}
                className="h-9 px-3 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-m3-outline-variant/35 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-m3-primary">
                <Cloud className="w-3.5 h-3.5" />
                <span>Cloud Sync active</span>
              </span>
              <span className="font-display font-bold text-m3-on-surface">
                Role: {isAdmin ? 'Admin' : 'Contributor'}
              </span>
            </div>
          </div>

          {/* In-App PWA Install Card (hidden automatically when installed in standalone mode) */}
          <PWAInstallButton variant="card" />

          {/* Dark Mode Toggle (Per-User Preference) */}
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={isDark}
              onClick={handleToggleTheme}
              className="w-full p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  {isDark ? (
                    <Moon className="w-4 h-4" strokeWidth={2.2} />
                  ) : (
                    <Sun className="w-4 h-4" strokeWidth={2.2} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-m3-on-surface">
                    Dark mode
                  </div>
                  <div className="text-xs text-m3-on-surface-variant">
                    {isDark ? 'High-contrast dark theme active' : 'Switch to high-contrast dark theme'}
                  </div>
                </div>
              </div>

              <span
                aria-hidden="true"
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  isDark ? 'bg-m3-primary justify-end' : 'bg-m3-surface-highest justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
              </span>
            </button>
          </div>

          {/* Tactile Haptic Feedback Toggle (Per-User Preference) */}
          <div>
            <button
              type="button"
              role="switch"
              aria-checked={hapticsEnabled}
              onClick={() => {
                const nextVal = !hapticsEnabled;
                setHapticsEnabled(nextVal);
                if (nextVal && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                  try {
                    navigator.vibrate([12, 32, 18]);
                  } catch {
                    // Ignore vibration restrictions
                  }
                }
              }}
              className="w-full p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  <Vibrate className="w-4 h-4" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-m3-on-surface">
                    Haptic feedback
                  </div>
                  <div className="text-xs text-m3-on-surface-variant">
                    Vibrate on keypad presses &amp; step transitions
                  </div>
                </div>
              </div>

              <span
                aria-hidden="true"
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                  hapticsEnabled ? 'bg-m3-primary justify-end' : 'bg-m3-surface-highest justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
              </span>
            </button>
          </div>

          {/* Admin-only Shared Household Controls */}
          {isAdmin ? (
            <>
              {/* Household Members & Invites */}
              <HouseholdMembersSection
                currentUid={googleUser.uid}
                members={members}
                invites={invites}
                onInviteContributor={onInviteContributor}
                onRevokeInvite={onRevokeInvite}
                onRemoveMember={onRemoveMember}
              />

              {/* Homes & Monthly Budgets Manager */}
              <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-m3-on-surface-variant">
                    Homes &amp; monthly budgets (₹)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddHomeRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-m3-primary-container/80 hover:bg-m3-primary-container text-m3-on-primary-container text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                    <span>Add home</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {homeRows.map((row, idx) => (
                    <div key={row.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        aria-label={`Home ${idx + 1} name`}
                        maxLength={32}
                        value={row.name}
                        onChange={(e) => handleUpdateRow(row.id, 'name', e.target.value)}
                        placeholder="Home name"
                        className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                      />
                      <input
                        type="number"
                        aria-label={`${row.name || `Home ${idx + 1}`} monthly budget`}
                        inputMode="numeric"
                        min={0}
                        step={500}
                        value={row.budgetStr}
                        onChange={(e) => handleUpdateRow(row.id, 'budgetStr', e.target.value)}
                        placeholder="₹"
                        className="w-[104px] shrink-0 h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 font-display font-bold tabular-nums text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
                      />
                      {homeRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveHomeRow(row.id)}
                          aria-label={`Remove ${row.name || 'home'}`}
                          className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/60 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Recurring Monthly Expenses Manager */}
              <RecurringExpensesSection
                rules={recurringRules}
                homeNames={liveHomeNames}
                categories={categories}
                customSubs={customSubs}
                onChangeRules={setRecurringRules}
              />

              {/* Budget Alert Limit Setting */}
              <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="budget-alert-slider"
                    className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-m3-on-surface-variant"
                  >
                    <BellRing className="w-3.5 h-3.5 text-m3-primary" />
                    <span>Budget alert limit</span>
                  </label>
                  <span className="font-display text-sm font-extrabold text-m3-primary tabular-nums">
                    {budgetAlertThreshold}%
                  </span>
                </div>

                <input
                  id="budget-alert-slider"
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={budgetAlertThreshold}
                  onChange={(e) => {
                    setBudgetAlertThreshold(Number(e.target.value));
                  }}
                  className="w-full accent-m3-primary cursor-pointer"
                />

                <div className="flex items-center gap-2">
                  {ALERT_PRESETS.map((pct) => {
                    const active = budgetAlertThreshold === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setBudgetAlertThreshold(pct);
                        }}
                        className={`flex-1 min-h-[34px] rounded-full text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                          active
                            ? 'bg-m3-primary text-m3-on-primary'
                            : 'bg-m3-surface border border-m3-outline-variant/65 text-m3-on-surface-variant hover:text-m3-on-surface'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-m3-on-surface-variant">
                  Shows a header warning and alerts on entry save once spending hits {budgetAlertThreshold}% of daily or cycle budget.
                </p>
              </div>

              {/* Budget Cycle Date Range */}
              <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-m3-on-surface-variant">
                    Budget cycle dates
                  </span>
                  <span className="text-xs font-semibold text-m3-primary tabular-nums">
                    {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} remaining
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="cycle-start-date"
                      className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
                    >
                      From (Day 1)
                    </label>
                    <input
                      id="cycle-start-date"
                      type="date"
                      value={cycleStartDate}
                      onChange={(e) => {
                        setCycleStartDate(e.target.value);
                        setFormError(null);
                      }}
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cycle-end-date"
                      className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
                    >
                      To (Cycle end)
                    </label>
                    <input
                      id="cycle-end-date"
                      type="date"
                      value={cycleEndDate}
                      onChange={(e) => {
                        setCycleEndDate(e.target.value);
                        setFormError(null);
                      }}
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-m3-on-surface-variant">
                    Budget &amp; daily allowance recalculate across this entire date range.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setCycleStartDate(getDefaultCycleStartDate());
                      setCycleEndDate(getDefaultCycleEndDate());
                    }}
                    className="text-[11px] font-semibold text-m3-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset to month
                  </button>
                </div>
              </div>

              {formError && <p className="text-xs font-semibold text-m3-error">{formError}</p>}

              {/* Google Sheets Cloud Backup Link (Admin) */}
              <GoogleSheetsBackupSection
                googleUser={googleUser}
                hasAccessToken={hasGoogleToken}
                isSigningIn={isSigningInGoogle}
                sheetId={settings.googleSheetId}
                sheetUrl={settings.googleSheetUrl}
                sheetTitle={settings.googleSheetTitle}
                lastBackupAt={settings.lastSheetBackupAt}
                expenseCount={expenseCount}
                logCount={logCount}
                onSignIn={onGoogleSignInForSheets}
                onSignOut={onSignOutApp}
                onCreateNewSheet={onCreateGoogleSheet}
                onLinkExistingSheet={onLinkGoogleSheet}
                onUnlinkSheet={onUnlinkGoogleSheet}
                onBackupToSheet={onBackupToGoogleSheet}
              />
            </>
          ) : (
            <div className="p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/55 text-xs text-m3-on-surface-variant leading-relaxed">
              Shared household budgets, recurring bills, alert limits, and Google Sheets backups are managed by your household Admin. You can log and edit expenses, add custom categories, and request entry deletions.
            </div>
          )}

          {/* Export & Backup Files */}
          <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-xs font-bold text-m3-on-surface-variant">
                Exports &amp; backup files
              </span>
              <span className="text-xs text-m3-on-surface-variant tabular-nums">
                {expenseCount} {expenseCount === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onExportCSV();
                }}
                disabled={expenseCount === 0}
                className="min-h-[44px] px-3.5 rounded-full bg-m3-surface border border-m3-outline-variant/70 hover:bg-m3-surface-low text-m3-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onBackupJSON();
                }}
                className="min-h-[44px] px-3.5 rounded-full bg-m3-surface border border-m3-outline-variant/70 hover:bg-m3-surface-low text-m3-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <HardDriveDownload className="w-3.5 h-3.5" />
                <span>Backup JSON</span>
              </button>
            </div>

            {isAdmin && (
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    fileInputRef.current?.click();
                  }}
                  className="flex-1 min-h-[44px] px-3.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <HardDriveUpload className="w-3.5 h-3.5" />
                  <span>Restore JSON</span>
                </button>

                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setConfirmClear(true);
                    }}
                    disabled={expenseCount === 0}
                    className="min-h-[44px] px-4 rounded-full bg-m3-error-container/75 hover:bg-m3-error-container text-m3-on-error-container text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllExpenses();
                      setConfirmClear(false);
                    }}
                    className="min-h-[44px] px-4 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Confirm Clear</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Save Settings CTA */}
          <div className="pt-2 pb-1 space-y-3">
            <button
              type="submit"
              className="w-full h-[52px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold active:scale-[0.98] transition-all cursor-pointer"
            >
              {isAdmin ? 'Save settings' : 'Save preferences'}
            </button>

            <div className="flex items-center justify-center gap-3 text-[11px] text-m3-on-surface-variant">
              <a
                href="/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-m3-primary"
              >
                Privacy Policy
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="/privacy.html#account-deletion"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-m3-primary"
              >
                Data Deletion
              </a>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
