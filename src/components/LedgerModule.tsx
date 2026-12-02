import {
  Bell,
  BellRing,
  Building2,
  CalendarRange,
  Clock,
  Download,
  ExternalLink,
  Fuel,
  HeartHandshake,
  Home,
  Menu,
  Package,
  Pencil,
  Plus,
  Repeat,
  Search,
  ShoppingBasket,
  Stethoscope,
  StickyNote,
  Tag,
  Trash2,
  UtensilsCrossed,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type ComponentType, type FormEvent } from 'react';
import {
  PAYMENT_MODES,
  type ActivityActionType,
  type ActivityLogEntry,
  type AppSettings,
  type DeleteRequest,
  type ExpenseCategory,
  type ExpenseRecord,
  type HomeConfig,
  type Household,
  type PaymentMode,
} from '../types/expense';
import { resolveSubCategoriesForCategory } from '../utils/categories';
import type { CloudMember } from '../utils/cloudSync';
import {
  computeHomeSpendSummary,
  formatDateDDMMYYYY,
  formatDateTime12Hour,
  formatEntryDateTime12Hour,
  formatINR,
  getDefaultCycleStartDate,
  getLocalDateString,
  groupExpensesByDate,
} from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import type { CustomSubCategoryMap } from '../utils/storage';
import { ActivityLogsView } from './ActivityLogsView';
import { LedgerSummaryAndTrends } from './LedgerSummaryAndTrends';

interface LedgerModuleProps {
  expenses: ExpenseRecord[];
  activityLogs: ActivityLogEntry[];
  deleteRequests: DeleteRequest[];
  settings: AppSettings;
  members: CloudMember[];
  currentUserUid: string;
  currentUserName: string;
  lastBackupAt: string;
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  isDark: boolean;
  onOpenMenu: () => void;
  onUpdateExpense: (updated: ExpenseRecord) => void;
  onDeleteExpense: (id: string) => void;
  onRequestDeleteExpense: (record: ExpenseRecord, reason: string) => void;
  onOpenDeleteRequests: () => void;
  onExportCSV: () => void;
  onOpenSettings: () => void;
  onStartNewEntry: () => void;
  onLogAction: (action: ActivityActionType, title: string, details: string) => void;
}

type HomeFilter = 'All' | Household;
type LoggerFilter = 'All' | string;
type LedgerTab = 'transactions' | 'summaryTrends' | 'logs';

const CATEGORY_ICON: Record<
  ExpenseCategory,
  { icon: ComponentType<{ className?: string; strokeWidth?: number }>; tint: string }
> = {
  Groceries: {
    icon: ShoppingBasket,
    tint: 'bg-[#DFF2E7] text-[#14532D] dark:bg-[#143D28] dark:text-[#98E6B8]',
  },
  'Tiffin/Dining': {
    icon: UtensilsCrossed,
    tint: 'bg-[#FDECD8] text-[#7C2D12] dark:bg-[#4A2B12] dark:text-[#FCD19C]',
  },
  Utilities: {
    icon: Zap,
    tint: 'bg-[#E1EFFA] text-[#1E3A8A] dark:bg-[#173257] dark:text-[#A9D1FF]',
  },
  'Fuel/Commute': {
    icon: Fuel,
    tint: 'bg-[#ECE7FA] text-[#4C1D95] dark:bg-[#312159] dark:text-[#D1C0FF]',
  },
  Medical: {
    icon: Stethoscope,
    tint: 'bg-[#FCE4E6] text-[#881337] dark:bg-[#4D1723] dark:text-[#FFB3C1]',
  },
  'Household/Maintenance': {
    icon: Wrench,
    tint: 'bg-[#DFEFEF] text-[#004F4F] dark:bg-[#113D3D] dark:text-[#92EAE7]',
  },
  Other: {
    icon: Package,
    tint: 'bg-[#E7ECEB] text-[#2D3A3A] dark:bg-[#2A3737] dark:text-[#CFDCDC]',
  },
};

