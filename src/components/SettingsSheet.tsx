import {
  BellRing,
  Clock,
  Cloud,
  Download,
  HardDriveDownload,
  HardDriveUpload,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  Vibrate,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  type AppSettings,
  type HomeConfig,
  type ThemeMode,
} from '../types/expense';
import {
  setAppLockAutoTimeout,
  setAppLockEnabled,
  type AppLockConfig,
} from '../utils/appLock';
import {
  buildEditableCategoryCatalog,
  serializeManagedCategoryCatalog,
  type CategoryCatalogChanges,
  type EditableCategoryRow,
} from '../utils/categories';
import type { CloudInvite, CloudMember } from '../utils/cloudSync';
import { formatDateTime12Hour } from '../utils/finance';
import type { LinkedSpreadsheetInfo } from '../utils/googleSheets';
import { triggerHaptic } from '../utils/haptics';
import {
  getExternalNotificationsEnabled,
  getSystemNotificationPermission,
  isEmbeddedIframe,
  isIOSBrowserNotStandalone,
  requestSystemNotificationPermission,
  sendSystemNotification,
  setExternalNotificationsEnabled,
  type SystemNotificationPermission,
} from '../utils/notifications';
import { checkForAppUpdate } from '../utils/pwaUpdates';
import { createHomeId, type CustomSubCategoryMap } from '../utils/storage';
import { CategoryManagerSection } from './CategoryManagerSection';
import { GoogleSheetsBackupSection } from './GoogleSheetsBackupSection';
import { HouseholdMembersSection } from './HouseholdMembersSection';
import { PWAInstallButton } from './PWAInstallButton';

export interface CategoryCatalogUpdatePayload {
  customCategories: string[];
  customSubCategories: CustomSubCategoryMap;
  changes: CategoryCatalogChanges;
}

interface SettingsSheetProps {
  isOpen: boolean;
  settings: AppSettings;
  customCategories: string[];
  customSubs: CustomSubCategoryMap;
  lastBackupAt: string;
  lastCloudBackupAt: string;
  autoSheetBackupEnabled: boolean;
  isAutoBackingUpSheet: boolean;
  expenseCount: number;
  logCount: number;
  investmentCount: number;
  debtCount: number;
  debtPaymentCount: number;
  googleUser: User;
  hasGoogleToken: boolean;
  isSigningInGoogle: boolean;
  members: CloudMember[];
  invites: CloudInvite[];
  appLockConfig: AppLockConfig | null;
  onAppLockConfigChanged: (config: AppLockConfig | null) => void;
  onStartPinSetup: () => void;
  onStartPinChange: () => void;
  onRequestDisableAppLock: () => void;
  onLockNow: () => void;
  onClose: () => void;
  onPreviewTheme: (theme: ThemeMode) => void;
  onSaveSettings: (
    next: AppSettings,
    renamedHomes: Array<{ from: string; to: string }>,
    categoryUpdate?: CategoryCatalogUpdatePayload
  ) => void;
  onApplyCategoryCatalog: (categoryUpdate: CategoryCatalogUpdatePayload) => void;
  onGoogleSignInForSheets: () => Promise<void>;
  onSignOutApp: () => Promise<void>;
  onToggleAutoSheetBackup: (enabled: boolean) => void;
  onInviteContributor: (email: string) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onRemoveMember: (member: CloudMember) => Promise<void>;
  onCreateGoogleSheet: () => Promise<LinkedSpreadsheetInfo | null>;
  onLinkGoogleSheet: (spreadsheetId: string) => Promise<LinkedSpreadsheetInfo | null>;
  onUnlinkGoogleSheet: () => void;
  onBackupToGoogleSheet: () => Promise<boolean>;
  onRestoreFromGoogleSheet: () => Promise<string | null>;
  onExportCSV: () => void;
  onBackupJSON: () => void;
  onRestoreJSON: (jsonText: string) => void;
  onClearAllExpenses: () => void;
}

interface EditableHomeRow {
  id: string;
  originalName: string;
  name: string;
  monthlyBudget: number;
}

const AUTO_LOCK_OPTIONS: Array<{ label: string; seconds: number }> = [
  { label: 'Immediate', seconds: 0 },
  { label: '30s', seconds: 30 },
  { label: '2m', seconds: 120 },
];

