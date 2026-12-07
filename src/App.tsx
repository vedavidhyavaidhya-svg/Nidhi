import { onAuthStateChanged, type User } from 'firebase/auth';
import { BellRing, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from './firebase';
import { AdminDeleteRequestsModal } from './components/AdminDeleteRequestsModal';
import { DebtsModule } from './components/DebtsModule';
import { InvestmentsModule } from './components/InvestmentsModule';
import { LedgerModule } from './components/LedgerModule';
import { LoginScreen } from './components/LoginScreen';
import { MandatoryUpdateModal } from './components/MandatoryUpdateModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockScreen, type PinScreenMode } from './components/PinLockScreen';
import { RecurringBillsModal } from './components/RecurringBillsModal';
import { SettingsSheet, type CategoryCatalogUpdatePayload } from './components/SettingsSheet';
import { SideNavDrawer } from './components/SideNavDrawer';
import { StepAmount } from './components/StepAmount';
import { StepCategory } from './components/StepCategory';
import { StepHousehold } from './components/StepHousehold';
import { StepPayment } from './components/StepPayment';
import { StepReview } from './components/StepReview';
import { StepSubCategory } from './components/StepSubCategory';
import { SummaryChips } from './components/SummaryChips';
import { TopHeader } from './components/TopHeader';
import {
  ADMIN_ONLY_ACTIVITY_ACTIONS,
  type ActivityActionType,
  type ActivityLogEntry,
  type AppModule,
  type AppSettings,
  type DebtPaymentRecord,
  type DebtRecord,
  type DeleteRequest,
  type ExpenseCategory,
  type ExpenseRecord,
  type Household,
  type InvestmentRecord,
  type PaymentMode,
  type RecurringExpenseRule,
  type ThemeMode,
  type UserRole,
  type WizardDraft,
  type WizardStep,
} from './types/expense';
import {
  clearAppLockConfig,
  loadAppLockConfig,
  setAppLockEnabled,
  type AppLockConfig,
} from './utils/appLock';
import { invokeTopBackHandler, useBackStackCount } from './utils/backNavigation';
import {
  claimSaveSubmission,
  completeSaveSubmission,
  normalizeText,
} from './utils/duplicateGuard';
import {
  clearAllAdminSessionDrafts,
  clearAllSessionDrafts,
  clearAppActiveTimestamp,
  loadAppSessionState,
  patchAppSessionState,
  recordAppActiveNow,
} from './utils/sessionDrafts';
import {
  isManagedCategoryCatalog,
  resolveActiveCategories,
  resolveSubCategoriesForCategory,
} from './utils/categories';
import {
  cloudBatchRenameExpenseCategories,
  cloudBatchRenameExpenseHomes,
  cloudClearAllExpenses,
  cloudCreateActivityLog,
  cloudCreateDebt,
  cloudCreateDeleteRequest,
  cloudCreateExpense,
  cloudCreateInvestment,
  cloudDeleteDebt,
  cloudDeleteExpense,
  cloudDeleteInvestment,
  cloudInviteContributor,
  cloudLogDebtPayment,
  cloudMergeImportedSheetData,
  cloudRemoveContributorMember,
  cloudResolveDeleteRequest,
  cloudRestoreFromBackup,
  cloudRevokeInvite,
  cloudSyncMemberUidsAcrossCollections,
  cloudUpdateDebt,
  cloudUpdateExpense,
  cloudUpdateLedgerConfig,
  loadLedgerMembersByUids,
  loadUserPreferences,
  resolveUserLedgerAccess,
  saveUserPreferences,
  subscribeToActivityLogs,
  subscribeToAdminMembersAndInvites,
  subscribeToDebtPayments,
  subscribeToDebts,
  subscribeToDeleteRequests,
  subscribeToExpenses,
  subscribeToInvestments,
  subscribeToLedgerWorkspace,
  type CloudInvite,
  type CloudMember,
} from './utils/cloudSync';
import {
  computeHomeSpendSummary,
  exportExpensesToCSV,
  formatDateDDMMYYYY,
  formatEntryDateTime12Hour,
  formatINR,
  getLocalDateString,
  type HomeSpendSummary,
} from './utils/finance';
import {
  backupNidhiToGoogleSheet,
  createNidhiBackupSpreadsheet,
  getCachedGoogleAccessToken,
  googleSignInForSheets,
  googleSignOut,
  isAutoSheetBackupEnabled,
  readNidhiFromGoogleSheet,
  setAutoSheetBackupEnabled,
  signInWithGoogleApp,
  verifyLinkedSpreadsheet,
  type LinkedSpreadsheetInfo,
} from './utils/googleSheets';
import { setHapticsEnabled, triggerHaptic } from './utils/haptics';
import { createUuid } from './utils/portfolioMath';
import {
  dismissNotificationBanner,
  getLastSeenActivityTimestamp,
  getLastSeenExpenseTimestamp,
  getSystemNotificationPermission,
  isNotificationBannerDismissed,
  requestSystemNotificationPermission,
  sendSystemNotification,
  setExternalNotificationsEnabled,
  setLastSeenActivityTimestamp,
  setLastSeenExpenseTimestamp,
  type SystemNotificationPermission,
} from './utils/notifications';
import {
  applyPwaUpdate,
  getPwaUpdateState,
  subscribeToPwaUpdate,
  type PwaUpdateState,
} from './utils/pwaUpdates';
import { formatOrdinalDay, generateDueRecurringExpenses, getMonthKey } from './utils/recurring';
import {
  createActivityLogEntry,
  createRecurringRuleId,
  downloadLedgerBackup,
  loadActivityLogs,
  loadCustomCategories,
  loadCustomSubCategories,
  loadDeleteRequests,
  loadExpenses,
  loadSettings,
  parseLedgerBackup,
  saveActivityLogs,
  saveCustomCategories,
  saveCustomSubCategories,
  saveDeleteRequests,
  saveExpenses,
  saveSettings,
  type CustomSubCategoryMap,
} from './utils/storage';

type AuthGateStatus = 'loading' | 'signed_out' | 'resolving' | 'authorized' | 'not_invited';

const LAST_LOCAL_BACKUP_KEY = 'nidhi_last_local_backup_at_v1';

const CONTRIBUTOR_UPDATE_NOTIFY_ACTIONS = new Set<ActivityActionType>([
  'expense_updated',
  'expense_deleted',
  'expense_restored',
  'delete_approved',
  'delete_rejected',
  'settings_updated',
  'home_added',
  'home_renamed',
  'home_removed',
  'recurring_added',
  'recurring_updated',
  'recurring_toggled',
  'recurring_deleted',
  'custom_category_added',
  'category_updated',
  'category_deleted',
  'custom_subcategory_added',
  'subcategory_updated',
  'subcategory_deleted',
  'json_restored',
  'ledger_cleared',
]);

function loadLastLocalBackupAt(): string {
  try {
    return window.localStorage.getItem(LAST_LOCAL_BACKUP_KEY) || '';
  } catch {
    return '';
  }
}

function saveLastLocalBackupAt(iso: string): void {
  try {
    window.localStorage.setItem(LAST_LOCAL_BACKUP_KEY, iso);
  } catch {
    // Ignore storage quota errors
  }
}

function createInitialDraft(preferredHome: Household): WizardDraft {
  const today = new Date();
  return {
    rawAmount: '',
    category: null,
    subCategory: '',
    home: preferredHome,
    paymentMode: 'UPI',
    date: getLocalDateString(today),
    note: '',
    isRecurring: false,
    recurringDayOfMonth: today.getDate(),
    recurringTitle: '',
  };
}

export default function App() {
  // Auth & Cloud Sync Gate state
  const [authStatus, setAuthStatus] = useState<AuthGateStatus>('loading');
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [authorizedRole, setAuthorizedRole] = useState<UserRole>('contributor');
  const [isBootstrapAdmin, setIsBootstrapAdmin] = useState(false);
  const [hasGoogleToken, setHasGoogleToken] = useState(false);
  const [isSigningInApp, setIsSigningInApp] = useState(false);
  const [isSigningInSheets, setIsSigningInSheets] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [uninvitedEmail, setUninvitedEmail] = useState<string>('');
  const [cloudReady, setCloudReady] = useState(false);

  // Cloud workspace roster, members, and invites
  const [memberUids, setMemberUids] = useState<string[]>([]);
  const [members, setMembers] = useState<CloudMember[]>([]);
  const [invites, setInvites] = useState<CloudInvite[]>([]);

  // Core application state (cached locally + live-synced via Firestore)
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => loadExpenses());
  const [customCategories, setCustomCategories] = useState<string[]>(() => loadCustomCategories());
  const [customSubs, setCustomSubs] = useState<CustomSubCategoryMap>(() => loadCustomSubCategories());
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(() => loadActivityLogs());
  const [deleteRequests, setDeleteRequests] = useState<DeleteRequest[]>(() => loadDeleteRequests());
  // Strictly Admin-only collections (never cached in localStorage or subscribed on Contributor sessions)
  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [debtPayments, setDebtPayments] = useState<DebtPaymentRecord[]>([]);

  const [previewTheme, setPreviewTheme] = useState<ThemeMode | null>(null);
  const [activeModule, setActiveModule] = useState<AppModule>(() => {
    const saved = loadAppSessionState().activeModule;
    if (saved === 'ledger' || saved === 'entry' || saved === 'investments' || saved === 'debts') {
      return saved;
    }
    return 'ledger';
  });
  const [step, setStep] = useState<WizardStep>(() => {
    const savedStep = loadAppSessionState().entryStep;
    if (savedStep && savedStep >= 1 && savedStep <= 6) {
      return savedStep;
    }
    return 1;
  });
  const [draft, setDraft] = useState<WizardDraft>(() => {
    const initial = loadSettings();
    const base = createInitialDraft(initial.homes[0]?.name || 'Own Home');
    const savedDraft = loadAppSessionState().entryDraft;
    if (savedDraft && typeof savedDraft === 'object') {
      return { ...base, ...savedDraft };
    }
    return base;
  });

  const [savedRecord, setSavedRecord] = useState<ExpenseRecord | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [deleteRequestsOpen, setDeleteRequestsOpen] = useState(false);
  const [lastLocalBackupAt, setLastLocalBackupAt] = useState<string>(() => loadLastLocalBackupAt());
  const [lastCloudBackupAt, setLastCloudBackupAt] = useState<string>('');
  const [autoSheetBackupEnabled, setAutoSheetBackupEnabledState] = useState<boolean>(false);
  const [isAutoBackingUpSheet, setIsAutoBackingUpSheet] = useState<boolean>(false);
  const autoSheetTimerRef = useRef<number | null>(null);
  const lastAutoSheetSignatureRef = useRef<string>('');
  const autoSheetBackupInFlightRef = useRef<boolean>(false);

  // 4-Digit PIN App Lock state (per-user device protection)
  const [pinScreenMode, setPinScreenMode] = useState<'none' | PinScreenMode>('none');
  const [appLockConfig, setAppLockConfig] = useState<AppLockConfig | null>(null);
  const hiddenAtRef = useRef<number | null>(null);

  // External OS notification permission state & one-tap activation banner
  const [notifPermission, setNotifPermission] = useState<SystemNotificationPermission>(() =>
    getSystemNotificationPermission()
  );
  const [notifBannerDismissed, setNotifBannerDismissed] = useState<boolean>(() =>
    isNotificationBannerDismissed()
  );

  const [toast, setToast] = useState<{ message: string; undoRecord?: ExpenseRecord } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  // Mandatory in-app PWA update state
  const [pwaUpdate, setPwaUpdate] = useState<PwaUpdateState>(() => getPwaUpdateState());

  useEffect(() => {
    return subscribeToPwaUpdate(setPwaUpdate);
  }, []);

  // Browser / Android PWA Back-navigation guard so pressing Back inside +Add, Investments, Debts, wizards, or modals returns within Nidhi cleanly without closing the app
  const childBackStackCount = useBackStackCount();
  const [popSeq, setPopSeq] = useState(0);

  const isAtRootView =
    activeModule === 'ledger' &&
    !drawerOpen &&
    !settingsOpen &&
    !recurringModalOpen &&
    !deleteRequestsOpen &&
    pinScreenMode === 'none' &&
    childBackStackCount === 0;

  const navStateRef = useRef({
    activeModule,
    step,
    savedRecord,
    drawerOpen,
    settingsOpen,
    recurringModalOpen,
    deleteRequestsOpen,
    pinScreenMode,
    updateAvailable: pwaUpdate.updateAvailable,
  });

  useEffect(() => {
    navStateRef.current = {
      activeModule,
      step,
      savedRecord,
      drawerOpen,
      settingsOpen,
      recurringModalOpen,
      deleteRequestsOpen,
      pinScreenMode,
      updateAvailable: pwaUpdate.updateAvailable,
    };
  }, [
    activeModule,
    step,
    savedRecord,
    drawerOpen,
    settingsOpen,
    recurringModalOpen,
    deleteRequestsOpen,
    pinScreenMode,
    pwaUpdate.updateAvailable,
  ]);

  useEffect(() => {
    if (authStatus !== 'authorized') return;
    const needsGuard = !isAtRootView || pwaUpdate.updateAvailable;
    const hasGuard = Boolean(window.history.state && window.history.state.nidhiGuard === true);

    if (needsGuard && !hasGuard) {
      window.history.pushState({ nidhiGuard: true }, '');
    }
  }, [authStatus, isAtRootView, pwaUpdate.updateAvailable, popSeq]);

  useEffect(() => {
    const onPopState = () => {
      const cur = navStateRef.current;

      // Mandatory update modal and active PIN lock screen cannot be dismissed via Back
      if (cur.updateAvailable || cur.pinScreenMode === 'unlock') {
        window.history.pushState({ nidhiGuard: true }, '');
        return;
      }

      if (
        cur.pinScreenMode === 'setup' ||
        cur.pinScreenMode === 'change' ||
        cur.pinScreenMode === 'verify_disable'
      ) {
        triggerHaptic('stepBack');
        setPinScreenMode('none');
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.drawerOpen) {
        triggerHaptic('stepBack');
        setDrawerOpen(false);
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.deleteRequestsOpen) {
        triggerHaptic('stepBack');
        setDeleteRequestsOpen(false);
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.recurringModalOpen) {
        triggerHaptic('stepBack');
        setRecurringModalOpen(false);
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.settingsOpen) {
        triggerHaptic('stepBack');
        setPreviewTheme(null);
        setSettingsOpen(false);
        setNotifPermission(getSystemNotificationPermission());
        setPopSeq((n) => n + 1);
        return;
      }

      // Let active child wizards, modals, or sub-tabs handle Back in LIFO order
      if (invokeTopBackHandler()) {
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.activeModule === 'entry') {
        triggerHaptic('stepBack');
        if (cur.savedRecord) {
          setSavedRecord(null);
          setActiveModule('ledger');
        } else if (cur.step > 1) {
          setStep((cur.step - 1) as WizardStep);
        } else {
          setActiveModule('ledger');
        }
        setPopSeq((n) => n + 1);
        return;
      }

      if (cur.activeModule === 'investments' || cur.activeModule === 'debts') {
        triggerHaptic('stepBack');
        setActiveModule('ledger');
        setPopSeq((n) => n + 1);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const settingsRef = useRef(settings);
  const expensesRef = useRef(expenses);
  const customCategoriesRef = useRef(customCategories);
  const customSubsRef = useRef(customSubs);
  const activityLogsRef = useRef(activityLogs);
  const deleteRequestsRef = useRef(deleteRequests);
  const investmentsRef = useRef(investments);
  const debtsRef = useRef(debts);
  const debtPaymentsRef = useRef(debtPayments);
  const googleUserRef = useRef(googleUser);
  const memberUidsRef = useRef(memberUids);
  const lastCheckedDateRef = useRef(getLocalDateString());
  const prevPendingDeleteCountRef = useRef<number | null>(null);

  // Track per-doc memberUids so Admin automatically backfills newly joined Contributors
  const expenseMemberMapRef = useRef<Map<string, string[]>>(new Map());
  const deleteReqMemberMapRef = useRef<Map<string, string[]>>(new Map());
  const logMemberMapRef = useRef<Map<string, string[]>>(new Map());
  const recurringCheckedForSessionRef = useRef(false);
  const lastResolvedUidRef = useRef<string | null>(null);
  const notifiedExpenseIdsRef = useRef<Set<string>>(new Set());
  const notifiedActivityIdsRef = useRef<Set<string>>(new Set());

  settingsRef.current = settings;
  expensesRef.current = expenses;
  customCategoriesRef.current = customCategories;
  customSubsRef.current = customSubs;
  activityLogsRef.current = activityLogs;
  deleteRequestsRef.current = deleteRequests;
  investmentsRef.current = investments;
  debtsRef.current = debts;
  debtPaymentsRef.current = debtPayments;
  googleUserRef.current = googleUser;
  memberUidsRef.current = memberUids;

  const isAdminSession = authorizedRole === 'admin' && settings.activeRole === 'admin';

  // Strict Admin-only route gate: Contributors are always redirected back to Expenses (ledger)
  // Wait until authStatus === 'authorized' so restored Admin routes aren't wiped during cold boot.
  useEffect(() => {
    if (authStatus !== 'authorized') return;
    if (!isAdminSession && (activeModule === 'investments' || activeModule === 'debts')) {
      setActiveModule('ledger');
      clearAllAdminSessionDrafts();
    }
  }, [authStatus, isAdminSession, activeModule]);

  // Persist current module and in-progress expense entry draft so switching apps or OS tab reloads resume right where the user left off
  useEffect(() => {
    if (authStatus !== 'authorized') return;
    if ((activeModule === 'investments' || activeModule === 'debts') && !isAdminSession) return;
    patchAppSessionState({
      activeModule,
      entryStep: activeModule === 'entry' && !savedRecord ? step : 1,
      entryDraft: activeModule === 'entry' && !savedRecord ? draft : undefined,
    });
  }, [authStatus, isAdminSession, activeModule, step, draft, savedRecord]);

  // Exclude investment/debt activity entries from Contributor sessions
  const visibleActivityLogs = useMemo(() => {
    if (isAdminSession) return activityLogs;
    return activityLogs.filter((entry) => !ADMIN_ONLY_ACTIVITY_ACTIONS.has(entry.action));
  }, [activityLogs, isAdminSession]);

  const effectiveTheme: ThemeMode = previewTheme ?? settings.theme;
  const isDark = effectiveTheme === 'dark';

  const activeActorName = useMemo(() => {
    const emailOrName = googleUser?.displayName || googleUser?.email;
    return emailOrName || settings.activeLogger || 'User';
  }, [googleUser, settings.activeLogger]);

  const lastBackupAt = useMemo(() => {
    const candidates = [
      lastCloudBackupAt || '',
      settings.lastSheetBackupAt || '',
      lastLocalBackupAt || '',
    ].filter(Boolean);
    if (candidates.length === 0) return '';
    return candidates.reduce((latest, cur) => (cur >= latest ? cur : latest));
  }, [lastCloudBackupAt, settings.lastSheetBackupAt, lastLocalBackupAt]);

  const pendingDeleteCount = useMemo(
    () => deleteRequests.filter((r) => r.status === 'pending').length,
    [deleteRequests]
  );

  const activeCategories = useMemo(
    () => resolveActiveCategories(customCategories, customSubs),
    [customCategories, customSubs]
  );

  const allCategories = useMemo(() => {
    const merged = new Set<string>(activeCategories);
    for (const e of expenses) {
      if (e.category) merged.add(e.category);
    }
    for (const r of settings.recurringExpenses || []) {
      if (r.category) merged.add(r.category);
    }
    return Array.from(merged);
  }, [activeCategories, expenses, settings.recurringExpenses]);

  const showToast = useCallback((message: string, undoRecord?: ExpenseRecord) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, undoRecord });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const reportCloudError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      console.error(err);
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('Quota exceeded')) {
        showToast('Daily cloud sync quota reached. Quota resets tomorrow.');
      } else {
        showToast(fallbackMessage);
      }
    },
    [showToast]
  );

  const appendLog = useCallback(
    (
      action: ActivityActionType,
      title: string,
      details: string,
      overrides?: { actor?: string; role?: UserRole }
    ) => {
      const user = googleUserRef.current;
      const actor =
        overrides?.actor ||
        user?.displayName ||
        user?.email ||
        settingsRef.current.activeLogger ||
        'User';
      const role = overrides?.role ?? settingsRef.current.activeRole;

      const entry = createActivityLogEntry({
        action,
        title,
        details,
        actor,
        role,
      });

      setActivityLogs((prev) => [entry, ...prev].slice(0, 1500));

      if (user) {
        const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [user.uid];
        void cloudCreateActivityLog(entry, user.uid, uids).catch((err) => {
          console.error('Failed to sync activity log:', err);
        });
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
      if (autoSheetTimerRef.current) window.clearTimeout(autoSheetTimerRef.current);
    };
  }, []);

  // Sync <html class="dark"> and theme-color meta tag across both Login and main views
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#120F21' : '#F6F7FC');
    }
  }, [isDark]);

  // Open requested module from URL/hash (strictly blocking investments/debts for Contributors)
  useEffect(() => {
    const syncRouteFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const openParam = (params.get('open') || '').toLowerCase();
      const hashRoute = window.location.hash.replace(/^#\/?/, '').toLowerCase();
      const requested = openParam || hashRoute;

      if (requested === 'investments' || requested === 'debts') {
        if (isAdminSession) {
          setActiveModule(requested as AppModule);
        } else {
          setActiveModule('ledger');
          if (hashRoute) {
            window.history.replaceState(
              window.history.state,
              '',
              `${window.location.pathname}${window.location.search}`
            );
          }
        }
      } else if (openParam === 'ledger') {
        setActiveModule('ledger');
      }

      if (openParam) {
        params.delete('open');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${
          isAdminSession ? window.location.hash : ''
        }`;
        window.history.replaceState(window.history.state, '', cleanUrl);
      }
    };

    syncRouteFromUrl();
    window.addEventListener('hashchange', syncRouteFromUrl);

    const handleCustomOpenLedger = () => setActiveModule('ledger');
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NIDHI_OPEN_LEDGER') {
        setActiveModule('ledger');
      }
    };

    window.addEventListener('nidhi:open-ledger', handleCustomOpenLedger);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      window.removeEventListener('hashchange', syncRouteFromUrl);
      window.removeEventListener('nidhi:open-ledger', handleCustomOpenLedger);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [isAdminSession]);

  // Persist local cache mirror
  useEffect(() => {
    setHapticsEnabled(settings.hapticsEnabled);
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveExpenses(expenses);
  }, [expenses]);

  useEffect(() => {
    saveCustomCategories(customCategories);
  }, [customCategories]);

  useEffect(() => {
    saveCustomSubCategories(customSubs);
  }, [customSubs]);

  useEffect(() => {
    saveActivityLogs(activityLogs);
  }, [activityLogs]);

  useEffect(() => {
    saveDeleteRequests(deleteRequests);
  }, [deleteRequests]);

  // Resolve Firebase Auth user access against Firestore workspace / invites
  const resolveAccessForUser = useCallback(
    async (user: User) => {
      setAuthStatus('resolving');
      setAuthError(null);
      recurringCheckedForSessionRef.current = false;

      try {
        const access = await resolveUserLedgerAccess(user, {
          settings: settingsRef.current,
          expenses: expensesRef.current,
          customCategories: customCategoriesRef.current,
          customSubCategories: customSubsRef.current,
          deleteRequests: deleteRequestsRef.current,
          activityLogs: activityLogsRef.current,
        });

        if (access.status === 'not_invited') {
          lastResolvedUidRef.current = null;
          setUninvitedEmail(access.email);
          setAuthStatus('not_invited');
          return;
        }

        // Load user's private UI preferences (theme & haptics)
        let userTheme = settingsRef.current.theme;
        let userHaptics = settingsRef.current.hapticsEnabled;
        try {
          const prefs = await loadUserPreferences(user.uid);
          if (prefs) {
            userTheme = prefs.theme;
            userHaptics = prefs.hapticsEnabled;
          }
        } catch {
          // Keep current local preferences if not set yet
        }

        lastResolvedUidRef.current = user.uid;
        memberUidsRef.current = access.memberUids;
        setMemberUids(access.memberUids);
        setAuthorizedRole(access.role);
        setIsBootstrapAdmin(access.isBootstrapAdmin);
        setSettings((prev) => ({
          ...prev,
          activeRole: access.role,
          activeLogger: user.displayName || user.email || prev.activeLogger,
          theme: userTheme,
          hapticsEnabled: userHaptics,
        }));

        const lockCfg = loadAppLockConfig(user.uid);
        setAppLockConfig(lockCfg);
        setAutoSheetBackupEnabledState(isAutoSheetBackupEnabled(user.uid));
        if (!lockCfg) {
          setPinScreenMode('setup');
        } else if (lockCfg.enabled) {
          const lastActiveAt = loadAppSessionState().lastActiveAt || 0;
          const withinGraceWindow =
            lockCfg.autoLockSeconds > 0 &&
            lastActiveAt > 0 &&
            (Date.now() - lastActiveAt) / 1000 < lockCfg.autoLockSeconds;
          if (withinGraceWindow) {
            recordAppActiveNow();
            setPinScreenMode('none');
          } else {
            setPinScreenMode('unlock');
          }
        } else {
          setPinScreenMode('none');
        }

        setAuthStatus('authorized');

        if (access.migratedLocalCount && access.migratedLocalCount > 0) {
          showToast(`Synced ${access.migratedLocalCount} local entries to Nidhi Cloud`);
        } else if (access.justJoined) {
          appendLog(
            'member_joined',
            `${user.displayName || user.email || 'Contributor'} joined Nidhi`,
            `Accepted invite as Contributor (${user.email || ''})`,
            { actor: user.displayName || user.email || 'Contributor', role: 'contributor' }
          );
          showToast('Joined household ledger as Contributor');
        }
      } catch (err) {
        console.error('Access resolution failed:', err);
        lastResolvedUidRef.current = null;
        setAuthError(
          err instanceof Error
            ? err.message.includes('Quota exceeded')
              ? 'Daily cloud sync quota reached. Quota resets tomorrow.'
              : 'Could not connect to Nidhi Cloud. Please try again.'
            : 'Could not connect to Nidhi Cloud.'
        );
        setAuthStatus('signed_out');
      }
    },
    [appendLog, showToast]
  );

  // Direct Firebase Auth listener (handles app login cleanly without racing Google Sheets popup)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (user) {
        setGoogleUser(user);
        setHasGoogleToken(Boolean(getCachedGoogleAccessToken()));
        if (lastResolvedUidRef.current !== user.uid) {
          void resolveAccessForUser(user);
        }
      } else {
        lastResolvedUidRef.current = null;
        notifiedExpenseIdsRef.current.clear();
        notifiedActivityIdsRef.current.clear();
        hiddenAtRef.current = null;
        setGoogleUser(null);
        setHasGoogleToken(false);
        setAuthorizedRole('contributor');
        setIsBootstrapAdmin(false);
        setCloudReady(false);
        setMemberUids([]);
        setMembers([]);
        setInvites([]);
        setInvestments([]);
        setDebts([]);
        setDebtPayments([]);
        setActiveModule('ledger');
        setAppLockConfig(null);
        setPinScreenMode('none');
        setAuthStatus('signed_out');
      }
    });
    return unsub;
  }, [resolveAccessForUser]);

  // Auto-lock Nidhi when returning from background after configured inactivity timeout
  // Keep open modals, current screen, and unsaved form drafts intact when switching apps or unlocking
  useEffect(() => {
    if (authStatus !== 'authorized' || !googleUser) return;

    const markBackgrounded = () => {
      hiddenAtRef.current = Date.now();
      if (pinScreenMode === 'none') {
        recordAppActiveNow();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markBackgrounded();
        return;
      }

      if (document.visibilityState === 'visible') {
        const hiddenAt = hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (hiddenAt === null || isSigningInSheets || pinScreenMode !== 'none') return;

        const cfg = loadAppLockConfig(googleUser.uid);
        if (!cfg?.enabled) {
          recordAppActiveNow();
          return;
        }

        const elapsedSeconds = (Date.now() - hiddenAt) / 1000;
        if (elapsedSeconds >= cfg.autoLockSeconds) {
          setPreviewTheme(null);
          setPinScreenMode('unlock');
        } else {
          recordAppActiveNow();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', markBackgrounded);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', markBackgrounded);
    };
  }, [authStatus, googleUser, isSigningInSheets, pinScreenMode]);

  // Attach real-time Firestore listeners ONLY after user is authenticated & authorized
  useEffect(() => {
    if (authStatus !== 'authorized' || !googleUser) return;

    const uid = googleUser.uid;
    const isAdminUser = authorizedRole === 'admin';
    setCloudReady(false);

    const onSubError = (err: Error) => {
      reportCloudError(err, 'Cloud sync interrupted. Check connection.');
    };

    const unsubWorkspace = subscribeToLedgerWorkspace(
      (ws) => {
        setMemberUids(ws.memberUids);
        setCustomCategories(ws.customCategories);
        setCustomSubs(ws.customSubCategories);
        setSettings((prev) => ({
          ...prev,
          homes: ws.homes,
          cycleStartDate: ws.cycleStartDate,
          cycleEndDate: ws.cycleEndDate,
          budgetAlertThreshold: ws.budgetAlertThreshold,
          recurringExpenses: ws.recurringExpenses,
          googleSheetId: ws.googleSheetId,
          googleSheetUrl: ws.googleSheetUrl,
          googleSheetTitle: ws.googleSheetTitle,
          lastSheetBackupAt: ws.lastSheetBackupAt,
        }));
        setLastCloudBackupAt(new Date().toISOString());
        setCloudReady(true);

        if (isBootstrapAdmin && ws.memberUids.length > 0) {
          void cloudSyncMemberUidsAcrossCollections(
            ws.memberUids,
            expenseMemberMapRef.current,
            deleteReqMemberMapRef.current,
            logMemberMapRef.current
          ).catch((e) => console.error('Member sync error:', e));
        }
      },
      () => {
        lastResolvedUidRef.current = null;
        setAuthStatus('not_invited');
      },
      onSubError
    );

    const unsubExpenses = subscribeToExpenses(
      uid,
      isBootstrapAdmin,
      (list, docMemberMap, meta) => {
        expenseMemberMapRef.current = docMemberMap;
        setExpenses(list);
        setLastCloudBackupAt(new Date().toISOString());

        const newestCreatedAt =
          list.reduce(
            (latest, item) => (item.createdAt > latest ? item.createdAt : latest),
            ''
          ) || new Date().toISOString();

        if (meta.isInitial) {
          const lastSeen = getLastSeenExpenseTimestamp(uid);
          if (lastSeen) {
            const missedRemote = list
              .filter((rec) => {
                const author = meta.authorUidMap.get(rec.id);
                return (
                  Boolean(author) &&
                  author !== uid &&
                  rec.createdAt > lastSeen &&
                  !notifiedExpenseIdsRef.current.has(rec.id)
                );
              })
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .slice(-5);

            if (missedRemote.length > 0) {
              for (const rec of missedRemote) {
                notifiedExpenseIdsRef.current.add(rec.id);
              }
              triggerHaptic('saveSuccess');

              const latestMissed = missedRemote[missedRemote.length - 1];
              const notifBody =
                missedRemote.length === 1
                  ? `${latestMissed.logger} added ${formatINR(latestMissed.amount)} · ${latestMissed.subCategory} (${latestMissed.home}) · ${formatEntryDateTime12Hour(latestMissed)}`
                  : `${missedRemote.length} new expenses logged while away. Latest: ${latestMissed.logger} · ${formatINR(latestMissed.amount)} (${latestMissed.subCategory})`;
              void sendSystemNotification('Nidhi · New Expense Added', notifBody, {
                tag: `nidhi-exp-missed-${latestMissed.id}`,
                url: '/?open=ledger',
              });
            }
          }
          setLastSeenExpenseTimestamp(uid, newestCreatedAt);
        } else if (meta.newlyAdded.length > 0) {
          const incomingRemote = meta.newlyAdded.filter(
            (item) =>
              Boolean(item.authorUid) &&
              item.authorUid !== uid &&
              !notifiedExpenseIdsRef.current.has(item.record.id)
          );

          if (incomingRemote.length > 0) {
            triggerHaptic('saveSuccess');
            for (const { record } of incomingRemote) {
              notifiedExpenseIdsRef.current.add(record.id);
              void sendSystemNotification(
                'Nidhi · New Expense Added',
                `${record.logger} added ${formatINR(record.amount)} · ${record.subCategory} (${record.home}) · ${formatEntryDateTime12Hour(record)}`,
                {
                  tag: `nidhi-exp-${record.id}`,
                  url: '/?open=ledger',
                }
              );
            }
          }
          setLastSeenExpenseTimestamp(uid, newestCreatedAt);
        }

        if (isBootstrapAdmin && memberUidsRef.current.length > 0) {
          void cloudSyncMemberUidsAcrossCollections(
            memberUidsRef.current,
            docMemberMap,
            deleteReqMemberMapRef.current,
            logMemberMapRef.current
          ).catch((e) => console.error('Expense member sync error:', e));
        }
      },
      onSubError
    );

    const unsubDeleteReqs = subscribeToDeleteRequests(
      uid,
      isBootstrapAdmin,
      (list, docMemberMap) => {
        deleteReqMemberMapRef.current = docMemberMap;
        setDeleteRequests(list);

        // Live Admin external notification when a new pending delete request arrives from a Contributor
        const nextPending = list.filter((r) => r.status === 'pending').length;
        if (
          isAdminUser &&
          prevPendingDeleteCountRef.current !== null &&
          nextPending > prevPendingDeleteCountRef.current
        ) {
          triggerHaptic('budgetWarning');
          void sendSystemNotification(
            'Nidhi · Delete Request',
            'A Contributor requested to delete an expense. Tap to review.',
            {
              tag: 'nidhi-delete-request',
              url: '/?open=ledger',
            }
          );
        }
        prevPendingDeleteCountRef.current = nextPending;

        if (isBootstrapAdmin && memberUidsRef.current.length > 0) {
          void cloudSyncMemberUidsAcrossCollections(
            memberUidsRef.current,
            expenseMemberMapRef.current,
            docMemberMap,
            logMemberMapRef.current
          ).catch((e) => console.error('Delete request member sync error:', e));
        }
      },
      onSubError
    );

    const unsubLogs = subscribeToActivityLogs(
      uid,
      isBootstrapAdmin,
      (list, docMemberMap, meta) => {
        logMemberMapRef.current = docMemberMap;
        setActivityLogs(list);

        if (!isAdminUser) {
          const newestTs =
            list.reduce(
              (latest, item) => (item.timestamp > latest ? item.timestamp : latest),
              ''
            ) || new Date().toISOString();

          if (meta.isInitial) {
            const lastSeenAct = getLastSeenActivityTimestamp(uid);
            if (lastSeenAct) {
              const missedUpdates = list
                .filter((entry) => {
                  const actorUid = meta.actorUidMap.get(entry.id);
                  return (
                    Boolean(actorUid) &&
                    actorUid !== uid &&
                    CONTRIBUTOR_UPDATE_NOTIFY_ACTIONS.has(entry.action) &&
                    entry.timestamp > lastSeenAct &&
                    !notifiedActivityIdsRef.current.has(entry.id)
                  );
                })
                .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
                .slice(-5);

              if (missedUpdates.length > 0) {
                for (const entry of missedUpdates) {
                  notifiedActivityIdsRef.current.add(entry.id);
                }
                const latestUpd = missedUpdates[missedUpdates.length - 1];
                const body =
                  missedUpdates.length === 1
                    ? `${latestUpd.actor}: ${latestUpd.title}${latestUpd.details ? ` · ${latestUpd.details}` : ''}`
                    : `${missedUpdates.length} app updates while away. Latest: ${latestUpd.title}`;
                void sendSystemNotification('Nidhi · App Updated', body, {
                  tag: `nidhi-update-missed-${latestUpd.id}`,
                  url: '/?open=ledger',
                });
                showToast(
                  missedUpdates.length === 1
                    ? `Update: ${latestUpd.title}`
                    : `${missedUpdates.length} updates synced`
                );
              }
            }
            setLastSeenActivityTimestamp(uid, newestTs);
          } else if (meta.newlyAdded.length > 0) {
            const incomingUpdates = meta.newlyAdded.filter(
              (item) =>
                Boolean(item.actorUid) &&
                item.actorUid !== uid &&
                CONTRIBUTOR_UPDATE_NOTIFY_ACTIONS.has(item.entry.action) &&
                !notifiedActivityIdsRef.current.has(item.entry.id)
            );

            if (incomingUpdates.length > 0) {
              triggerHaptic('selection');
              for (const { entry } of incomingUpdates) {
                notifiedActivityIdsRef.current.add(entry.id);
                void sendSystemNotification(
                  'Nidhi · App Updated',
                  `${entry.actor}: ${entry.title}${entry.details ? ` · ${entry.details}` : ''}`,
                  {
                    tag: `nidhi-update-${entry.id}`,
                    url: '/?open=ledger',
                  }
                );
              }
              const latest = incomingUpdates[incomingUpdates.length - 1].entry;
              showToast(`Update: ${latest.title}`);
            }
            setLastSeenActivityTimestamp(uid, newestTs);
          }
        }
      },
      onSubError
    );

    let unsubAdminRoster: (() => void) | null = null;
    let unsubInvestments: (() => void) | null = null;
    let unsubDebts: (() => void) | null = null;
    let unsubDebtPayments: (() => void) | null = null;

    if (isAdminUser) {
      unsubAdminRoster = subscribeToAdminMembersAndInvites(
        (mList) => setMembers(mList),
        (iList) => setInvites(iList),
        onSubError
      );
      unsubInvestments = subscribeToInvestments(
        uid,
        isBootstrapAdmin,
        (list) => setInvestments(list),
        onSubError
      );
      unsubDebts = subscribeToDebts(
        uid,
        isBootstrapAdmin,
        (list) => setDebts(list),
        onSubError
      );
      unsubDebtPayments = subscribeToDebtPayments(
        uid,
        isBootstrapAdmin,
        (list) => setDebtPayments(list),
        onSubError
      );
    } else {
      setInvestments([]);
      setDebts([]);
      setDebtPayments([]);
    }

    return () => {
      unsubWorkspace();
      unsubExpenses();
      unsubDeleteReqs();
      unsubLogs();
      unsubAdminRoster?.();
      unsubInvestments?.();
      unsubDebts?.();
      unsubDebtPayments?.();
    };
  }, [authStatus, authorizedRole, googleUser, isBootstrapAdmin, reportCloudError, showToast]);

  // For Contributors, load logged-in household members from workspace memberUids via allowed getDoc reads
  useEffect(() => {
    if (authStatus !== 'authorized' || authorizedRole === 'admin' || memberUids.length === 0) {
      return;
    }
    let cancelled = false;
    void loadLedgerMembersByUids(memberUids).then((list) => {
      if (!cancelled && list.length > 0) {
        setMembers(list);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authStatus, authorizedRole, memberUids]);

  useEffect(() => {
    const exists = settings.homes.some((h) => h.name === draft.home);
    if (!exists && settings.homes.length > 0) {
      setDraft((prev) => ({ ...prev, home: settings.homes[0].name }));
    }
  }, [settings.homes, draft.home]);

  const numericAmount = useMemo(() => {
    const val = parseFloat(draft.rawAmount);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
  }, [draft.rawAmount]);

  const baseSpend = useMemo(
    () => computeHomeSpendSummary(draft.home, expenses),
    [draft.home, expenses]
  );

  const activeDraftForMath = useMemo(() => {
    if (savedRecord || numericAmount <= 0) return undefined;
    return { amount: numericAmount, home: draft.home, date: draft.date };
  }, [savedRecord, numericAmount, draft.home, draft.date]);

  const liveSpend = useMemo(
    () => computeHomeSpendSummary(draft.home, expenses, activeDraftForMath),
    [draft.home, expenses, activeDraftForMath]
  );

  const step1HomeSummaries = useMemo(() => {
    const map: Record<string, HomeSpendSummary> = {};
    for (const h of settings.homes) {
      map[h.name] = computeHomeSpendSummary(h.name, expenses);
    }
    return map;
  }, [expenses, settings.homes]);

  const handleKeypadPress = useCallback((key: string) => {
    triggerHaptic('keypad');
    setDraft((prev) => {
      if (key.startsWith('SET:')) {
        const val = key.slice(4);
        return { ...prev, rawAmount: val };
      }

      const current = prev.rawAmount;

      if (key === '.') {
        if (current.includes('.')) return prev;
        return { ...prev, rawAmount: current === '' ? '0.' : `${current}.` };
      }

      if (!/^\d$/.test(key)) return prev;

      if (current.includes('.')) {
        const [, dec = ''] = current.split('.');
        if (dec.length >= 2) return prev;
        return { ...prev, rawAmount: current + key };
      }

      if (current === '0') {
        return { ...prev, rawAmount: key };
      }

      if (current.length >= 7) return prev;

      return { ...prev, rawAmount: current + key };
    });
  }, []);

  const handleBackspace = useCallback(() => {
    triggerHaptic('backspace');
    setDraft((prev) => ({
      ...prev,
      rawAmount: prev.rawAmount.slice(0, -1),
    }));
  }, []);

  const handleClearAmount = useCallback(() => {
    triggerHaptic('backspace');
    setDraft((prev) => ({ ...prev, rawAmount: '' }));
  }, []);

  const advanceToStep = useCallback((targetStep: WizardStep) => {
    triggerHaptic('stepAdvance');
    setStep(targetStep);
  }, []);

  const goBackToStep = useCallback((targetStep: WizardStep) => {
    triggerHaptic('stepBack');
    setStep(targetStep);
  }, []);

  useEffect(() => {
    if (
      authStatus !== 'authorized' ||
      pinScreenMode !== 'none' ||
      activeModule !== 'entry' ||
      step !== 2 ||
      drawerOpen ||
      settingsOpen ||
      recurringModalOpen ||
      deleteRequestsOpen ||
      pwaUpdate.updateAvailable ||
      savedRecord
    ) {
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleKeypadPress(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        handleKeypadPress('.');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClearAmount();
      } else if (e.key === 'Enter' && numericAmount > 0) {
        e.preventDefault();
        advanceToStep(3);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    authStatus,
    pinScreenMode,
    activeModule,
    step,
    drawerOpen,
    settingsOpen,
    recurringModalOpen,
    deleteRequestsOpen,
    pwaUpdate.updateAvailable,
    savedRecord,
    numericAmount,
    handleKeypadPress,
    handleBackspace,
    handleClearAmount,
    advanceToStep,
  ]);

  const scheduleStepAdvance = (targetStep: WizardStep) => {
    triggerHaptic('stepAdvance');
    if (advanceTimerRef.current) window.clearTimeout(advanceTimerRef.current);
    advanceTimerRef.current = window.setTimeout(() => {
      setStep(targetStep);
    }, 130);
  };

  const handleSelectCategory = (category: ExpenseCategory) => {
    setDraft((prev) => {
      const validSubs = resolveSubCategoriesForCategory(category, customSubs);
      const stillValid = prev.category === category || validSubs.includes(prev.subCategory);

      return {
        ...prev,
        category,
        subCategory: stillValid ? prev.subCategory : '',
      };
    });
    scheduleStepAdvance(4);
  };

  const handleSelectSubCategory = (subCategory: string) => {
    setDraft((prev) => ({ ...prev, subCategory }));
    scheduleStepAdvance(5);
  };

  const handleAddCustomCategory = (label: string) => {
    const cleaned = label.trim().slice(0, 40);
    if (!cleaned) return;
    const existsAlready = activeCategories.some(
      (cat) => cat.toLowerCase() === cleaned.toLowerCase()
    );
    if (existsAlready) return;

    const nextCats = isManagedCategoryCatalog(customSubs)
      ? [...activeCategories, cleaned].slice(0, 30)
      : [...customCategories, cleaned].slice(0, 30);
    setCustomCategories(nextCats);
    void cloudUpdateLedgerConfig({ customCategories: nextCats }).catch((err) =>
      reportCloudError(err, 'Could not sync custom category')
    );
    appendLog(
      'custom_category_added',
      `Added category "${cleaned}"`,
      'Available across expense wizard, filters, and recurring rules'
    );
  };

  const handleAddCustomSubCategory = (category: ExpenseCategory, label: string) => {
    const cleaned = label.trim().slice(0, 60);
    if (!cleaned) return;
    const existingResolved = resolveSubCategoriesForCategory(category, customSubs);
    if (existingResolved.some((s) => s.toLowerCase() === cleaned.toLowerCase())) return;

    const existingStored = isManagedCategoryCatalog(customSubs)
      ? existingResolved
      : customSubs[category] || [];

    const nextMap: CustomSubCategoryMap = {
      ...customSubs,
      [category]: [...existingStored, cleaned].slice(0, 30),
    };
    setCustomSubs(nextMap);
    void cloudUpdateLedgerConfig({ customSubCategories: nextMap }).catch((err) =>
      reportCloudError(err, 'Could not sync custom sub-category')
    );
    appendLog(
      'custom_subcategory_added',
      `Added sub-category "${cleaned}"`,
      `Category: ${category}`
    );
  };

  const handleSelectHome = (home: Household) => {
    setDraft((prev) => ({ ...prev, home }));
    scheduleStepAdvance(2);
  };

  const handleJumpToStep = (targetStep: WizardStep) => {
    if (savedRecord) return;
    goBackToStep(targetStep);
  };

  const handleEnableExternalNotificationsBanner = async () => {
    triggerHaptic('selection');
    const nextPerm = await requestSystemNotificationPermission();
    setNotifPermission(nextPerm);
    if (nextPerm === 'granted') {
      setExternalNotificationsEnabled(true);
      triggerHaptic('saveSuccess');
      void sendSystemNotification(
        'Nidhi · External Notifications Enabled',
        'Both Admin and Contributor alerts will now appear in your device notification bar.',
        { tag: 'nidhi-notif-enabled', force: true }
      );
      showToast('External device notifications enabled');
    } else if (nextPerm === 'denied') {
      showToast('Notifications blocked in browser settings');
    }
  };

  const runRecurringAutoGeneration = useCallback(
    (targetSettings: AppSettings, targetExpenses: ExpenseRecord[]) => {
      const user = googleUserRef.current;
      if (!user) return false;

      const result = generateDueRecurringExpenses(targetSettings, targetExpenses);
      if (!result.changed) return false;

      const updatedSettings: AppSettings = {
        ...targetSettings,
        recurringExpenses: result.updatedRules,
      };
      setSettings(updatedSettings);
      void cloudUpdateLedgerConfig({ recurringExpenses: result.updatedRules }).catch((err) =>
        console.error('Failed to sync recurring due date:', err)
      );

      if (result.generatedEntries.length > 0) {
        const mergedExpenses = [...result.generatedEntries, ...targetExpenses];
        setExpenses(mergedExpenses);

        const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [user.uid];
        for (const record of result.generatedEntries) {
          notifiedExpenseIdsRef.current.add(record.id);
          setLastSeenExpenseTimestamp(user.uid, record.createdAt);

          void cloudCreateExpense(record, user.uid, uids).catch((err) =>
            console.error('Failed to sync auto-recurring expense:', err)
          );

          appendLog(
            'recurring_auto_logged',
            `Auto-logged recurring ${formatINR(record.amount)}`,
            `${record.subCategory} · ${record.category} · ${record.home} · ${formatEntryDateTime12Hour(record)}`
          );

          void sendSystemNotification(
            'Nidhi · Recurring Expense Logged',
            `${formatINR(record.amount)} · ${record.subCategory} (${record.home}) · ${formatEntryDateTime12Hour(record)}`,
            {
              tag: `nidhi-exp-${record.id}`,
              url: '/?open=ledger',
            }
          );
        }

        triggerHaptic('saveSuccess');
      }

      return true;
    },
    [appendLog]
  );

  // Run recurring check once cloud workspace is ready, plus on focus & midnight rollover
  useEffect(() => {
    if (authStatus !== 'authorized' || !cloudReady) return;

    if (!recurringCheckedForSessionRef.current) {
      recurringCheckedForSessionRef.current = true;
      runRecurringAutoGeneration(settingsRef.current, expensesRef.current);
    }

    const checkIfDue = () => {
      const todayNow = getLocalDateString();
      if (todayNow !== lastCheckedDateRef.current) {
        lastCheckedDateRef.current = todayNow;
        runRecurringAutoGeneration(settingsRef.current, expensesRef.current);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        lastCheckedDateRef.current = getLocalDateString();
        runRecurringAutoGeneration(settingsRef.current, expensesRef.current);
      }
    };

    const intervalId = window.setInterval(checkIfDue, 60_000);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [authStatus, cloudReady, runRecurringAutoGeneration]);

  const handleSaveExpense = () => {
    if (!googleUser || savedRecord || numericAmount <= 0 || !draft.category || !draft.subCategory) {
      triggerHaptic('error');
      return;
    }

    const submissionKey = [
      'expense',
      draft.date,
      normalizeText(draft.home),
      numericAmount.toFixed(2),
      normalizeText(draft.category),
      normalizeText(draft.subCategory),
      draft.paymentMode,
      normalizeText(draft.note),
    ].join('|');
    if (!claimSaveSubmission(submissionKey)) {
      return;
    }

    const nowIso = new Date().toISOString();
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let createdRule: RecurringExpenseRule | null = null;
    if (draft.isRecurring) {
      const ruleTitle = (draft.recurringTitle.trim() || draft.subCategory).slice(0, 60);
      const ruleId = createRecurringRuleId(ruleTitle);
      const currentMonthKey = getMonthKey(new Date());
      const draftMonthKey = draft.date.slice(0, 7);
      createdRule = {
        id: ruleId,
        title: ruleTitle,
        amount: numericAmount,
        category: draft.category,
        subCategory: draft.subCategory,
        home: draft.home,
        paymentMode: draft.paymentMode,
        dayOfMonth: Math.max(1, Math.min(31, Math.round(draft.recurringDayOfMonth || 1))),
        note: draft.note.trim(),
        enabled: true,
        lastGeneratedMonth: draftMonthKey === currentMonthKey ? currentMonthKey : undefined,
        createdAt: nowIso,
      };
    }

    const newRecord: ExpenseRecord = {
      id,
      amount: numericAmount,
      category: draft.category,
      subCategory: draft.subCategory,
      home: draft.home,
      paymentMode: draft.paymentMode,
      date: draft.date,
      logger: activeActorName,
      authorUid: googleUser.uid,
      note: draft.note.trim(),
      createdAt: nowIso,
      recurringRuleId: createdRule?.id,
    };

    const nextExpenses = [newRecord, ...expenses];
    notifiedExpenseIdsRef.current.add(newRecord.id);
    setLastSeenExpenseTimestamp(googleUser.uid, newRecord.createdAt);
    setExpenses(nextExpenses);
    setSavedRecord(newRecord);

    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];
    void cloudCreateExpense(newRecord, googleUser.uid, uids).catch((err) =>
      reportCloudError(err, 'Could not sync expense to cloud')
    );

    if (createdRule) {
      const nextRules = [createdRule, ...(settings.recurringExpenses || [])];
      setSettings((prev) => ({
        ...prev,
        recurringExpenses: nextRules,
      }));
      void cloudUpdateLedgerConfig({ recurringExpenses: nextRules }).catch((err) =>
        reportCloudError(err, 'Could not sync recurring schedule to cloud')
      );
      appendLog(
        'recurring_added',
        `Added recurring "${createdRule.title}" (${formatINR(createdRule.amount)})`,
        `${createdRule.home} · Every ${formatOrdinalDay(createdRule.dayOfMonth)} · ${createdRule.subCategory}`
      );
    }

    appendLog(
      'expense_created',
      `Added expense ${formatINR(newRecord.amount)}`,
      `${newRecord.subCategory} · ${newRecord.category} · ${newRecord.home} · ${newRecord.paymentMode}${newRecord.note ? ` · Note: "${newRecord.note}"` : ''} · ${formatEntryDateTime12Hour(newRecord)}`
    );
    completeSaveSubmission(submissionKey, true);
    triggerHaptic('saveSuccess');
  };

  const handleLogAnother = () => {
    triggerHaptic('selection');
    const keepHome = settings.homes.some((h) => h.name === draft.home)
      ? draft.home
      : settings.homes[0]?.name || 'Own Home';
    setSavedRecord(null);
    setDraft(createInitialDraft(keepHome));
    setStep(1);
    setActiveModule('entry');
  };

  const handleChangeModule = (nextModule: AppModule) => {
    if ((nextModule === 'investments' || nextModule === 'debts') && !isAdminSession) {
      setActiveModule('ledger');
      return;
    }
    setSettingsOpen(false);
    setRecurringModalOpen(false);
    setDeleteRequestsOpen(false);
    if (nextModule !== 'entry') {
      setSavedRecord(null);
    }
    if (nextModule === activeModule) return;
    triggerHaptic('selection');
    setActiveModule(nextModule);
    const label =
      nextModule === 'ledger'
        ? 'Expenses'
        : nextModule === 'investments'
          ? 'Investments'
          : nextModule === 'debts'
            ? 'Debts'
            : 'Add Expense';
    appendLog('module_switched', `Opened ${label}`, `Switched view to ${label}`);
  };

  // Admin-only Investments & Debts CRUD handlers
  const handleCreateInvestment = async (record: InvestmentRecord) => {
    if (!googleUser || !isAdminSession) return;
    setInvestments((prev) => [record, ...prev]);
    try {
      await cloudCreateInvestment(record, googleUser.uid);
      appendLog(
        'investment_created',
        `${record.action}: ${formatINR(record.amount)}`,
        `${record.schemeName} (${record.assetClass}) · ${record.home} · ${record.investor}${record.sipDay ? ` · SIP Day ${record.sipDay}` : ''}`
      );
      showToast(`Saved ${record.schemeName} (${formatINR(record.amount)})`);
    } catch (err) {
      reportCloudError(err, 'Could not sync investment to cloud');
    }
  };

  const handleDeleteInvestment = async (record: InvestmentRecord) => {
    if (!googleUser || !isAdminSession) return;
    setInvestments((prev) => prev.filter((item) => item.id !== record.id));
    try {
      await cloudDeleteInvestment(record.id);
      appendLog(
        'investment_deleted',
        `Deleted investment entry ${formatINR(record.amount)}`,
        `${record.schemeName} · ${record.action} · ${record.home}`
      );
      showToast(`Deleted ${record.schemeName} entry`);
    } catch (err) {
      reportCloudError(err, 'Could not delete investment in cloud');
    }
  };

  const handleCreateDebt = async (loan: DebtRecord) => {
    if (!googleUser || !isAdminSession) return;
    setDebts((prev) => [loan, ...prev]);
    try {
      await cloudCreateDebt(loan, googleUser.uid);
      appendLog(
        'debt_created',
        `Added loan "${loan.loanName}" (${formatINR(loan.originalPrincipal)})`,
        `${loan.debtType} · ${loan.lender} · ${loan.home} · ${loan.interestRate}% · EMI ${formatINR(loan.monthlyEmi)}`
      );
      showToast(`Added loan "${loan.loanName}"`);
    } catch (err) {
      reportCloudError(err, 'Could not save loan to cloud');
    }
  };

  const handleUpdateDebt = async (loan: DebtRecord) => {
    if (!googleUser || !isAdminSession) return;
    setDebts((prev) => prev.map((d) => (d.id === loan.id ? loan : d)));
    try {
      await cloudUpdateDebt(loan);
      appendLog(
        'debt_updated',
        `Updated loan "${loan.loanName}"`,
        `Outstanding ${formatINR(loan.currentOutstanding)} · ${loan.status} · ${loan.home}`
      );
      showToast(`Updated "${loan.loanName}"`);
    } catch (err) {
      reportCloudError(err, 'Could not update loan in cloud');
    }
  };

  const handleDeleteDebt = async (loan: DebtRecord) => {
    if (!googleUser || !isAdminSession) return;
    setDebts((prev) => prev.filter((d) => d.id !== loan.id));
    try {
      await cloudDeleteDebt(loan.id);
      appendLog(
        'debt_deleted',
        `Deleted loan "${loan.loanName}"`,
        `${loan.lender} · ${loan.home} · Outstanding ${formatINR(loan.currentOutstanding)}`
      );
      showToast(`Deleted "${loan.loanName}"`);
    } catch (err) {
      reportCloudError(err, 'Could not delete loan in cloud');
    }
  };

  const handleLogDebtPayment = async (payment: DebtPaymentRecord, updatedLoan: DebtRecord) => {
    if (!googleUser || !isAdminSession) return;
    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];

    let linkedExpense: ExpenseRecord | null = null;
    if (payment.countAsExpense) {
      const expId = payment.linkedExpenseId || createUuid();
      linkedExpense = {
        id: expId,
        amount: payment.totalPaid,
        category: 'Debt / EMI',
        subCategory: payment.loanName,
        home: payment.home,
        paymentMode: 'Debit / Bank',
        date: payment.date,
        logger: activeActorName,
        authorUid: googleUser.uid,
        note: payment.note || `${payment.paymentType} · ${payment.loanName}`,
        createdAt: payment.createdAt,
      };
      payment = { ...payment, linkedExpenseId: expId };
      notifiedExpenseIdsRef.current.add(expId);
      setExpenses((prev) => [linkedExpense!, ...prev]);
    }

    setDebts((prev) => prev.map((d) => (d.id === updatedLoan.id ? updatedLoan : d)));
    setDebtPayments((prev) => [payment, ...prev]);

    try {
      await cloudLogDebtPayment(payment, updatedLoan, linkedExpense, googleUser.uid, uids);
      appendLog(
        'debt_payment_logged',
        `Logged ${payment.paymentType}: ${formatINR(payment.totalPaid)}`,
        `${payment.loanName} · Principal ${formatINR(payment.principalComponent)} · Interest ${formatINR(payment.interestComponent)} · Remaining ${formatINR(updatedLoan.currentOutstanding)}${payment.countAsExpense ? ' · Added to Ledger (Debt / EMI)' : ''}`
      );
      showToast(
        updatedLoan.status === 'Closed'
          ? `${updatedLoan.loanName} paid off & closed!`
          : `Logged ${formatINR(payment.totalPaid)} for ${updatedLoan.loanName}`
      );
    } catch (err) {
      reportCloudError(err, 'Could not sync debt payment to cloud');
    }
  };

  const handleChangeRecurringRules = (nextRules: RecurringExpenseRule[]) => {
    if (!googleUser) return;
    const prevRules = settings.recurringExpenses || [];
    const prevRecById = new Map(prevRules.map((r) => [r.id, r]));
    const nextRecById = new Map(nextRules.map((r) => [r.id, r]));

    for (const r of nextRules) {
      const old = prevRecById.get(r.id);
      if (!old) {
        appendLog(
          'recurring_added',
          `Added recurring "${r.title}" (${formatINR(r.amount)})`,
          `${r.home} · Every ${formatOrdinalDay(r.dayOfMonth)} · ${r.subCategory}`
        );
      } else if (
        old.enabled !== r.enabled &&
        old.amount === r.amount &&
        old.dayOfMonth === r.dayOfMonth &&
        old.title === r.title
      ) {
        appendLog(
          'recurring_toggled',
          `${r.enabled ? 'Resumed' : 'Paused'} recurring "${r.title}"`,
          `${r.home} · ${formatINR(r.amount)} on every ${formatOrdinalDay(r.dayOfMonth)}`
        );
      } else if (
        old.title !== r.title ||
        old.amount !== r.amount ||
        old.dayOfMonth !== r.dayOfMonth ||
        old.home !== r.home ||
        old.category !== r.category ||
        old.subCategory !== r.subCategory ||
        old.paymentMode !== r.paymentMode ||
        old.note !== r.note ||
        old.enabled !== r.enabled
      ) {
        appendLog(
          'recurring_updated',
          `Updated recurring "${r.title}"`,
          `${formatINR(r.amount)} · ${r.home} · Every ${formatOrdinalDay(r.dayOfMonth)}`
        );
      }
    }
    for (const old of prevRules) {
      if (!nextRecById.has(old.id)) {
        appendLog(
          'recurring_deleted',
          `Deleted recurring "${old.title}"`,
          `${formatINR(old.amount)} · ${old.home}`
        );
      }
    }

    const nextSettings: AppSettings = {
      ...settings,
      recurringExpenses: nextRules,
    };
    void cloudUpdateLedgerConfig({ recurringExpenses: nextRules }).catch((err) =>
      reportCloudError(err, 'Could not sync recurring schedules to cloud')
    );

    const generated = runRecurringAutoGeneration(nextSettings, expenses);
    if (!generated) {
      setSettings(nextSettings);
    }
    showToast('Recurring schedules updated');
  };

  const applyCategoryCatalogUpdate = useCallback(
    (
      categoryUpdate: CategoryCatalogUpdatePayload,
      options?: {
        baseExpenses?: ExpenseRecord[];
        baseRecurring?: RecurringExpenseRule[];
        syncConfigNow?: boolean;
        showFeedbackToast?: boolean;
      }
    ): {
      updatedExpenses: ExpenseRecord[];
      reconciledRecurring: RecurringExpenseRule[];
    } => {
      const baseExpenses = options?.baseExpenses ?? expensesRef.current;
      const baseRecurring = options?.baseRecurring ?? (settingsRef.current.recurringExpenses || []);
      let updatedExpenses = baseExpenses;
      let reconciledRecurring = baseRecurring;

      const { changes } = categoryUpdate;
      const catRenameMap = new Map(changes.renamedCategories.map((c) => [c.from, c.to]));
      const subRenameMap = new Map<string, Map<string, string>>();
      for (const s of changes.renamedSubCategories) {
        const inner = subRenameMap.get(s.category) ?? new Map<string, string>();
        inner.set(s.from, s.to);
        subRenameMap.set(s.category, inner);
      }

      const categoryCloudUpdates: Array<{
        id: string;
        nextCategory: string;
        nextSubCategory: string;
      }> = [];

      if (catRenameMap.size > 0 || subRenameMap.size > 0) {
        updatedExpenses = updatedExpenses.map((e) => {
          const nextCat = catRenameMap.get(e.category) ?? e.category;
          const nextSub = subRenameMap.get(nextCat)?.get(e.subCategory) ?? e.subCategory;
          if (nextCat !== e.category || nextSub !== e.subCategory) {
            categoryCloudUpdates.push({
              id: e.id,
              nextCategory: nextCat,
              nextSubCategory: nextSub,
            });
            return { ...e, category: nextCat, subCategory: nextSub };
          }
          return e;
        });

        reconciledRecurring = reconciledRecurring.map((r) => {
          const nextCat = catRenameMap.get(r.category) ?? r.category;
          const nextSub = subRenameMap.get(nextCat)?.get(r.subCategory) ?? r.subCategory;
          if (nextCat !== r.category || nextSub !== r.subCategory) {
            return { ...r, category: nextCat, subCategory: nextSub };
          }
          return r;
        });

        if (categoryCloudUpdates.length > 0) {
          void cloudBatchRenameExpenseCategories(categoryCloudUpdates).catch((err) =>
            reportCloudError(err, 'Could not sync renamed categories on all entries')
          );
        }
      }

      const nextActiveCategories = resolveActiveCategories(
        categoryUpdate.customCategories,
        categoryUpdate.customSubCategories
      );

      // Keep any in-progress Add Expense wizard draft synchronized with renamed/deleted categories
      setDraft((prevDraft) => {
        if (!prevDraft.category) return prevDraft;
        const renamedCat = catRenameMap.get(prevDraft.category) ?? prevDraft.category;
        if (!nextActiveCategories.includes(renamedCat)) {
          return { ...prevDraft, category: null, subCategory: '' };
        }
        const renamedSub =
          subRenameMap.get(renamedCat)?.get(prevDraft.subCategory) ?? prevDraft.subCategory;
        const validSubs = resolveSubCategoriesForCategory(
          renamedCat,
          categoryUpdate.customSubCategories
        );
        const nextSub =
          renamedSub && (validSubs.length === 0 || validSubs.includes(renamedSub))
            ? renamedSub
            : '';
        if (renamedCat === prevDraft.category && nextSub === prevDraft.subCategory) {
          return prevDraft;
        }
        return {
          ...prevDraft,
          category: renamedCat,
          subCategory: nextSub,
        };
      });

      setCustomCategories(categoryUpdate.customCategories);
      setCustomSubs(categoryUpdate.customSubCategories);

      for (const cat of changes.addedCategories) {
        appendLog('custom_category_added', `Added category "${cat}"`, 'Managed in Settings');
      }
      for (const r of changes.renamedCategories) {
        appendLog('category_updated', `Renamed category "${r.from}"`, `${r.from} → ${r.to}`);
      }
      for (const cat of changes.deletedCategories) {
        appendLog('category_deleted', `Deleted category "${cat}"`, 'Removed from active categories');
      }
      for (const s of changes.addedSubCategories) {
        appendLog(
          'custom_subcategory_added',
          `Added sub-category "${s.subCategory}"`,
          `Category: ${s.category}`
        );
      }
      for (const s of changes.renamedSubCategories) {
        appendLog(
          'subcategory_updated',
          `Renamed sub-category "${s.from}"`,
          `${s.category}: ${s.from} → ${s.to}`
        );
      }
      for (const s of changes.deletedSubCategories) {
        appendLog(
          'subcategory_deleted',
          `Deleted sub-category "${s.subCategory}"`,
          `Category: ${s.category}`
        );
      }

      if (options?.syncConfigNow) {
        if (updatedExpenses !== baseExpenses) {
          setExpenses(updatedExpenses);
        }
        if (reconciledRecurring !== baseRecurring) {
          setSettings((prev) => ({
            ...prev,
            recurringExpenses: reconciledRecurring,
          }));
        }
        void cloudUpdateLedgerConfig({
          customCategories: categoryUpdate.customCategories,
          customSubCategories: categoryUpdate.customSubCategories,
          ...(reconciledRecurring !== baseRecurring
            ? { recurringExpenses: reconciledRecurring }
            : {}),
        }).catch((err) => reportCloudError(err, 'Could not sync categories to cloud'));
      }

      if (options?.showFeedbackToast) {
        if (changes.addedCategories.length > 0) {
          showToast(`Added category "${changes.addedCategories[0]}"`);
        } else if (changes.renamedCategories.length > 0) {
          showToast(`Renamed category to "${changes.renamedCategories[0].to}"`);
        } else if (changes.deletedCategories.length > 0) {
          showToast(`Deleted category "${changes.deletedCategories[0]}"`);
        } else if (changes.addedSubCategories.length > 0) {
          showToast(`Added "${changes.addedSubCategories[0].subCategory}"`);
        } else if (changes.renamedSubCategories.length > 0) {
          showToast(`Updated sub-category to "${changes.renamedSubCategories[0].to}"`);
        } else if (changes.deletedSubCategories.length > 0) {
          showToast(`Removed sub-category "${changes.deletedSubCategories[0].subCategory}"`);
        }
      }

      return { updatedExpenses, reconciledRecurring };
    },
    [appendLog, reportCloudError, showToast]
  );

  const handleApplyCategoryCatalog = useCallback(
    (categoryUpdate: CategoryCatalogUpdatePayload) => {
      if (settingsRef.current.activeRole !== 'admin' || !categoryUpdate.changes.changed) return;
      applyCategoryCatalogUpdate(categoryUpdate, {
        syncConfigNow: true,
        showFeedbackToast: true,
      });
    },
    [applyCategoryCatalogUpdate]
  );

  const handleSaveSettings = (
    next: AppSettings,
    renamedHomes: Array<{ from: string; to: string }>,
    categoryUpdate?: CategoryCatalogUpdatePayload
  ) => {
    if (!googleUser) return;
    const prev = settings;
    const isAdminUser = prev.activeRole === 'admin';
    setPreviewTheme(null);

    // Save personal preferences (theme + haptics) for any role
    if (prev.theme !== next.theme || prev.hapticsEnabled !== next.hapticsEnabled) {
      void saveUserPreferences(googleUser.uid, {
        theme: next.theme,
        hapticsEnabled: next.hapticsEnabled,
      }).catch((err) => console.error('Failed to save user preferences:', err));
    }

    if (prev.theme !== next.theme) {
      appendLog(
        'theme_changed',
        `Theme switched to ${next.theme === 'dark' ? 'Dark' : 'Light'} mode`,
        `${prev.theme} → ${next.theme}`
      );
    }

    if (prev.hapticsEnabled !== next.hapticsEnabled) {
      appendLog(
        'haptics_toggled',
        `Haptic feedback turned ${next.hapticsEnabled ? 'On' : 'Off'}`,
        `${prev.hapticsEnabled ? 'Enabled' : 'Disabled'} → ${next.hapticsEnabled ? 'Enabled' : 'Disabled'}`
      );
    }

    if (!isAdminUser) {
      setSettings((curr) => ({
        ...curr,
        theme: next.theme,
        hapticsEnabled: next.hapticsEnabled,
      }));
      triggerHaptic('stepAdvance');
      showToast('Preferences saved');
      return;
    }

    // Admin shared settings diff logging
    const prevHomesById = new Map(prev.homes.map((h) => [h.id, h]));
    const nextHomesById = new Map(next.homes.map((h) => [h.id, h]));

    for (const h of next.homes) {
      const old = prevHomesById.get(h.id);
      if (!old) {
        appendLog(
          'home_added',
          `Added home "${h.name}"`,
          'Available across expense wizard & ledger'
        );
      } else if (old.name !== h.name) {
        appendLog('home_renamed', `Renamed home "${old.name}"`, `${old.name} → ${h.name}`);
      }
    }
    for (const old of prev.homes) {
      if (!nextHomesById.has(old.id)) {
        appendLog(
          'home_removed',
          `Removed home "${old.name}"`,
          'Removed from household list'
        );
      }
    }

    const prevRecById = new Map((prev.recurringExpenses || []).map((r) => [r.id, r]));
    const nextRecById = new Map((next.recurringExpenses || []).map((r) => [r.id, r]));

    for (const r of next.recurringExpenses || []) {
      const old = prevRecById.get(r.id);
      if (!old) {
        appendLog(
          'recurring_added',
          `Added recurring "${r.title}" (${formatINR(r.amount)})`,
          `${r.home} · Every ${formatOrdinalDay(r.dayOfMonth)} · ${r.subCategory}`
        );
      } else if (
        old.enabled !== r.enabled &&
        old.amount === r.amount &&
        old.dayOfMonth === r.dayOfMonth &&
        old.title === r.title
      ) {
        appendLog(
          'recurring_toggled',
          `${r.enabled ? 'Resumed' : 'Paused'} recurring "${r.title}"`,
          `${r.home} · ${formatINR(r.amount)} on every ${formatOrdinalDay(r.dayOfMonth)}`
        );
      } else if (
        old.title !== r.title ||
        old.amount !== r.amount ||
        old.dayOfMonth !== r.dayOfMonth ||
        old.home !== r.home ||
        old.category !== r.category ||
        old.subCategory !== r.subCategory ||
        old.paymentMode !== r.paymentMode ||
        old.note !== r.note ||
        old.enabled !== r.enabled
      ) {
        appendLog(
          'recurring_updated',
          `Updated recurring "${r.title}"`,
          `${formatINR(r.amount)} · ${r.home} · Every ${formatOrdinalDay(r.dayOfMonth)}`
        );
      }
    }
    for (const old of prev.recurringExpenses || []) {
      if (!nextRecById.has(old.id)) {
        appendLog(
          'recurring_deleted',
          `Deleted recurring "${old.title}"`,
          `${formatINR(old.amount)} · ${old.home}`
        );
      }
    }

    let updatedExpenses = expenses;
    let reconciledRecurring = next.recurringExpenses || [];

    if (renamedHomes.length > 0) {
      const renameMap = new Map(renamedHomes.map((r) => [r.from, r.to]));
      const cloudUpdates: Array<{ id: string; nextHome: string }> = [];
      updatedExpenses = updatedExpenses.map((e) => {
        const updatedHome = renameMap.get(e.home);
        if (updatedHome) {
          cloudUpdates.push({ id: e.id, nextHome: updatedHome });
          return { ...e, home: updatedHome };
        }
        return e;
      });
      void cloudBatchRenameExpenseHomes(cloudUpdates).catch((err) =>
        reportCloudError(err, 'Could not sync renamed home on all entries')
      );
      setDraft((prevDraft) => {
        const renamed = renameMap.get(prevDraft.home);
        const nextHome = renamed
          ? renamed
          : next.homes.some((h) => h.name === prevDraft.home)
            ? prevDraft.home
            : next.homes[0]?.name || 'Own Home';
        return { ...prevDraft, home: nextHome };
      });
    } else {
      setDraft((prevDraft) => ({
        ...prevDraft,
        home: next.homes.some((h) => h.name === prevDraft.home)
          ? prevDraft.home
          : next.homes[0]?.name || 'Own Home',
      }));
    }

    if (categoryUpdate && categoryUpdate.changes.changed) {
      const catResult = applyCategoryCatalogUpdate(categoryUpdate, {
        baseExpenses: updatedExpenses,
        baseRecurring: reconciledRecurring,
        syncConfigNow: false,
        showFeedbackToast: false,
      });
      updatedExpenses = catResult.updatedExpenses;
      reconciledRecurring = catResult.reconciledRecurring;
    }

    if (updatedExpenses !== expenses) {
      setExpenses(updatedExpenses);
    }

    const finalSettings: AppSettings = {
      ...next,
      recurringExpenses: reconciledRecurring,
    };

    void cloudUpdateLedgerConfig({
      homes: finalSettings.homes,
      cycleStartDate: finalSettings.cycleStartDate,
      cycleEndDate: finalSettings.cycleEndDate,
      budgetAlertThreshold: finalSettings.budgetAlertThreshold,
      recurringExpenses: finalSettings.recurringExpenses,
      ...(categoryUpdate && categoryUpdate.changes.changed
        ? {
            customCategories: categoryUpdate.customCategories,
            customSubCategories: categoryUpdate.customSubCategories,
          }
        : {}),
    }).catch((err) => reportCloudError(err, 'Could not sync settings to cloud'));

    const generated = runRecurringAutoGeneration(finalSettings, updatedExpenses);
    if (!generated) {
      setSettings(finalSettings);
      triggerHaptic('stepAdvance');
    }

    showToast('Settings saved & synced');
  };

  const handleUpdateExpense = (updated: ExpenseRecord) => {
    const previous = expenses.find((e) => e.id === updated.id);
    const nextExpenses = expenses.map((e) => (e.id === updated.id ? updated : e));
    setExpenses(nextExpenses);

    void cloudUpdateExpense(updated).catch((err) =>
      reportCloudError(err, 'Could not sync expense update')
    );

    const changes: string[] = [];
    if (previous) {
      if (previous.amount !== updated.amount) {
        changes.push(`Amount ${formatINR(previous.amount)} → ${formatINR(updated.amount)}`);
      }
      if (previous.category !== updated.category || previous.subCategory !== updated.subCategory) {
        changes.push(
          `${previous.category}/${previous.subCategory} → ${updated.category}/${updated.subCategory}`
        );
      }
      if (previous.home !== updated.home) changes.push(`Home ${previous.home} → ${updated.home}`);
      if (previous.paymentMode !== updated.paymentMode) {
        changes.push(`Mode ${previous.paymentMode} → ${updated.paymentMode}`);
      }
      if (previous.date !== updated.date) {
        changes.push(`Date ${formatDateDDMMYYYY(previous.date)} → ${formatDateDDMMYYYY(updated.date)}`);
      }
      if (previous.note !== updated.note) {
        changes.push(`Note "${previous.note || 'none'}" → "${updated.note || 'none'}"`);
      }
    }

    appendLog(
      'expense_updated',
      `Edited entry ${formatINR(updated.amount)} (${updated.subCategory})`,
      changes.length > 0 ? changes.join(' · ') : `${updated.home} · ${formatEntryDateTime12Hour(updated)}`
    );
    triggerHaptic('saveSuccess');
    showToast(`Updated ${formatINR(updated.amount)} (${updated.subCategory})`);
  };

  const handleDeleteExpense = (id: string) => {
    if (settings.activeRole !== 'admin') return;
    const target = expenses.find((e) => e.id === id);
    const pendingIds = deleteRequests
      .filter((r) => r.expenseId === id && r.status === 'pending')
      .map((r) => r.id);

    setExpenses((prev) => prev.filter((e) => e.id !== id));
    setDeleteRequests((prev) =>
      prev.map((r) =>
        r.expenseId === id && r.status === 'pending'
          ? { ...r, status: 'approved', resolvedAt: new Date().toISOString(), resolvedBy: activeActorName }
          : r
      )
    );

    void cloudDeleteExpense(id, pendingIds, activeActorName).catch((err) =>
      reportCloudError(err, 'Could not delete expense in cloud')
    );

    triggerHaptic('delete');
    if (target) {
      appendLog(
        'expense_deleted',
        `Deleted entry ${formatINR(target.amount)}`,
        `${target.subCategory} · ${target.category} · ${target.home} · ${formatEntryDateTime12Hour(target)}`
      );
      showToast(`Deleted ${formatINR(target.amount)} (${target.subCategory})`, target);
    }
  };

  const handleRequestDeleteExpense = (record: ExpenseRecord, reason: string) => {
    if (!googleUser) return;
    const alreadyPending = deleteRequests.some(
      (r) => r.expenseId === record.id && r.status === 'pending'
    );
    if (alreadyPending) {
      showToast('Delete request already pending Admin approval');
      return;
    }

    const reqId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `delreq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const newRequest: DeleteRequest = {
      id: reqId,
      expenseId: record.id,
      expenseSnapshot: record,
      requestedBy: activeActorName,
      requestedByRole: settings.activeRole,
      reason,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };

    setDeleteRequests((prev) => [newRequest, ...prev]);

    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];
    void cloudCreateDeleteRequest(newRequest, googleUser.uid, uids).catch((err) =>
      reportCloudError(err, 'Could not send delete request to Admin')
    );

    appendLog(
      'delete_requested',
      `Requested Admin to delete ${formatINR(record.amount)}`,
      `${record.subCategory} · ${record.home}${reason ? ` · Reason: "${reason}"` : ''}`
    );
    triggerHaptic('selection');
    showToast('Delete request sent to Admin');
  };

  const handleApproveDeleteRequest = (requestId: string) => {
    if (settings.activeRole !== 'admin') return;
    const req = deleteRequests.find((r) => r.id === requestId);
    if (!req) return;

    setExpenses((prev) => prev.filter((e) => e.id !== req.expenseId));
    setDeleteRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: 'approved',
              resolvedAt: new Date().toISOString(),
              resolvedBy: activeActorName,
            }
          : r
      )
    );

    void cloudResolveDeleteRequest(requestId, 'approved', activeActorName, req.expenseId).catch(
      (err) => reportCloudError(err, 'Could not approve delete request in cloud')
    );

    appendLog(
      'delete_approved',
      `Approved delete request (${formatINR(req.expenseSnapshot.amount)})`,
      `Deleted ${req.expenseSnapshot.subCategory} · ${req.expenseSnapshot.home} (requested by ${req.requestedBy})`
    );
    showToast(`Approved & deleted ${formatINR(req.expenseSnapshot.amount)}`);
  };

  const handleRejectDeleteRequest = (requestId: string) => {
    if (settings.activeRole !== 'admin') return;
    const req = deleteRequests.find((r) => r.id === requestId);
    if (!req) return;

    setDeleteRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: 'rejected',
              resolvedAt: new Date().toISOString(),
              resolvedBy: activeActorName,
            }
          : r
      )
    );

    void cloudResolveDeleteRequest(requestId, 'rejected', activeActorName).catch((err) =>
      reportCloudError(err, 'Could not update delete request in cloud')
    );

    appendLog(
      'delete_rejected',
      `Rejected delete request (${formatINR(req.expenseSnapshot.amount)})`,
      `Kept ${req.expenseSnapshot.subCategory} · ${req.expenseSnapshot.home} (requested by ${req.requestedBy})`
    );
    showToast(`Kept entry (${formatINR(req.expenseSnapshot.amount)})`);
  };

  const handleUndoDelete = () => {
    if (!toast?.undoRecord || !googleUser) return;
    const restored = toast.undoRecord;
    triggerHaptic('selection');
    setExpenses((prev) => {
      if (prev.some((e) => e.id === restored.id)) return prev;
      return [restored, ...prev].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];
    void cloudCreateExpense(restored, googleUser.uid, uids).catch((err) =>
      reportCloudError(err, 'Could not restore entry in cloud')
    );
    appendLog(
      'expense_restored',
      `Restored deleted entry ${formatINR(restored.amount)}`,
      `${restored.subCategory} · ${restored.home}`
    );
    setToast(null);
  };

  const handleExportCSV = () => {
    exportExpensesToCSV(expenses);
    appendLog('csv_exported', 'Exported Ledger CSV', `${expenses.length} entries exported`);
  };

  const handleBackupJSON = () => {
    downloadLedgerBackup(
      settings,
      expenses,
      customCategories,
      customSubs,
      activityLogs,
      deleteRequests
    );
    const nowIso = new Date().toISOString();
    saveLastLocalBackupAt(nowIso);
    setLastLocalBackupAt(nowIso);
    appendLog(
      'json_backed_up',
      'Downloaded JSON backup',
      `${expenses.length} entries · ${activityLogs.length} logs`
    );
    showToast('JSON backup downloaded');
  };

  const handleRestoreJSON = (jsonText: string) => {
    if (!googleUser || settings.activeRole !== 'admin') return;
    const backup = parseLedgerBackup(jsonText);
    if (!backup) {
      triggerHaptic('error');
      showToast('Invalid backup file.');
      return;
    }
    const existingIds = expenses.map((e) => e.id);
    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];
    void cloudRestoreFromBackup(backup, googleUser.uid, uids, existingIds)
      .then(() => {
        triggerHaptic('saveSuccess');
        appendLog(
          'json_restored',
          `Restored JSON backup (${backup.expenses.length} entries)`,
          'Synced restored settings, homes, recurring bills, and entries to Nidhi Cloud'
        );
        showToast(`Restored ${backup.expenses.length} ledger entries to cloud`);
      })
      .catch((err) => reportCloudError(err, 'Could not restore backup to cloud'));
  };

  const handleClearAllExpenses = () => {
    if (settings.activeRole !== 'admin') return;
    const count = expenses.length;
    const expIds = expenses.map((e) => e.id);
    const pendingReqIds = deleteRequests
      .filter((r) => r.status === 'pending')
      .map((r) => r.id);

    triggerHaptic('delete');
    setExpenses([]);
    void cloudClearAllExpenses(expIds, pendingReqIds, activeActorName).catch((err) =>
      reportCloudError(err, 'Could not clear ledger in cloud')
    );
    appendLog('ledger_cleared', 'Cleared all ledger entries', `Removed ${count} entries`);
    showToast('Cleared all ledger entries');
  };

  // App Sign-In & Sign-Out handlers
  const handleAppGoogleSignIn = async () => {
    setIsSigningInApp(true);
    setAuthError(null);
    try {
      const { accessToken } = await signInWithGoogleApp();
      if (accessToken) {
        setHasGoogleToken(true);
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg = err instanceof Error ? err.message : String(err || 'Google Sign-In failed.');

      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request')
      ) {
        return;
      }

      if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not authorized in Firebase Authentication yet. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
        setAuthError(
          'Your browser blocked the Google Sign-In popup. Enable popups for this site in browser settings and try again.'
        );
      } else if (code === 'auth/network-request-failed' || msg.includes('network-request-failed')) {
        setAuthError('Network error during Google Sign-In. Check your internet connection and try again.');
      } else {
        setAuthError(`Could not complete Google Sign-In (${code || msg}).`);
      }
    } finally {
      setIsSigningInApp(false);
    }
  };

  const handleAppSignOut = async () => {
    const prevEmail = googleUser?.email || 'Google account';
    if (authStatus === 'authorized') {
      appendLog('google_signed_out', 'Signed out of Nidhi', prevEmail);
    }
    lastResolvedUidRef.current = null;
    notifiedExpenseIdsRef.current.clear();
    notifiedActivityIdsRef.current.clear();
    hiddenAtRef.current = null;
    clearAllSessionDrafts();
    setDrawerOpen(false);
    setSettingsOpen(false);
    setRecurringModalOpen(false);
    setDeleteRequestsOpen(false);
    setPinScreenMode('none');
    setAppLockConfig(null);
    await googleSignOut();
    setGoogleUser(null);
    setHasGoogleToken(false);
    setAuthStatus('signed_out');
  };

  const handlePinScreenSuccess = () => {
    if (!googleUser) return;
    const mode = pinScreenMode;
    if (mode === 'setup') {
      setAppLockConfig(loadAppLockConfig(googleUser.uid));
      recordAppActiveNow();
      setPinScreenMode('none');
      showToast('4-digit app lock PIN saved');
    } else if (mode === 'unlock') {
      recordAppActiveNow();
      setPinScreenMode('none');
    } else if (mode === 'change') {
      setAppLockConfig(loadAppLockConfig(googleUser.uid));
      recordAppActiveNow();
      setPinScreenMode('none');
      showToast('App lock PIN updated');
    } else if (mode === 'verify_disable') {
      const next = setAppLockEnabled(googleUser.uid, false);
      setAppLockConfig(next);
      recordAppActiveNow();
      setPinScreenMode('none');
      showToast('App lock turned off');
    }
  };

  const handleForgotPinSignOut = () => {
    if (googleUser) {
      clearAppLockConfig(googleUser.uid);
    }
    setAppLockConfig(null);
    setPinScreenMode('none');
    void handleAppSignOut();
  };

  // Admin Member & Invite management
  const handleInviteContributor = async (email: string) => {
    if (!googleUser || settings.activeRole !== 'admin') return;
    await cloudInviteContributor(email, googleUser.uid);
    appendLog(
      'member_invited',
      `Invited Contributor ${email}`,
      'Can sign in with Google to join Nidhi household ledger'
    );
  };

  const handleRevokeInvite = async (inviteId: string) => {
    const target = invites.find((i) => i.id === inviteId);
    await cloudRevokeInvite(inviteId);
    appendLog(
      'invite_revoked',
      `Revoked invite for ${target?.invitedEmail || inviteId}`,
      'Invite cancelled by Admin'
    );
    showToast('Invite revoked');
  };

  const handleRemoveMember = async (member: CloudMember) => {
    const relatedInvite = invites.find(
      (i) => i.acceptedByUid === member.uid || i.id === member.inviteId
    );
    const nextUids = await cloudRemoveContributorMember(
      member.uid,
      memberUidsRef.current,
      relatedInvite?.id
    );
    // Strip removed member's UID from existing shared documents
    await cloudSyncMemberUidsAcrossCollections(
      nextUids,
      expenseMemberMapRef.current,
      deleteReqMemberMapRef.current,
      logMemberMapRef.current
    );
    appendLog(
      'member_removed',
      `Removed Contributor ${member.displayName}`,
      'Revoked cloud ledger access'
    );
    showToast(`Removed ${member.displayName}`);
  };

  // Google Sheets OAuth & Automated Backup handlers (Admin)
  const runSilentAutoSheetBackup = useCallback(async () => {
    if (autoSheetBackupInFlightRef.current) return;
    const token = getCachedGoogleAccessToken();
    const sheetId = settingsRef.current.googleSheetId;
    const isAdmin = settingsRef.current.activeRole === 'admin';
    if (!token || !sheetId || !isAdmin) {
      if (!token) setHasGoogleToken(false);
      return;
    }
    autoSheetBackupInFlightRef.current = true;
    setIsAutoBackingUpSheet(true);
    try {
      const info = await backupNidhiToGoogleSheet(token, sheetId, {
        isAdmin,
        settings: settingsRef.current,
        expenses: expensesRef.current,
        logs: activityLogsRef.current,
        investments: investmentsRef.current,
        debts: debtsRef.current,
        debtPayments: debtPaymentsRef.current,
      });
      const nowIso = new Date().toISOString();
      setSettings((prev) => ({
        ...prev,
        googleSheetTitle: info.title,
        googleSheetUrl: info.spreadsheetUrl,
        lastSheetBackupAt: nowIso,
      }));
      void cloudUpdateLedgerConfig({
        googleSheetTitle: info.title,
        googleSheetUrl: info.spreadsheetUrl,
        lastSheetBackupAt: nowIso,
      }).catch(() => {});
    } catch (err) {
      console.error('Automatic Google Sheets backup failed:', err);
      if (!getCachedGoogleAccessToken()) {
        setHasGoogleToken(false);
      }
    } finally {
      autoSheetBackupInFlightRef.current = false;
      setIsAutoBackingUpSheet(false);
    }
  }, []);

  const handleToggleAutoSheetBackup = useCallback(
    (enabled: boolean) => {
      if (!googleUser) return;
      setAutoSheetBackupEnabled(googleUser.uid, enabled);
      setAutoSheetBackupEnabledState(enabled);
      if (enabled) {
        lastAutoSheetSignatureRef.current = '';
        if (getCachedGoogleAccessToken() && settingsRef.current.googleSheetId) {
          void runSilentAutoSheetBackup();
        }
        showToast('Automatic Google Sheets backup enabled');
      } else {
        showToast('Automatic Google Sheets backup paused');
      }
    },
    [googleUser, runSilentAutoSheetBackup, showToast]
  );

  // Automatic debounced Google Sheets backup whenever data changes while connected
  const sheetBackupDataSignature = useMemo(() => {
    const expSig = expenses
      .map((e) => `${e.id}:${e.amount}:${e.category}:${e.subCategory}:${e.home}:${e.date}:${e.note}`)
      .join('|');
    const homesSig = settings.homes.map((h) => `${h.id}:${h.name}`).join('|');
    const recSig = (settings.recurringExpenses || [])
      .map((r) => `${r.id}:${r.amount}:${r.enabled}:${r.dayOfMonth}:${r.category}:${r.subCategory}`)
      .join('|');
    const invSig = investments
      .map((i) => `${i.id}:${i.amount}:${i.action}:${i.schemeName}:${i.date}:${i.home}`)
      .join('|');
    const debtSig = debts
      .map((d) => `${d.id}:${d.currentOutstanding}:${d.status}:${d.monthlyEmi}:${d.interestRate}`)
      .join('|');
    const paySig = debtPayments
      .map((p) => `${p.id}:${p.loanId}:${p.totalPaid}:${p.principalComponent}:${p.date}`)
      .join('|');
    return `${expSig}::${homesSig}::${recSig}::${invSig}::${debtSig}::${paySig}`;
  }, [expenses, settings.homes, settings.recurringExpenses, investments, debts, debtPayments]);

  useEffect(() => {
    if (
      authStatus !== 'authorized' ||
      !cloudReady ||
      !isAdminSession ||
      !autoSheetBackupEnabled ||
      !settings.googleSheetId ||
      !hasGoogleToken
    ) {
      return;
    }

    if (lastAutoSheetSignatureRef.current === sheetBackupDataSignature) {
      return;
    }

    if (autoSheetTimerRef.current) {
      window.clearTimeout(autoSheetTimerRef.current);
    }
    autoSheetTimerRef.current = window.setTimeout(() => {
      lastAutoSheetSignatureRef.current = sheetBackupDataSignature;
      void runSilentAutoSheetBackup();
    }, 3500);

    return () => {
      if (autoSheetTimerRef.current) {
        window.clearTimeout(autoSheetTimerRef.current);
      }
    };
  }, [
    authStatus,
    cloudReady,
    isAdminSession,
    settings.googleSheetId,
    autoSheetBackupEnabled,
    hasGoogleToken,
    sheetBackupDataSignature,
    runSilentAutoSheetBackup,
  ]);

  const handleGoogleSignInForSheets = async () => {
    setIsSigningInSheets(true);
    try {
      const { user } = await googleSignInForSheets(googleUser?.email);
      setGoogleUser(user);
      setHasGoogleToken(true);
      appendLog(
        'google_signed_in',
        'Authorized Google Sheets backup access',
        user.email || user.displayName || 'Google user'
      );
      if (settingsRef.current.googleSheetId && autoSheetBackupEnabled) {
        lastAutoSheetSignatureRef.current = '';
        showToast('Google Sheets connected · Auto-syncing backup');
      } else {
        showToast('Google Sheets connected');
      }
    } finally {
      setIsSigningInSheets(false);
    }
  };

  const applyLinkedSheet = (info: LinkedSpreadsheetInfo, actionLabel: string) => {
    setSettings((prev) => ({
      ...prev,
      googleSheetId: info.spreadsheetId,
      googleSheetUrl: info.spreadsheetUrl,
      googleSheetTitle: info.title,
    }));
    void cloudUpdateLedgerConfig({
      googleSheetId: info.spreadsheetId,
      googleSheetUrl: info.spreadsheetUrl,
      googleSheetTitle: info.title,
    }).catch((err) => console.error('Failed to sync sheet link:', err));
    appendLog('sheet_linked', `${actionLabel}: "${info.title}"`, info.spreadsheetUrl);
  };

  const handleCreateGoogleSheet = async (): Promise<LinkedSpreadsheetInfo | null> => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setHasGoogleToken(false);
      throw new Error('Please authorize Google Sheets access first.');
    }
    const isAdmin = settingsRef.current.activeRole === 'admin';
    const info = await createNidhiBackupSpreadsheet(token, isAdmin);
    applyLinkedSheet(info, 'Created & linked Google Sheet');
    const nowIso = new Date().toISOString();
    await backupNidhiToGoogleSheet(token, info.spreadsheetId, {
      isAdmin,
      settings: {
        ...settingsRef.current,
        googleSheetId: info.spreadsheetId,
        googleSheetUrl: info.spreadsheetUrl,
        googleSheetTitle: info.title,
      },
      expenses: expensesRef.current,
      logs: isAdmin
        ? activityLogsRef.current
        : activityLogsRef.current.filter((l) => !ADMIN_ONLY_ACTIVITY_ACTIONS.has(l.action)),
      investments: isAdmin ? investmentsRef.current : [],
      debts: isAdmin ? debtsRef.current : [],
      debtPayments: isAdmin ? debtPaymentsRef.current : [],
    });
    setSettings((prev) => ({ ...prev, lastSheetBackupAt: nowIso }));
    void cloudUpdateLedgerConfig({ lastSheetBackupAt: nowIso }).catch(() => {});
    appendLog(
      'sheet_backed_up',
      `Backed up to Google Sheet "${info.title}"`,
      `${expensesRef.current.length} ledger · ${investmentsRef.current.length} investments · ${debtsRef.current.length} loans`
    );
    triggerHaptic('saveSuccess');
    showToast('Backup Google Sheet created & synced');
    return info;
  };

  const handleLinkGoogleSheet = async (
    spreadsheetId: string
  ): Promise<LinkedSpreadsheetInfo | null> => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setHasGoogleToken(false);
      throw new Error('Please authorize Google Sheets access first.');
    }
    const info = await verifyLinkedSpreadsheet(token, spreadsheetId);
    applyLinkedSheet(info, 'Linked Google Sheet');
    triggerHaptic('stepAdvance');
    showToast(`Linked "${info.title}"`);
    return info;
  };

  const handleUnlinkGoogleSheet = () => {
    const oldTitle = settings.googleSheetTitle || settings.googleSheetId;
    setSettings((prev) => ({
      ...prev,
      googleSheetId: '',
      googleSheetUrl: '',
      googleSheetTitle: '',
      lastSheetBackupAt: '',
    }));
    void cloudUpdateLedgerConfig({
      googleSheetId: '',
      googleSheetUrl: '',
      googleSheetTitle: '',
      lastSheetBackupAt: '',
    }).catch(() => {});
    appendLog('sheet_linked', 'Unlinked Google Sheet backup', `Removed link to "${oldTitle}"`);
    showToast('Unlinked Google Sheet');
  };

  const handleBackupToGoogleSheet = async (): Promise<boolean> => {
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setHasGoogleToken(false);
      throw new Error('Google Sheets session expired. Please reconnect in Settings.');
    }
    if (!settingsRef.current.googleSheetId) {
      throw new Error('Link or create a Google Sheet first.');
    }

    const isAdmin = settingsRef.current.activeRole === 'admin';
    const info = await backupNidhiToGoogleSheet(token, settingsRef.current.googleSheetId, {
      isAdmin,
      settings: settingsRef.current,
      expenses: expensesRef.current,
      logs: isAdmin
        ? activityLogsRef.current
        : activityLogsRef.current.filter((l) => !ADMIN_ONLY_ACTIVITY_ACTIONS.has(l.action)),
      investments: isAdmin ? investmentsRef.current : [],
      debts: isAdmin ? debtsRef.current : [],
      debtPayments: isAdmin ? debtPaymentsRef.current : [],
    });

    const nowIso = new Date().toISOString();
    setSettings((prev) => ({
      ...prev,
      googleSheetTitle: info.title,
      googleSheetUrl: info.spreadsheetUrl,
      lastSheetBackupAt: nowIso,
    }));
    void cloudUpdateLedgerConfig({
      googleSheetTitle: info.title,
      googleSheetUrl: info.spreadsheetUrl,
      lastSheetBackupAt: nowIso,
    }).catch(() => {});
    appendLog(
      'sheet_backed_up',
      `Backed up to Google Sheet "${info.title}"`,
      `${expensesRef.current.length} ledger · ${investmentsRef.current.length} investments · ${debtsRef.current.length} loans · ${debtPaymentsRef.current.length} debt payments`
    );
    triggerHaptic('saveSuccess');
    showToast('Backed up to Google Sheets');
    return true;
  };

  const handleRestoreFromGoogleSheet = async (): Promise<string | null> => {
    if (!googleUser || !isAdminSession) return null;
    const token = getCachedGoogleAccessToken();
    if (!token) {
      setHasGoogleToken(false);
      throw new Error('Google Sheets session expired. Please reconnect in Settings.');
    }
    if (!settingsRef.current.googleSheetId) {
      throw new Error('Link a Google Sheet first.');
    }

    const imported = await readNidhiFromGoogleSheet(token, settingsRef.current.googleSheetId, {
      isAdmin: true,
    });

    const uids = memberUidsRef.current.length > 0 ? memberUidsRef.current : [googleUser.uid];
    await cloudMergeImportedSheetData({
      expenses: imported.expenses,
      investments: imported.investments,
      debts: imported.debts,
      debtPayments: imported.debtPayments,
      isAdmin: true,
      authorUid: googleUser.uid,
      memberUids: uids,
    });

    const summary = `Merged ${imported.expenses.length} expenses, ${imported.investments.length} investments, ${imported.debts.length} loans & ${imported.debtPayments.length} debt payments.`;
    appendLog('sheet_restored', `Imported from Google Sheet "${imported.info.title}"`, summary);
    triggerHaptic('saveSuccess');
    showToast(summary);
    return summary;
  };

  // Render Login / Loading / Invite-Required Gate before entering Nidhi
  if (authStatus !== 'authorized' || !googleUser) {
    return (
      <>
        <OfflineIndicator />
        <LoginScreen
          mode={
            authStatus === 'loading' || authStatus === 'resolving'
              ? 'loading'
              : authStatus === 'not_invited'
                ? 'not_invited'
                : 'signed_out'
          }
          isSigningIn={isSigningInApp}
          errorMessage={authError}
          uninvitedEmail={uninvitedEmail || googleUser?.email || ''}
          onSignIn={handleAppGoogleSignIn}
          onRetryInviteCheck={() => {
            if (googleUser) {
              void resolveAccessForUser(googleUser);
            }
          }}
          onSignOut={handleAppSignOut}
        />
        <MandatoryUpdateModal
          isOpen={pwaUpdate.updateAvailable}
          isApplying={pwaUpdate.isApplying}
          onUpdateNow={() => void applyPwaUpdate()}
        />
      </>
    );
  }

  const isPinGateBlocking = pinScreenMode === 'setup' || pinScreenMode === 'unlock';

  return (
    <>
      <OfflineIndicator />

      {/* Mandatory 4-Digit PIN Setup / Unlock Gate — hides financial UI while keeping open forms & drafts mounted */}
      {isPinGateBlocking && (
        <PinLockScreen
          key={pinScreenMode}
          mode={pinScreenMode}
          uid={googleUser.uid}
          userName={activeActorName}
          onSuccess={handlePinScreenSuccess}
          onForgotPinSignOut={pinScreenMode === 'unlock' ? handleForgotPinSignOut : undefined}
        />
      )}

      <div
        aria-hidden={isPinGateBlocking || undefined}
        className={
          isPinGateBlocking
            ? 'hidden'
            : 'min-h-[100dvh] w-full bg-m3-canvas flex justify-center sm:py-4 sm:px-3 transition-colors duration-200'
        }
      >
      {/* Mobile-First Single-Column App Shell (max-w 430px centered on desktop, full-bleed on mobile) */}
      <div className="w-full max-w-[430px] h-[100dvh] sm:h-[min(calc(100dvh-2rem),880px)] bg-m3-bg sm:rounded-[32px] sm:shadow-[0_12px_40px_rgba(24,18,54,0.2)] sm:border sm:border-m3-outline-variant/50 flex flex-col overflow-hidden relative transition-colors duration-200">
        {notifPermission === 'default' && !notifBannerDismissed && (
          <div className="px-3.5 py-2 bg-m3-primary-container/75 border-b border-m3-outline-variant/45 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-3.5 h-3.5 text-m3-on-primary-container shrink-0" />
              <span className="text-[11px] font-semibold text-m3-on-primary-container truncate">
                {settings.activeRole === 'admin'
                  ? 'Enable device alerts for expenses & requests'
                  : 'Enable device alerts for expenses & app updates'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleEnableExternalNotificationsBanner()}
                className="h-7 px-2.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-[11px] font-bold cursor-pointer"
              >
                Enable
              </button>
              <button
                type="button"
                aria-label="Dismiss notification prompt"
                onClick={() => {
                  dismissNotificationBanner();
                  setNotifBannerDismissed(true);
                }}
                className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-primary-container/80 hover:bg-m3-primary/15 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {activeModule === 'entry' ? (
          <>
            <TopHeader
              step={step}
              userName={activeActorName}
              activeRole={settings.activeRole}
              pendingDeleteCount={pendingDeleteCount}
              onOpenMenu={() => setDrawerOpen(true)}
              onOpenDeleteRequests={() => {
                triggerHaptic('selection');
                setDeleteRequestsOpen(true);
              }}
              isComplete={Boolean(savedRecord)}
            />

            {!savedRecord && (
              <SummaryChips
                currentStep={step}
                draft={draft}
                numericAmount={numericAmount}
                onJumpToStep={handleJumpToStep}
              />
            )}

            <main className="flex-1 flex flex-col min-h-0">
              {step === 1 && (
                <StepHousehold
                  homes={settings.homes}
                  selectedHome={draft.home}
                  homeSummaries={step1HomeSummaries}
                  onSelectHome={handleSelectHome}
                  onBack={() => {
                    triggerHaptic('stepBack');
                    setActiveModule('ledger');
                  }}
                  onNext={() => advanceToStep(2)}
                />
              )}

              {step === 2 && (
                <StepAmount
                  rawAmount={draft.rawAmount}
                  numericAmount={numericAmount}
                  baseSpend={baseSpend}
                  liveSpend={liveSpend}
                  onKeyPress={handleKeypadPress}
                  onBackspace={handleBackspace}
                  onClear={handleClearAmount}
                  onBack={() => goBackToStep(1)}
                  onNext={() => advanceToStep(3)}
                />
              )}

              {step === 3 && (
                <StepCategory
                  selectedCategory={draft.category}
                  categories={activeCategories}
                  customSubs={customSubs}
                  onSelectCategory={handleSelectCategory}
                  onAddCustomCategory={handleAddCustomCategory}
                  onBack={() => goBackToStep(2)}
                  onNext={() => {
                    if (draft.category) advanceToStep(4);
                  }}
                />
              )}

              {step === 4 && draft.category && (
                <StepSubCategory
                  category={draft.category}
                  selectedSubCategory={draft.subCategory}
                  subCategories={resolveSubCategoriesForCategory(draft.category, customSubs)}
                  onSelectSubCategory={handleSelectSubCategory}
                  onAddCustomSubCategory={handleAddCustomSubCategory}
                  onBack={() => goBackToStep(3)}
                  onNext={() => {
                    if (draft.subCategory) advanceToStep(5);
                  }}
                />
              )}

              {step === 5 && (
                <StepPayment
                  selectedMode={draft.paymentMode}
                  selectedDate={draft.date}
                  isRecurring={draft.isRecurring}
                  recurringDayOfMonth={draft.recurringDayOfMonth}
                  recurringTitle={draft.recurringTitle}
                  defaultRecurringTitle={draft.subCategory}
                  onSelectMode={(mode: PaymentMode) => {
                    triggerHaptic('selection');
                    setDraft((prev) => ({ ...prev, paymentMode: mode }));
                  }}
                  onSelectDate={(date: string) => {
                    triggerHaptic('selection');
                    const parsedDay = Number(date.split('-')[2]) || new Date().getDate();
                    setDraft((prev) => ({
                      ...prev,
                      date,
                      recurringDayOfMonth: prev.isRecurring ? prev.recurringDayOfMonth : parsedDay,
                    }));
                  }}
                  onChangeRecurring={(updates) => {
                    setDraft((prev) => ({ ...prev, ...updates }));
                  }}
                  onBack={() => goBackToStep(4)}
                  onNext={() => advanceToStep(6)}
                />
              )}

              {step === 6 && (
                <StepReview
                  draft={draft}
                  activeLogger={activeActorName}
                  numericAmount={numericAmount}
                  baseSpend={baseSpend}
                  liveSpend={liveSpend}
                  existingExpenses={expenses}
                  savedRecord={savedRecord}
                  onChangeNote={(note) => setDraft((prev) => ({ ...prev, note }))}
                  onEditStep={handleJumpToStep}
                  onBack={() => goBackToStep(5)}
                  onSave={handleSaveExpense}
                  onLogAnother={handleLogAnother}
                  onOpenLedger={() => handleChangeModule('ledger')}
                />
              )}
            </main>
          </>
        ) : isAdminSession && activeModule === 'investments' ? (
          <InvestmentsModule
            userName={activeActorName}
            homes={settings.homes}
            investments={investments}
            onOpenMenu={() => setDrawerOpen(true)}
            onCreateInvestment={handleCreateInvestment}
            onDeleteInvestment={handleDeleteInvestment}
          />
        ) : isAdminSession && activeModule === 'debts' ? (
          <DebtsModule
            userName={activeActorName}
            homes={settings.homes}
            debts={debts}
            debtPayments={debtPayments}
            onOpenMenu={() => setDrawerOpen(true)}
            onCreateDebt={handleCreateDebt}
            onUpdateDebt={handleUpdateDebt}
            onDeleteDebt={handleDeleteDebt}
            onLogDebtPayment={handleLogDebtPayment}
          />
        ) : (
          <LedgerModule
            expenses={expenses}
            activityLogs={visibleActivityLogs}
            deleteRequests={deleteRequests}
            settings={settings}
            members={members}
            currentUserUid={googleUser.uid}
            currentUserName={activeActorName}
            categories={allCategories}
            customSubs={customSubs}
            isDark={isDark}
            onOpenMenu={() => setDrawerOpen(true)}
            onUpdateExpense={handleUpdateExpense}
            onDeleteExpense={handleDeleteExpense}
            onRequestDeleteExpense={handleRequestDeleteExpense}
            onOpenDeleteRequests={() => setDeleteRequestsOpen(true)}
            onStartNewEntry={handleLogAnother}
            onLogAction={(action, title, details) => appendLog(action, title, details)}
          />
        )}

        {/* Snackbar Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="absolute bottom-4 left-4 right-4 z-40 px-4 py-3 rounded-2xl bg-[#20193B] dark:bg-[#ECE8FA] text-white dark:text-[#181626] text-xs font-medium shadow-lg flex items-center justify-between gap-3"
          >
            <span className="truncate">{toast.message}</span>
            {toast.undoRecord && (
              <button
                type="button"
                onClick={handleUndoDelete}
                className="font-display font-bold text-[#70DEC6] dark:text-[#3D2B7A] hover:underline shrink-0 cursor-pointer"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>

      {/* Left-Hand Slide-Over Side Navigation Menu */}
      <SideNavDrawer
        isOpen={drawerOpen}
        activeModule={activeModule}
        userName={activeActorName}
        activeRole={settings.activeRole}
        recurringCount={(settings.recurringExpenses || []).filter((r) => r.enabled).length}
        appLockEnabled={Boolean(appLockConfig?.enabled)}
        onClose={() => setDrawerOpen(false)}
        onSelectModule={(mod) => {
          if (mod === 'entry') {
            handleLogAnother();
          } else {
            handleChangeModule(mod);
          }
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRecurringBills={() => setRecurringModalOpen(true)}
        onLockNow={() => {
          clearAppActiveTimestamp();
          setPreviewTheme(null);
          setDrawerOpen(false);
          setSettingsOpen(false);
          setRecurringModalOpen(false);
          setDeleteRequestsOpen(false);
          setPinScreenMode('unlock');
        }}
      />

      {/* Material You Settings Sheet */}
      {settingsOpen && (
        <SettingsSheet
          isOpen={settingsOpen}
          settings={settings}
          customCategories={customCategories}
          customSubs={customSubs}
          lastBackupAt={lastBackupAt}
          lastCloudBackupAt={lastCloudBackupAt}
          autoSheetBackupEnabled={autoSheetBackupEnabled}
          isAutoBackingUpSheet={isAutoBackingUpSheet}
          expenseCount={expenses.length}
          logCount={visibleActivityLogs.length}
          investmentCount={investments.length}
          debtCount={debts.length}
          debtPaymentCount={debtPayments.length}
          googleUser={googleUser}
          hasGoogleToken={hasGoogleToken}
          isSigningInGoogle={isSigningInSheets}
          members={members}
          invites={invites}
          appLockConfig={appLockConfig}
          onAppLockConfigChanged={(cfg) => setAppLockConfig(cfg)}
          onStartPinSetup={() => {
            setPreviewTheme(null);
            setSettingsOpen(false);
            setPinScreenMode('setup');
          }}
          onStartPinChange={() => {
            setPreviewTheme(null);
            setSettingsOpen(false);
            setPinScreenMode('change');
          }}
          onRequestDisableAppLock={() => {
            setPreviewTheme(null);
            setSettingsOpen(false);
            setPinScreenMode('verify_disable');
          }}
          onLockNow={() => {
            clearAppActiveTimestamp();
            setPreviewTheme(null);
            setSettingsOpen(false);
            setDeleteRequestsOpen(false);
            setPinScreenMode('unlock');
          }}
          onClose={() => {
            setPreviewTheme(null);
            setSettingsOpen(false);
            setNotifPermission(getSystemNotificationPermission());
          }}
          onPreviewTheme={(nextTheme) => setPreviewTheme(nextTheme)}
          onSaveSettings={handleSaveSettings}
          onApplyCategoryCatalog={handleApplyCategoryCatalog}
          onGoogleSignInForSheets={handleGoogleSignInForSheets}
          onSignOutApp={handleAppSignOut}
          onToggleAutoSheetBackup={handleToggleAutoSheetBackup}
          onInviteContributor={handleInviteContributor}
          onRevokeInvite={handleRevokeInvite}
          onRemoveMember={handleRemoveMember}
          onCreateGoogleSheet={handleCreateGoogleSheet}
          onLinkGoogleSheet={handleLinkGoogleSheet}
          onUnlinkGoogleSheet={handleUnlinkGoogleSheet}
          onBackupToGoogleSheet={handleBackupToGoogleSheet}
          onRestoreFromGoogleSheet={handleRestoreFromGoogleSheet}
          onExportCSV={handleExportCSV}
          onBackupJSON={handleBackupJSON}
          onRestoreJSON={handleRestoreJSON}
          onClearAllExpenses={handleClearAllExpenses}
        />
      )}

      {/* Recurring Monthly Schedules Manager Modal (from left-hand menu) */}
      <RecurringBillsModal
        isOpen={recurringModalOpen}
        rules={settings.recurringExpenses || []}
        homeNames={settings.homes.map((h) => h.name)}
        categories={activeCategories}
        customSubs={customSubs}
        onChangeRules={handleChangeRecurringRules}
        onClose={() => setRecurringModalOpen(false)}
      />

      {/* Admin Delete Request Notifications Modal */}
      <AdminDeleteRequestsModal
        isOpen={deleteRequestsOpen}
        requests={deleteRequests}
        isAdmin={settings.activeRole === 'admin'}
        onClose={() => setDeleteRequestsOpen(false)}
        onApprove={handleApproveDeleteRequest}
        onReject={handleRejectDeleteRequest}
      />

      {/* PIN Change / Disable Verification Overlay */}
      {(pinScreenMode === 'change' || pinScreenMode === 'verify_disable') && (
        <PinLockScreen
          key={pinScreenMode}
          mode={pinScreenMode}
          uid={googleUser.uid}
          userName={activeActorName}
          onSuccess={handlePinScreenSuccess}
          onCancel={() => setPinScreenMode('none')}
          onForgotPinSignOut={handleForgotPinSignOut}
        />
      )}
      </div>

      {/* Mandatory In-App Update Pop-up */}
      <MandatoryUpdateModal
        isOpen={pwaUpdate.updateAvailable}
        isApplying={pwaUpdate.isApplying}
        onUpdateNow={() => void applyPwaUpdate()}
      />
    </>
  );
}