const DEFAULT_CATEGORY_ICON = {
  icon: Tag,
  tint: 'bg-m3-primary-container/80 text-m3-on-primary-container',
};

function getHomeIcon(home: HomeConfig, index: number) {
  if (home.id === 'own-home' || index === 0) return Home;
  if (home.id === 'parents-home' || home.name.toLowerCase().includes('parent')) {
    return HeartHandshake;
  }
  return Building2;
}

export function LedgerModule({
  expenses,
  activityLogs,
  deleteRequests,
  settings,
  members,
  currentUserUid,
  currentUserName,
  lastBackupAt,
  categories,
  customSubs,
  isDark,
  onOpenMenu,
  onUpdateExpense,
  onDeleteExpense,
  onRequestDeleteExpense,
  onOpenDeleteRequests,
  onExportCSV,
  onOpenSettings,
  onStartNewEntry,
  onLogAction,
}: LedgerModuleProps) {
  const [homeFilter, setHomeFilter] = useState<HomeFilter>('All');
  const [loggerFilter, setLoggerFilter] = useState<LoggerFilter>('All');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ExpenseCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Choose-between-dates filter state (empty strings = all dates)
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [activeTab, setActiveTab] = useState<LedgerTab>('transactions');
  const [editingRecord, setEditingRecord] = useState<ExpenseRecord | null>(null);
  const [requestDeleteTarget, setRequestDeleteTarget] = useState<ExpenseRecord | null>(null);

  const todayStr = getLocalDateString();
  const isAdmin = settings.activeRole === 'admin';

  const pendingDeleteMap = useMemo(() => {
    const map = new Map<string, DeleteRequest>();
    for (const r of deleteRequests) {
      if (r.status === 'pending') {
        map.set(r.expenseId, r);
      }
    }
    return map;
  }, [deleteRequests]);

  const pendingDeleteCount = pendingDeleteMap.size;

  const homeSummaries = useMemo(
    () =>
      settings.homes.map((h) => ({
        config: h,
        summary: computeHomeSpendSummary(h.name, expenses),
      })),
    [settings.homes, expenses]
  );

  // Show ONLY real users who have logged into the app (signed-in household members)
  const loggedInUsers = useMemo(() => {
    const byUid = new Map<string, { uid: string; displayName: string; role: 'admin' | 'contributor' }>();
    for (const m of members) {
      if (m.uid && m.displayName.trim()) {
        byUid.set(m.uid, {
          uid: m.uid,
          displayName: m.displayName.trim(),
          role: m.role,
        });
      }
    }
    if (currentUserUid && !byUid.has(currentUserUid)) {
      byUid.set(currentUserUid, {
        uid: currentUserUid,
        displayName: currentUserName.trim() || 'User',
        role: settings.activeRole,
      });
    }
    return Array.from(byUid.values()).sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [members, currentUserUid, currentUserName, settings.activeRole]);

  const selectedMember = useMemo(
    () => (loggerFilter === 'All' ? null : loggedInUsers.find((u) => u.uid === loggerFilter) ?? null),
    [loggerFilter, loggedInUsers]
  );

  const preCategoryExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((item) => {
      if (homeFilter !== 'All' && item.home !== homeFilter) return false;
      if (selectedMember) {
        const matchesAuthorUid = Boolean(item.authorUid) && item.authorUid === selectedMember.uid;
        const matchesDisplayName =
          !item.authorUid &&
          item.logger.trim().toLowerCase() === selectedMember.displayName.toLowerCase();
        if (!matchesAuthorUid && !matchesDisplayName) return false;
      }
      if (fromDate && item.date < fromDate) return false;
      if (toDate && item.date > toDate) return false;
      if (q) {
        const recurringToken = item.recurringRuleId ? 'recurring auto monthly' : '';
        const haystack = `${item.subCategory} ${item.category} ${item.home} ${item.paymentMode} ${item.logger} ${item.note} ${item.date} ${item.amount} ${recurringToken}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, homeFilter, selectedMember, fromDate, toDate, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<ExpenseCategory, number>> = {};
    for (const item of preCategoryExpenses) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [preCategoryExpenses]);

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'All') return preCategoryExpenses;
    return preCategoryExpenses.filter((item) => item.category === categoryFilter);
  }, [preCategoryExpenses, categoryFilter]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const groupedByDate = useMemo(
    () => groupExpensesByDate(filteredExpenses),
    [filteredExpenses]
  );

  const hasDateRange = Boolean(fromDate || toDate);
  const hasActiveFilters =
    homeFilter !== 'All' ||
    loggerFilter !== 'All' ||
    categoryFilter !== 'All' ||
    hasDateRange ||
    searchQuery.trim().length > 0;

  const dateRangeLabel = useMemo(() => {
    if (fromDate && toDate) {
      return `${formatDateDDMMYYYY(fromDate)} – ${formatDateDDMMYYYY(toDate)}`;
    }
    if (fromDate) return `From ${formatDateDDMMYYYY(fromDate)}`;
    if (toDate) return `Until ${formatDateDDMMYYYY(toDate)}`;
    return 'Between dates';
  }, [fromDate, toDate]);

  const applyPresetRange = (preset: 'today' | 'month' | '7d' | 'all') => {
    triggerHaptic('selection');
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      onLogAction('filter_changed', 'Cleared date filter', 'Showing all dates in Nidhi ledger');
      return;
    }
    if (preset === 'today') {
      setFromDate(todayStr);
      setToDate(todayStr);
      onLogAction(
        'filter_changed',
        'Filtered today',
        formatDateDDMMYYYY(todayStr)
      );
      return;
    }
    if (preset === 'month') {
      const start = getDefaultCycleStartDate();
      setFromDate(start);
      setToDate(todayStr);
      onLogAction(
        'filter_changed',
        'Filtered this month',
        `${formatDateDDMMYYYY(start)} to ${formatDateDDMMYYYY(todayStr)}`
      );
      return;
    }
    const start = new Date();
    start.setDate(start.getDate() - 6);
    const startStr = getLocalDateString(start);
    setFromDate(startStr);
    setToDate(todayStr);
    onLogAction(
      'filter_changed',
      'Filtered last 7 days',
      `${formatDateDDMMYYYY(startStr)} to ${formatDateDDMMYYYY(todayStr)}`
    );
  };

  const resetFilters = () => {
    triggerHaptic('selection');
    setHomeFilter('All');
    setLoggerFilter('All');
    setCategoryFilter('All');
    setFromDate('');
    setToDate('');
    setSearchQuery('');
    onLogAction('filter_changed', 'Reset ledger filters', 'Cleared home, category, date, and search filters');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-m3-bg">
      {/* Nidhi Ledger Header */}
      <header className="shrink-0 px-4 pt-3 pb-3 border-b border-m3-outline-variant/45 bg-m3-bg space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onOpenMenu();
              }}
              aria-label="Open navigation menu"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" strokeWidth={2.2} />
            </button>

            <img
              src="/assets/aistudio/image_b4b9a794.png"
              alt="Nidhi logo"
              className="w-9 h-9 rounded-xl object-cover shadow-xs ring-1 ring-m3-primary/20 shrink-0"
            />

            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold tracking-tight text-m3-on-surface leading-tight">
                Nidhi
              </h1>
              <p className="text-xs font-medium text-m3-on-surface-variant truncate">
                {currentUserName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {settings.googleSheetUrl && (
              <a
                href={settings.googleSheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open linked Google Sheet backup"
                title="Open Google Sheet backup"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-m3-secondary hover:bg-m3-surface-high active:scale-95 transition-all"
              >
                <ExternalLink className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </a>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onOpenDeleteRequests();
                }}
                aria-label={
                  pendingDeleteCount > 0
                    ? `${pendingDeleteCount} pending delete requests`
                    : 'Delete request notifications'
                }
                title="Delete requests"
                className="relative min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer"
              >
                <Bell className="w-5 h-5" strokeWidth={2} />
                {pendingDeleteCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-[10px] font-bold leading-4 text-center tabular-nums">
                    {pendingDeleteCount > 9 ? '9+' : pendingDeleteCount}
                  </span>
                )}
              </button>
            )}

            {expenses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onExportCSV();
                }}
                aria-label="Export ledger to CSV"
                title="Export CSV"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer"
              >
                <Download className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onStartNewEntry();
              }}
              aria-label="Add new expense"
              className="h-10 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* Last Backup Date & Time Strip */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onOpenSettings();
          }}
          className="w-full flex items-center justify-between gap-2 text-left text-[11px] text-m3-on-surface-variant hover:text-m3-on-surface transition-colors cursor-pointer pl-0.5"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Clock className="w-3.5 h-3.5 text-m3-secondary shrink-0" strokeWidth={2.2} />
            <span className="truncate tabular-nums">
              Last backup:{' '}
              <strong className="font-semibold text-m3-on-surface">
                {lastBackupAt ? formatDateTime12Hour(lastBackupAt) : 'Not backed up yet'}
              </strong>
            </span>
          </span>
          <span className="text-[10px] font-display font-bold text-m3-primary shrink-0">
            Backup
          </span>
        </button>

        {/* Pinned Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-m3-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search historical expenses"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by item, category, note, date, or ₹..."
            className="w-full h-11 pl-10 pr-9 rounded-full bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSearchQuery('');
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Scrollable Category Filter Chip Strip */}
        <div
          role="group"
          aria-label="Filter by category"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              setCategoryFilter('All');
            }}
            className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              categoryFilter === 'All'
                ? 'bg-m3-primary text-m3-on-primary shadow-sm'
                : 'bg-m3-surface border border-m3-outline-variant/65 text-m3-on-surface-variant hover:text-m3-on-surface'
            }`}
          >
            All ({preCategoryExpenses.length})
          </button>

          {categories.map((cat) => {
            const active = categoryFilter === cat;
            const count = categoryCounts[cat] || 0;
            const Icon = (CATEGORY_ICON[cat] || DEFAULT_CATEGORY_ICON).icon;

            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setCategoryFilter((prev) => (prev === cat ? 'All' : cat));
                }}
                className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-m3-primary text-m3-on-primary shadow-sm'
                    : 'bg-m3-surface border border-m3-outline-variant/65 text-m3-on-surface-variant hover:text-m3-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                <span>{cat}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] tabular-nums ${
                      active ? 'text-m3-on-primary/85' : 'text-m3-outline'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Scrollable Ledger Body */}
      <div className="flex-1 overflow-y-auto px-4 pt-3.5 pb-6 space-y-4">
        {/* Admin Delete Request Notification Banner */}
        {isAdmin && pendingDeleteCount > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onOpenDeleteRequests();
            }}
            className="w-full p-3.5 rounded-2xl bg-m3-error-container border border-m3-error/35 text-m3-on-error-container flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-all"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BellRing className="w-4 h-4 text-m3-error shrink-0" strokeWidth={2.3} />
              <div className="min-w-0">
                <div className="font-display text-xs font-extrabold">
                  {pendingDeleteCount} delete {pendingDeleteCount === 1 ? 'request' : 'requests'} awaiting Admin approval
                </div>
                <div className="text-[11px] opacity-90">
                  Tap to review and approve or keep entries
                </div>
              </div>
            </div>
            <span className="font-display text-xs font-bold whitespace-nowrap shrink-0 underline">
              Review
            </span>
          </button>
        )}

        {/* Dynamic Household Spend Summary Cards (Tappable to filter, zero budget caps) */}
        <div
          className={
            homeSummaries.length <= 2
              ? 'grid grid-cols-2 gap-2.5'
              : 'flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1'
          }
        >
          {homeSummaries.map(({ config, summary: s }, idx) => {
            const isSelected = homeFilter === config.name;
            const Icon = getHomeIcon(config, idx);

            return (
              <button
                key={config.id}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setHomeFilter((prev) => (prev === config.name ? 'All' : config.name));
                }}
                className={`${
                  homeSummaries.length > 2 ? 'min-w-[162px] shrink-0' : ''
                } text-left p-3.5 rounded-[22px] border transition-all active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isSelected
                    ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-sm'
                    : 'bg-m3-surface border-m3-outline-variant/55 text-m3-on-surface hover:bg-m3-surface-low'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1.5">
                  <span className="font-display text-xs font-bold truncate">{config.name}</span>
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? 'text-m3-primary' : 'text-m3-on-surface-variant'
                    }`}
                  />
                </div>

                <div
                  className={`font-display text-base font-extrabold tabular-nums leading-tight ${
                    isSelected ? 'text-m3-on-primary-container' : 'text-m3-primary'
                  }`}
                >
                  {formatINR(s.thisMonthSpend)}
                </div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    isSelected ? 'text-m3-on-primary-container/75' : 'text-m3-on-surface-variant'
                  }`}
                >
                  this month
                </div>

                <div
                  className={`mt-2 pt-2 border-t border-black/8 dark:border-white/10 text-[11px] tabular-nums flex items-center justify-between gap-1 ${
                    isSelected ? 'text-m3-on-primary-container/85' : 'text-m3-on-surface-variant'
                  }`}
                >
                  <span className="truncate">Today: {formatINR(s.todaysSpend)}</span>
                  <span className="shrink-0 opacity-80">{s.totalCount}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Between Dates Filter + Logger Filter (No Edit Homes here) */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setDateRangeOpen((v) => !v);
              }}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                hasDateRange || dateRangeOpen
                  ? 'bg-m3-primary-container border border-m3-primary text-m3-on-primary-container'
                  : 'bg-m3-surface border border-m3-outline-variant/65 text-m3-on-surface hover:bg-m3-surface-low'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5 shrink-0" />
              <span>{dateRangeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setLoggerFilter('All');
              }}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                loggerFilter === 'All'
                  ? 'bg-m3-secondary-container text-m3-on-secondary-container'
                  : 'bg-m3-surface border border-m3-outline-variant/60 text-m3-on-surface-variant hover:text-m3-on-surface'
              }`}
            >
              All users
            </button>

            {loggedInUsers.map((user) => {
              const active = loggerFilter === user.uid;
              return (
                <button
                  key={user.uid}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setLoggerFilter((prev) => (prev === user.uid ? 'All' : user.uid));
                  }}
                  className={`min-h-[36px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-m3-secondary-container text-m3-on-secondary-container'
                      : 'bg-m3-surface border border-m3-outline-variant/60 text-m3-on-surface-variant hover:text-m3-on-surface'
                  }`}
                >
                  {user.displayName}
                </button>
              );
            })}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[36px] px-2.5 text-xs font-semibold text-m3-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          {/* Expandable Choose-Between-Dates Panel */}
          {dateRangeOpen && (
            <div className="p-3.5 rounded-[22px] bg-m3-surface border border-m3-primary/35 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold text-m3-on-surface">
                  Filter between dates
                </span>
                <button
                  type="button"
                  onClick={() => setDateRangeOpen(false)}
                  aria-label="Close date range filter"
                  className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="ledger-from-date"
                    className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
                  >
                    From date
                  </label>
                  <input
                    id="ledger-from-date"
                    type="date"
                    max={toDate || todayStr}
                    value={fromDate}
                    onChange={(e) => {
                      triggerHaptic('selection');
                      setFromDate(e.target.value);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ledger-to-date"
                    className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
                  >
                    To date
                  </label>
                  <input
                    id="ledger-to-date"
                    type="date"
                    min={fromDate || undefined}
                    max={todayStr}
                    value={toDate}
                    onChange={(e) => {
                      triggerHaptic('selection');
                      setToDate(e.target.value);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => applyPresetRange('today')}
                  className="px-3 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-[11px] font-semibold text-m3-on-surface cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetRange('7d')}
                  className="px-3 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-[11px] font-semibold text-m3-on-surface cursor-pointer"
                >
                  Last 7 days
                </button>
                <button
                  type="button"
                  onClick={() => applyPresetRange('month')}
                  className="px-3 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-[11px] font-semibold text-m3-on-surface cursor-pointer"
                >
                  This month
                </button>
                {hasDateRange && (
                  <button
                    type="button"
                    onClick={() => applyPresetRange('all')}
                    className="px-3 py-1.5 rounded-full text-[11px] font-semibold text-m3-primary hover:underline cursor-pointer"
                  >
                    All dates
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* View Switcher: Transactions | Summary & Trends | Logs */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-full bg-m3-surface-container overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('transactions');
              }}
              className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'transactions'
                  ? 'bg-m3-surface text-m3-primary shadow-sm'
                  : 'text-m3-on-surface-variant'
              }`}
            >
              Entries ({filteredExpenses.length})
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('summaryTrends');
                onLogAction('module_switched', 'Opened Summary & Trends', 'Viewed Monthly Overview and Trends charts');
              }}
              className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'summaryTrends'
                  ? 'bg-m3-surface text-m3-primary shadow-sm'
                  : 'text-m3-on-surface-variant'
              }`}
            >
              Summary &amp; Trends
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setActiveTab('logs');
              }}
              className={`min-h-[34px] px-3 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'logs'
                  ? 'bg-m3-surface text-m3-primary shadow-sm'
                  : 'text-m3-on-surface-variant'
              }`}
            >
              Logs ({activityLogs.length})
            </button>
          </div>

          {activeTab !== 'logs' && (
            <span className="font-display text-sm font-bold text-m3-on-surface tabular-nums shrink-0">
              {formatINR(filteredTotal)}
            </span>
          )}
        </div>

        {activeTab === 'logs' ? (
          <ActivityLogsView logs={activityLogs} />
        ) : activeTab === 'summaryTrends' ? (
          <LedgerSummaryAndTrends
            expenses={expenses}
            settings={settings}
            categories={categories}
            activeHomeFilter={homeFilter}
            isDark={isDark}
            onSelectCategory={(cat) => {
              setCategoryFilter(cat);
              setActiveTab('transactions');
              onLogAction('filter_changed', `Filtered category: ${cat}`, 'Switched from Monthly Overview to Entries');
            }}
          />
        ) : filteredExpenses.length === 0 ? (
          <div className="py-10 px-4 rounded-[28px] bg-m3-surface border border-m3-outline-variant/45 text-center">
            <p className="font-display text-base font-bold text-m3-on-surface">
              {expenses.length === 0 ? 'Your ledger is empty' : 'No matching expenses'}
            </p>
            <p className="text-xs text-m3-on-surface-variant mt-1 mb-5">
              {expenses.length === 0
                ? 'Expenses you log in the wizard are stored right here in the app.'
                : 'Try adjusting your search term, date range, category, or household filter.'}
            </p>
            {expenses.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onStartNewEntry();
                }}
                className="min-h-[44px] px-5 rounded-full bg-m3-primary text-m3-on-primary font-display text-sm font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} />
                <span>Log first expense</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[44px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold active:scale-95 transition-all cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          /* Date-Grouped Transactions List */
          <div className="space-y-4">
            {groupedByDate.map((group) => (
              <section key={group.date}>
                <div className="flex items-center justify-between px-1 mb-2">
                  <h2 className="font-display text-xs font-bold text-m3-on-surface-variant">
                    {group.label}
                  </h2>
                  <span className="font-display text-xs font-bold text-m3-on-surface tabular-nums">
                    {formatINR(group.total)}
                  </span>
                </div>

                <div className="rounded-[24px] bg-m3-surface border border-m3-outline-variant/50 divide-y divide-m3-outline-variant/35 overflow-hidden">
                  {group.items.map((item) => {
                    const catStyle = CATEGORY_ICON[item.category] || DEFAULT_CATEGORY_ICON;
                    const Icon = catStyle.icon;
                    const pendingDelete = pendingDeleteMap.get(item.id);

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 flex items-start gap-3 hover:bg-m3-surface-low/60 transition-colors"
                      >
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${catStyle.tint}`}
                        >
                          <Icon className="w-4 h-4" strokeWidth={2.2} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-display text-sm font-bold text-m3-on-surface leading-snug block truncate">
                                {item.subCategory}
                              </span>
                              <div className="text-xs text-m3-on-surface-variant mt-0.5 flex items-center flex-wrap gap-x-1">
                                <span>{item.category} · {item.home} · {item.paymentMode}</span>
                                {item.recurringRuleId && (
                                  <span className="inline-flex items-center gap-0.5 text-m3-primary font-medium">
                                    <span>·</span>
                                    <Repeat className="w-3 h-3 shrink-0" />
                                    <span>Recurring</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-m3-on-surface-variant/85 mt-0.5 inline-flex items-center gap-1 tabular-nums">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>{formatEntryDateTime12Hour(item)}</span>
                              </div>
                            </div>
                            <span className="font-display text-sm font-extrabold text-m3-on-surface tabular-nums shrink-0">
                              {formatINR(item.amount)}
                            </span>
                          </div>

                          {item.note && (
                            <div className="mt-1.5 flex items-start gap-1.5 text-xs text-m3-on-surface bg-m3-surface-low rounded-xl px-2.5 py-1.5">
                              <StickyNote className="w-3.5 h-3.5 text-m3-primary shrink-0 mt-0.5" />
                              <span className="leading-snug break-words">{item.note}</span>
                            </div>
                          )}

                          <div className="mt-2 flex items-center flex-wrap gap-x-3 gap-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('selection');
                                setEditingRecord(item);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-primary hover:underline cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>

                            {isAdmin ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onDeleteExpense(item.id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-on-surface-variant hover:text-m3-error cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                                {pendingDelete && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic('selection');
                                      onOpenDeleteRequests();
                                    }}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-error hover:underline cursor-pointer"
                                  >
                                    <BellRing className="w-3 h-3" />
                                    <span>Delete requested</span>
                                  </button>
                                )}
                              </>
                            ) : pendingDelete ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-warning">
                                <BellRing className="w-3 h-3" />
                                <span>Delete requested · Awaiting Admin</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic('selection');
                                  setRequestDeleteTarget(item);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-on-surface-variant hover:text-m3-error cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Request delete</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Inline Edit Expense Modal */}
      {editingRecord && (
        <EditExpenseModal
          record={editingRecord}
          homes={settings.homes}
          categories={categories}
          customSubs={customSubs}
          onClose={() => setEditingRecord(null)}
          onSave={(updated) => {
            onUpdateExpense(updated);
            setEditingRecord(null);
          }}
        />
      )}

      {/* Contributor Delete Request Modal */}
      {requestDeleteTarget && (
        <RequestDeleteModal
          record={requestDeleteTarget}
          onClose={() => setRequestDeleteTarget(null)}
          onSubmit={(reason) => {
            onRequestDeleteExpense(requestDeleteTarget, reason);
            setRequestDeleteTarget(null);
          }}
        />
      )}
    </div>
  );
}

interface RequestDeleteModalProps {
  record: ExpenseRecord;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

function RequestDeleteModal({ record, onClose, onSubmit }: RequestDeleteModalProps) {
  const [reason, setReason] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit(reason.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Request Admin to delete entry"
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[380px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 border-b border-m3-outline-variant/40 flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-extrabold text-m3-on-surface">
              Request Admin approval
            </h2>
            <p className="text-xs text-m3-on-surface-variant mt-0.5">
              Contributors cannot delete entries directly. Admin will be notified.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delete request dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-2xl bg-m3-surface-low px-3.5 py-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                {record.subCategory}
              </div>
              <div className="text-[11px] text-m3-on-surface-variant tabular-nums">
                {record.home} · {formatEntryDateTime12Hour(record)}
              </div>
            </div>
            <span className="font-display text-base font-extrabold text-m3-on-surface tabular-nums shrink-0">
              {formatINR(record.amount)}
            </span>
          </div>

          <div>
            <label
              htmlFor="delete-request-reason"
              className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5"
            >
              Reason for deletion (optional)
            </label>
            <input
              id="delete-request-reason"
              type="text"
              maxLength={120}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Duplicate entry or wrong amount"
              className="w-full h-11 px-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/70 text-sm text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 h-11 rounded-full bg-m3-error text-white dark:text-[#410E0B] font-display text-xs font-bold cursor-pointer"
            >
              Notify Admin
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditExpenseModalProps {
  record: ExpenseRecord;
  homes: HomeConfig[];
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  onClose: () => void;
  onSave: (updated: ExpenseRecord) => void;
}

function EditExpenseModal({
  record,
  homes,
  categories,
  customSubs,
  onClose,
  onSave,
}: EditExpenseModalProps) {
  const [amountStr, setAmountStr] = useState(String(record.amount));
  const [category, setCategory] = useState<ExpenseCategory>(record.category);
  const [subCategory, setSubCategory] = useState(record.subCategory);
  const [home, setHome] = useState<Household>(record.home);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(record.paymentMode);
  const [date, setDate] = useState(record.date);
  const [note, setNote] = useState(record.note);

  const categoryOptions = useMemo(
    () => Array.from(new Set([...categories, record.category].filter(Boolean))),
    [categories, record.category]
  );

  const subOptions = useMemo(() => {
    const resolved = resolveSubCategoriesForCategory(category, customSubs);
    const merged = Array.from(new Set([...resolved, subCategory].filter(Boolean)));
    return merged.length > 0 ? merged : ['General'];
  }, [category, customSubs, subCategory]);

  const homeOptions = useMemo(() => {
    const names = homes.map((h) => h.name);
    if (record.home && !names.includes(record.home)) {
      names.push(record.home);
    }
    return names;
  }, [homes, record.home]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedAmount = Math.round((parseFloat(amountStr) || 0) * 100) / 100;
    if (parsedAmount <= 0) {
      triggerHaptic('error');
      return;
    }
    onSave({
      ...record,
      amount: parsedAmount,
      category,
      subCategory: subCategory.trim() || 'General',
      home,
      paymentMode,
      date,
      note: note.trim(),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit expense"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[90dvh] bg-m3-bg rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-3 px-5 border-b border-m3-outline-variant/45 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-m3-on-surface">
            Edit entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Amount (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full h-11 px-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 font-display font-bold tabular-nums text-base text-m3-on-surface focus:outline-none focus:border-m3-primary"
              />
            </div>

            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as ExpenseCategory;
                  setCategory(nextCat);
                  const nextSubs = resolveSubCategoriesForCategory(nextCat, customSubs);
                  setSubCategory(nextSubs[0] || 'General');
                }}
                className="w-full h-11 px-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Sub-category
              </label>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {subOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Household
              </label>
              <select
                value={home}
                onChange={(e) => setHome(e.target.value)}
                className="w-full h-11 px-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {homeOptions.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full h-11 px-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-display text-xs font-bold text-m3-on-surface-variant mb-1.5">
              Quick Note
            </label>
            <input
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add context (optional)"
              className="w-full h-11 px-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/70 text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
            />
          </div>

          <div className="pt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 h-12 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold cursor-pointer"
            >
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