export function SettingsSheet({
  isOpen,
  settings,
  customCategories,
  customSubs,
  lastBackupAt,
  lastCloudBackupAt,
  autoSheetBackupEnabled,
  isAutoBackingUpSheet,
  expenseCount,
  logCount,
  investmentCount,
  debtCount,
  debtPaymentCount,
  googleUser,
  hasGoogleToken,
  isSigningInGoogle,
  members,
  invites,
  appLockConfig,
  onAppLockConfigChanged,
  onStartPinSetup,
  onStartPinChange,
  onRequestDisableAppLock,
  onLockNow,
  onClose,
  onPreviewTheme,
  onSaveSettings,
  onApplyCategoryCatalog,
  onGoogleSignInForSheets,
  onSignOutApp,
  onToggleAutoSheetBackup,
  onInviteContributor,
  onRevokeInvite,
  onRemoveMember,
  onCreateGoogleSheet,
  onLinkGoogleSheet,
  onUnlinkGoogleSheet,
  onBackupToGoogleSheet,
  onRestoreFromGoogleSheet,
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
      monthlyBudget: h.monthlyBudget,
    }))
  );
  const initialCatalogSnapshot = buildEditableCategoryCatalog(customCategories, customSubs);
  const committedCategoryCatalogRef = useRef<EditableCategoryRow[]>(initialCatalogSnapshot);
  const [categoryRows, setCategoryRows] = useState<EditableCategoryRow[]>(() =>
    initialCatalogSnapshot.map((row) => ({
      ...row,
      subCategories: row.subCategories.map((sub) => ({ ...sub })),
    }))
  );
  const [hapticsEnabled, setHapticsEnabled] = useState(settings.hapticsEnabled);
  const [theme, setTheme] = useState<ThemeMode>(settings.theme);
  const [notifPermission, setNotifPermission] = useState<SystemNotificationPermission>(() =>
    getSystemNotificationPermission()
  );
  const [extNotifEnabled, setExtNotifEnabled] = useState<boolean>(() =>
    getExternalNotificationsEnabled()
  );
  const [isRequestingNotif, setIsRequestingNotif] = useState(false);
  const [testAlertStatus, setTestAlertStatus] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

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

  const handleEnableNotifications = async () => {
    if (notifPermission !== 'default' || isRequestingNotif) return;
    triggerHaptic('selection');
    setIsRequestingNotif(true);
    setTestAlertStatus(null);
    try {
      const nextPerm = await requestSystemNotificationPermission();
      setNotifPermission(nextPerm);
      if (nextPerm === 'granted') {
        setExtNotifEnabled(true);
        setExternalNotificationsEnabled(true);
        triggerHaptic('saveSuccess');
        await sendSystemNotification(
          'Nidhi · External Notifications Enabled',
          isAdmin
            ? 'You will now receive device alerts whenever expenses or delete requests arrive.'
            : 'You will now receive device alerts for new expenses and app updates.',
          { tag: 'nidhi-notif-enabled', force: true }
        );
        setTestAlertStatus('Enabled! Check your device notification bar.');
      }
    } finally {
      setIsRequestingNotif(false);
    }
  };

  const handleToggleExtNotif = () => {
    triggerHaptic('selection');
    const next = !extNotifEnabled;
    setExtNotifEnabled(next);
    setExternalNotificationsEnabled(next);
    setTestAlertStatus(null);
  };

  const handleSendTestNotification = async () => {
    triggerHaptic('selection');
    const sent = await sendSystemNotification(
      'Nidhi · Test Expense Alert',
      'External device notifications are active on this device.',
      { tag: `nidhi-test-${Date.now()}`, force: true }
    );
    setTestAlertStatus(
      sent
        ? 'Test notification sent to your device.'
        : 'Could not dispatch alert. Check browser/OS notification settings.'
    );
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
        monthlyBudget: 0,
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

  const handleUpdateHomeName = (id: string, value: string) => {
    setFormError(null);
    setHomeRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, name: value } : row))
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
        monthlyBudget: row.monthlyBudget,
      });
    }

    if (cleanedHomes.length === 0) {
      triggerHaptic('error');
      setFormError('Keep at least one household.');
      return;
    }

    const serializedCatalog = serializeManagedCategoryCatalog(
      committedCategoryCatalogRef.current,
      categoryRows
    );
    if (serializedCatalog.error) {
      triggerHaptic('error');
      setFormError(serializedCatalog.error);
      return;
    }

    const renameMap = new Map(renamedHomes.map((r) => [r.from, r.to]));
    const validHomeNames = new Set(cleanedHomes.map((h) => h.name));
    const fallbackHomeName = cleanedHomes[0].name;

    const reconciledRecurring = (settings.recurringExpenses || []).map((rule) => {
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
        hapticsEnabled,
        theme,
        recurringExpenses: reconciledRecurring,
      },
      renamedHomes,
      serializedCatalog.changes.changed
        ? {
            customCategories: serializedCatalog.customCategories,
            customSubCategories: serializedCatalog.customSubCategories,
            changes: serializedCatalog.changes,
          }
        : undefined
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
                  ? 'Account, members, categories, homes & backups'
                  : 'Account, theme, notifications & personal exports'}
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

          {/* External Device Notifications (Per-User — Admin & Contributor) */}
          <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-m3-on-surface">
                    External notifications
                  </div>
                  <div className="text-xs text-m3-on-surface-variant">
                    {notifPermission === 'granted'
                      ? extNotifEnabled
                        ? isAdmin
                          ? 'Active · Device alerts on for expenses & delete requests'
                          : 'Active · Device alerts on for expenses & app updates'
                        : 'Muted on this device'
                      : notifPermission === 'denied'
                        ? 'Blocked in browser site settings'
                        : isIOSBrowserNotStandalone()
                          ? 'Add Nidhi to Home Screen to enable iPhone alerts'
                          : notifPermission === 'unsupported'
                            ? 'Not supported in this browser'
                            : isAdmin
                              ? 'Receive device alerts for new expenses & delete requests'
                              : 'Receive device alerts for expenses & app changes'}
                  </div>
                </div>
              </div>

              {notifPermission === 'granted' ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={extNotifEnabled}
                  aria-label="Toggle external notifications on this device"
                  onClick={handleToggleExtNotif}
                  className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center cursor-pointer ${
                    extNotifEnabled
                      ? 'bg-m3-primary justify-end'
                      : 'bg-m3-surface-highest justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
                </button>
              ) : notifPermission === 'default' ? (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  disabled={isRequestingNotif}
                  className="h-9 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {isRequestingNotif ? '...' : 'Enable'}
                </button>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 bg-m3-surface-container text-m3-on-surface-variant">
                  {notifPermission === 'denied' ? 'Blocked' : 'Unavailable'}
                </span>
              )}
            </div>

            {notifPermission === 'granted' && extNotifEnabled && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-m3-outline-variant/35">
                <span className="text-[11px] text-m3-on-surface-variant">
                  Tap alerts in your notification bar to open Ledger
                </span>
                <button
                  type="button"
                  onClick={() => void handleSendTestNotification()}
                  className="text-[11px] font-display font-bold text-m3-primary hover:underline shrink-0 cursor-pointer"
                >
                  Send test
                </button>
              </div>
            )}

            {isEmbeddedIframe() && notifPermission !== 'granted' && (
              <p className="text-[11px] text-m3-on-surface-variant pt-1 border-t border-m3-outline-variant/35">
                Open Nidhi in its standalone link or installed app for full OS notification permissions.
              </p>
            )}

            {testAlertStatus && (
              <p className="text-[11px] font-semibold text-m3-primary">{testAlertStatus}</p>
            )}
          </div>

          {/* App Lock (4-Digit PIN) — Per-User Device Protection */}
          <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-m3-on-surface">
                    App lock (4-digit PIN)
                  </div>
                  <div className="text-xs text-m3-on-surface-variant">
                    {appLockConfig?.enabled
                      ? `Active · Auto-locks ${
                          appLockConfig.autoLockSeconds === 0
                            ? 'immediately'
                            : appLockConfig.autoLockSeconds === 120
                              ? 'after 2 min'
                              : `after ${appLockConfig.autoLockSeconds}s`
                        }`
                      : appLockConfig
                        ? 'Paused on this device · PIN saved'
                        : 'Set a 4-digit PIN to protect Nidhi on this device'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(appLockConfig?.enabled)}
                aria-label="Toggle 4-digit PIN app lock"
                onClick={() => {
                  if (appLockConfig?.enabled) {
                    triggerHaptic('selection');
                    onRequestDisableAppLock();
                  } else if (appLockConfig) {
                    const next = setAppLockEnabled(googleUser.uid, true);
                    onAppLockConfigChanged(next);
                    triggerHaptic('saveSuccess');
                  } else {
                    triggerHaptic('selection');
                    onStartPinSetup();
                  }
                }}
                className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center cursor-pointer ${
                  appLockConfig?.enabled
                    ? 'bg-m3-primary justify-end'
                    : 'bg-m3-surface-highest justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
              </button>
            </div>

            {appLockConfig?.enabled && (
              <div className="pt-2.5 border-t border-m3-outline-variant/35 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-m3-on-surface-variant">
                    Auto-lock in background
                  </span>
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-m3-surface-container">
                    {AUTO_LOCK_OPTIONS.map((opt) => {
                      const active = appLockConfig.autoLockSeconds === opt.seconds;
                      return (
                        <button
                          key={opt.seconds}
                          type="button"
                          onClick={() => {
                            triggerHaptic('selection');
                            const next = setAppLockAutoTimeout(googleUser.uid, opt.seconds);
                            onAppLockConfigChanged(next);
                          }}
                          className={`h-7 px-2.5 rounded-full text-[11px] font-display font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-m3-primary text-m3-on-primary shadow-sm'
                              : 'text-m3-on-surface-variant hover:text-m3-on-surface'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onStartPinChange();
                    }}
                    className="h-9 px-3 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Change PIN</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      onLockNow();
                    }}
                    className="h-9 px-3 rounded-full bg-m3-primary-container/80 hover:bg-m3-primary-container text-m3-on-primary-container text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock now</span>
                  </button>
                </div>
              </div>
            )}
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

              {/* Households / Homes Manager */}
              <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-display text-xs font-bold text-m3-on-surface-variant">
                    Households / Homes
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
                        onChange={(e) => handleUpdateHomeName(row.id, e.target.value)}
                        placeholder="Home name"
                        className="flex-1 min-w-0 h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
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

              {/* Admin Categories & Sub-Categories Manager (saves immediately across the whole app) */}
              <CategoryManagerSection
                rows={categoryRows}
                onChangeRows={(next) => {
                  setFormError(null);
                  setCategoryRows(next);
                  const serialized = serializeManagedCategoryCatalog(
                    committedCategoryCatalogRef.current,
                    next
                  );
                  if (!serialized.error && serialized.changes.changed) {
                    const normalizedCommitted: EditableCategoryRow[] = next.map((row) => ({
                      id: row.id,
                      originalName: row.name.trim().slice(0, 40),
                      name: row.name.trim().slice(0, 40),
                      subCategories: row.subCategories.map((sub) => ({
                        id: sub.id,
                        originalName: sub.name.trim().slice(0, 60),
                        name: sub.name.trim().slice(0, 60),
                      })),
                    }));
                    committedCategoryCatalogRef.current = normalizedCommitted;
                    setCategoryRows(normalizedCommitted);
                    onApplyCategoryCatalog({
                      customCategories: serialized.customCategories,
                      customSubCategories: serialized.customSubCategories,
                      changes: serialized.changes,
                    });
                  }
                }}
              />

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
                autoBackupEnabled={autoSheetBackupEnabled}
                isAutoBackingUp={isAutoBackingUpSheet}
                expenseCount={expenseCount}
                logCount={logCount}
                investmentCount={investmentCount}
                debtCount={debtCount}
                debtPaymentCount={debtPaymentCount}
                onSignIn={onGoogleSignInForSheets}
                onSignOut={onSignOutApp}
                onToggleAutoBackup={onToggleAutoSheetBackup}
                onCreateNewSheet={onCreateGoogleSheet}
                onLinkExistingSheet={onLinkGoogleSheet}
                onUnlinkSheet={onUnlinkGoogleSheet}
                onBackupToSheet={onBackupToGoogleSheet}
                onRestoreFromSheet={onRestoreFromGoogleSheet}
              />
            </>
          ) : (
            <div className="p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/55 text-xs text-m3-on-surface-variant leading-relaxed">
              Shared households, categories, and Google Sheets backups are managed by your household Admin. You can log and edit expenses, mark expenses as recurring, receive update alerts, and request entry deletions.
            </div>
          )}

          {/* Export & Backup Files */}
          <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
            <span className="block font-display text-xs font-bold text-m3-on-surface-variant">
              Exports &amp; backup files
            </span>

            <div className="px-3.5 py-2.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50 space-y-1.5">
              <div className="flex items-center gap-2.5">
                <Cloud className="w-4 h-4 text-m3-primary shrink-0" strokeWidth={2.2} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-display font-bold text-m3-on-surface-variant">
                    Automatic cloud backup
                  </div>
                  <div className="text-xs font-semibold text-m3-on-surface tabular-nums truncate">
                    {lastCloudBackupAt
                      ? `Active · Synced ${formatDateTime12Hour(lastCloudBackupAt)}`
                      : 'Active · Real-time cloud sync'}
                  </div>
                </div>
              </div>
              <div className="pt-1.5 border-t border-m3-outline-variant/35 flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-m3-secondary shrink-0" strokeWidth={2.2} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-display font-bold text-m3-on-surface-variant">
                    Last backup
                  </div>
                  <div className="text-xs font-semibold text-m3-on-surface tabular-nums truncate">
                    {lastBackupAt ? formatDateTime12Hour(lastBackupAt) : 'Not backed up yet'}
                  </div>
                </div>
              </div>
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

            <div className="flex flex-col items-center gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={isCheckingUpdate}
                onClick={async () => {
                  triggerHaptic('selection');
                  setIsCheckingUpdate(true);
                  setUpdateCheckMessage(null);
                  try {
                    const status = await checkForAppUpdate();
                    if (status === 'updating') {
                      setUpdateCheckMessage('New version available — tap Update Now to install.');
                    } else {
                      setUpdateCheckMessage('You are on the latest available version.');
                    }
                  } finally {
                    setIsCheckingUpdate(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-m3-primary hover:underline disabled:opacity-55 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
                <span>{isCheckingUpdate ? 'Checking for updates...' : 'Check for app update'}</span>
              </button>
              {updateCheckMessage && (
                <p className="text-[11px] text-m3-on-surface-variant">{updateCheckMessage}</p>
              )}
            </div>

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
