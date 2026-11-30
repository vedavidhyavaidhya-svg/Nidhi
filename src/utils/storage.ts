import {
  CATEGORIES,
  DEFAULT_HOMES,
  PAYMENT_MODES,
  SUB_CATEGORIES,
  type ActivityActionType,
  type ActivityLogEntry,
  type AppSettings,
  type DeleteRequest,
  type ExpenseCategory,
  type ExpenseRecord,
  type HomeConfig,
  type PaymentMode,
  type RecurringExpenseRule,
  type UserRole,
} from '../types/expense';
import {
  formatDateDDMMYYYY,
  getDefaultCycleEndDate,
  getDefaultCycleStartDate,
  getLocalDateString,
} from './finance';

const EXPENSES_KEY = 'rupeeflow_expenses_v1';
const SETTINGS_KEY = 'rupeeflow_settings_v1';
const CUSTOM_CATEGORIES_KEY = 'nidhi_custom_categories_v1';
const CUSTOM_SUBS_KEY = 'rupeeflow_custom_subs_v1';
const ACTIVITY_LOGS_KEY = 'nidhi_activity_logs_v1';
const DELETE_REQUESTS_KEY = 'nidhi_delete_requests_v1';

const MAX_STORED_LOGS = 1500;

export type CustomSubCategoryMap = Partial<Record<ExpenseCategory, string[]>>;

export interface LedgerBackupPayload {
  version: 3;
  exportedAt: string;
  settings: AppSettings;
  expenses: ExpenseRecord[];
  customCategories?: string[];
  customSubCategories: CustomSubCategoryMap;
  activityLogs: ActivityLogEntry[];
  deleteRequests: DeleteRequest[];
}

export function createHomeId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return `${slug || 'home'}-${Date.now().toString(36)}`;
}

export function createRecurringRuleId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 20);
  return `rec-${slug || 'bill'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createActivityLogEntry(params: {
  action: ActivityActionType;
  title: string;
  details: string;
  actor: string;
  role: UserRole;
}): ActivityLogEntry {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    timestamp: new Date().toISOString(),
    action: params.action,
    title: params.title,
    details: params.details,
    actor: params.actor,
    role: params.role,
  };
}

export function getDefaultSettings(): AppSettings {
  return {
    activeLogger: 'User',
    activeRole: 'admin',
    homes: DEFAULT_HOMES.map((h) => ({ ...h })),
    cycleStartDate: getDefaultCycleStartDate(),
    cycleEndDate: getDefaultCycleEndDate(),
    hapticsEnabled: true,
    theme: 'light',
    budgetAlertThreshold: 80,
    recurringExpenses: [],
    googleSheetId: '',
    googleSheetUrl: '',
    googleSheetTitle: '',
    lastSheetBackupAt: '',
  };
}

function clampThreshold(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(100, Math.max(50, Math.round(num)));
}

function normalizeHomes(rawHomes: unknown, legacyBudgets?: Record<string, unknown>): HomeConfig[] {
  if (Array.isArray(rawHomes) && rawHomes.length > 0) {
    const cleaned: HomeConfig[] = [];
    const seenNames = new Set<string>();
    for (const item of rawHomes) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<HomeConfig>;
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      if (!name || seenNames.has(name.toLowerCase())) continue;
      seenNames.add(name.toLowerCase());
      cleaned.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : createHomeId(name),
        name,
        monthlyBudget:
          typeof obj.monthlyBudget === 'number' && Number.isFinite(obj.monthlyBudget) && obj.monthlyBudget >= 0
            ? obj.monthlyBudget
            : 15000,
      });
    }
    if (cleaned.length > 0) return cleaned;
  }

  if (legacyBudgets && typeof legacyBudgets === 'object') {
    const ownVal = Number(legacyBudgets['Own Home']);
    const parentsVal = Number(legacyBudgets["Parents' Home"]);
    return [
      {
        id: 'own-home',
        name: 'Own Home',
        monthlyBudget: Number.isFinite(ownVal) && ownVal >= 0 ? ownVal : 25000,
      },
      {
        id: 'parents-home',
        name: "Parents' Home",
        monthlyBudget: Number.isFinite(parentsVal) && parentsVal >= 0 ? parentsVal : 15000,
      },
    ];
  }

  return DEFAULT_HOMES.map((h) => ({ ...h }));
}

function normalizeRecurringRules(rawRules: unknown, homes: HomeConfig[]): RecurringExpenseRule[] {
  if (!Array.isArray(rawRules)) return [];
  const validPaymentModes = new Set<PaymentMode>(PAYMENT_MODES.map((m) => m.id));
  const fallbackHome = homes[0]?.name || 'Own Home';
  const cleaned: RecurringExpenseRule[] = [];
  const seenIds = new Set<string>();

  for (const item of rawRules) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<RecurringExpenseRule>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const amount = Number(obj.amount);
    if (!title || !Number.isFinite(amount) || amount <= 0) continue;

    const category: ExpenseCategory =
      typeof obj.category === 'string' && obj.category.trim()
        ? obj.category.trim()
        : 'Utilities';

    const subCategory =
      typeof obj.subCategory === 'string' && obj.subCategory.trim()
        ? obj.subCategory.trim()
        : SUB_CATEGORIES[category]?.[0] || title;

    const paymentMode: PaymentMode =
      typeof obj.paymentMode === 'string' && validPaymentModes.has(obj.paymentMode as PaymentMode)
        ? (obj.paymentMode as PaymentMode)
        : 'UPI';

    const home =
      typeof obj.home === 'string' && obj.home.trim()
        ? obj.home.trim()
        : fallbackHome;

    const rawDay = Number(obj.dayOfMonth);
    const dayOfMonth = Number.isFinite(rawDay) ? Math.min(31, Math.max(1, Math.round(rawDay))) : 1;

    const id =
      typeof obj.id === 'string' && obj.id.trim() && !seenIds.has(obj.id.trim())
        ? obj.id.trim()
        : createRecurringRuleId(title);
    seenIds.add(id);

    const lastGeneratedMonth =
      typeof obj.lastGeneratedMonth === 'string' && /^\d{4}-\d{2}$/.test(obj.lastGeneratedMonth)
        ? obj.lastGeneratedMonth
        : undefined;

    cleaned.push({
      id,
      title,
      amount: Math.round(amount * 100) / 100,
      category,
      subCategory,
      home,
      paymentMode,
      dayOfMonth,
      note: typeof obj.note === 'string' ? obj.note.trim() : '',
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
      lastGeneratedMonth,
      createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    });
  }

  return cleaned;
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings> & { budgets?: Record<string, unknown> };
    const homes = normalizeHomes(parsed.homes, parsed.budgets);
    return {
      activeLogger:
        typeof parsed.activeLogger === 'string' && parsed.activeLogger.trim()
          ? parsed.activeLogger.trim()
          : defaults.activeLogger,
      activeRole: parsed.activeRole === 'contributor' ? 'contributor' : 'admin',
      homes,
      cycleStartDate:
        typeof parsed.cycleStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.cycleStartDate)
          ? parsed.cycleStartDate
          : defaults.cycleStartDate,
      cycleEndDate:
        typeof parsed.cycleEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.cycleEndDate)
          ? parsed.cycleEndDate
          : defaults.cycleEndDate,
      hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      budgetAlertThreshold: clampThreshold(parsed.budgetAlertThreshold, defaults.budgetAlertThreshold),
      recurringExpenses: normalizeRecurringRules(parsed.recurringExpenses, homes),
      googleSheetId: typeof parsed.googleSheetId === 'string' ? parsed.googleSheetId.trim() : '',
      googleSheetUrl: typeof parsed.googleSheetUrl === 'string' ? parsed.googleSheetUrl.trim() : '',
      googleSheetTitle:
        typeof parsed.googleSheetTitle === 'string' ? parsed.googleSheetTitle.trim() : '',
      lastSheetBackupAt:
        typeof parsed.lastSheetBackupAt === 'string' ? parsed.lastSheetBackupAt : '',
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadExpenses(): ExpenseRecord[] {
  try {
    const raw = localStorage.getItem(EXPENSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.amount === 'number')
      .map((item) => ({
        id: item.id,
        amount: item.amount,
        category: item.category,
        subCategory: item.subCategory || 'General',
        home: typeof item.home === 'string' && item.home.trim() ? item.home.trim() : 'Own Home',
        paymentMode: item.paymentMode || 'UPI',
        date: item.date || getLocalDateString(),
        logger:
          typeof item.logger === 'string' && item.logger.trim() ? item.logger.trim() : 'User',
        ...(typeof item.authorUid === 'string' && item.authorUid.trim()
          ? { authorUid: item.authorUid.trim() }
          : {}),
        note: typeof item.note === 'string' ? item.note : '',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        ...(typeof item.recurringRuleId === 'string' && item.recurringRuleId.trim()
          ? { recurringRuleId: item.recurringRuleId.trim() }
          : {}),
      }));
  } catch {
    return [];
  }
}

export function saveExpenses(expenses: ExpenseRecord[]): void {
  try {
    localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCustomCategories(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CATEGORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const builtInLower = new Set(CATEGORIES.map((c) => c.toLowerCase()));
    const seen = new Set<string>();
    const cleaned: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim();
      const lower = trimmed.toLowerCase();
      if (!trimmed || builtInLower.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      cleaned.push(trimmed);
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveCustomCategories(categories: string[]): void {
  try {
    localStorage.setItem(CUSTOM_CATEGORIES_KEY, JSON.stringify(categories));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadCustomSubCategories(): CustomSubCategoryMap {
  try {
    const raw = localStorage.getItem(CUSTOM_SUBS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CustomSubCategoryMap) : {};
  } catch {
    return {};
  }
}

export function saveCustomSubCategories(map: CustomSubCategoryMap): void {
  try {
    localStorage.setItem(CUSTOM_SUBS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadActivityLogs(): ActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .slice(0, MAX_STORED_LOGS)
      .map((item) => ({
        id: item.id,
        timestamp: typeof item.timestamp === 'string' ? item.timestamp : new Date().toISOString(),
        action: item.action || 'settings_updated',
        title: item.title,
        details: typeof item.details === 'string' ? item.details : '',
        actor: typeof item.actor === 'string' && item.actor.trim() ? item.actor.trim() : 'User',
        role: item.role === 'contributor' ? 'contributor' : 'admin',
      }));
  } catch {
    return [];
  }
}

export function saveActivityLogs(logs: ActivityLogEntry[]): void {
  try {
    localStorage.setItem(ACTIVITY_LOGS_KEY, JSON.stringify(logs.slice(0, MAX_STORED_LOGS)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadDeleteRequests(): DeleteRequest[] {
  try {
    const raw = localStorage.getItem(DELETE_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.expenseId === 'string' &&
          item.expenseSnapshot &&
          typeof item.expenseSnapshot === 'object'
      )
      .map((item) => ({
        id: item.id,
        expenseId: item.expenseId,
        expenseSnapshot: item.expenseSnapshot,
        requestedBy: typeof item.requestedBy === 'string' ? item.requestedBy : 'Contributor',
        requestedByRole: item.requestedByRole === 'admin' ? 'admin' : 'contributor',
        reason: typeof item.reason === 'string' ? item.reason : '',
        requestedAt: typeof item.requestedAt === 'string' ? item.requestedAt : new Date().toISOString(),
        status:
          item.status === 'approved' || item.status === 'rejected' ? item.status : 'pending',
        resolvedAt: typeof item.resolvedAt === 'string' ? item.resolvedAt : undefined,
        resolvedBy: typeof item.resolvedBy === 'string' ? item.resolvedBy : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveDeleteRequests(requests: DeleteRequest[]): void {
  try {
    localStorage.setItem(DELETE_REQUESTS_KEY, JSON.stringify(requests));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function downloadLedgerBackup(
  settings: AppSettings,
  expenses: ExpenseRecord[],
  customCategories: string[],
  customSubCategories: CustomSubCategoryMap,
  activityLogs: ActivityLogEntry[],
  deleteRequests: DeleteRequest[]
): void {
  const payload: LedgerBackupPayload = {
    version: 3,
    exportedAt: new Date().toISOString(),
    settings,
    expenses,
    customCategories,
    customSubCategories,
    activityLogs,
    deleteRequests,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `nidhi-backup-${formatDateDDMMYYYY(getLocalDateString())}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseLedgerBackup(jsonText: string): LedgerBackupPayload | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<LedgerBackupPayload> & {
      settings?: Partial<AppSettings> & { budgets?: Record<string, unknown> };
    };
    if (!parsed || !Array.isArray(parsed.expenses)) return null;

    const defaults = getDefaultSettings();
    const rawSettings = parsed.settings;
    const homes = normalizeHomes(rawSettings?.homes, rawSettings?.budgets);
    const settings: AppSettings = {
      activeLogger:
        typeof rawSettings?.activeLogger === 'string' && rawSettings.activeLogger.trim()
          ? rawSettings.activeLogger.trim()
          : defaults.activeLogger,
      activeRole: rawSettings?.activeRole === 'contributor' ? 'contributor' : 'admin',
      homes,
      cycleStartDate:
        typeof rawSettings?.cycleStartDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rawSettings.cycleStartDate)
          ? rawSettings.cycleStartDate
          : defaults.cycleStartDate,
      cycleEndDate:
        typeof rawSettings?.cycleEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawSettings.cycleEndDate)
          ? rawSettings.cycleEndDate
          : defaults.cycleEndDate,
      hapticsEnabled:
        typeof rawSettings?.hapticsEnabled === 'boolean' ? rawSettings.hapticsEnabled : true,
      theme: rawSettings?.theme === 'dark' ? 'dark' : 'light',
      budgetAlertThreshold: clampThreshold(
        rawSettings?.budgetAlertThreshold,
        defaults.budgetAlertThreshold
      ),
      recurringExpenses: normalizeRecurringRules(rawSettings?.recurringExpenses, homes),
      googleSheetId:
        typeof rawSettings?.googleSheetId === 'string' ? rawSettings.googleSheetId.trim() : '',
      googleSheetUrl:
        typeof rawSettings?.googleSheetUrl === 'string' ? rawSettings.googleSheetUrl.trim() : '',
      googleSheetTitle:
        typeof rawSettings?.googleSheetTitle === 'string'
          ? rawSettings.googleSheetTitle.trim()
          : '',
      lastSheetBackupAt:
        typeof rawSettings?.lastSheetBackupAt === 'string' ? rawSettings.lastSheetBackupAt : '',
    };

    const expenses: ExpenseRecord[] = parsed.expenses
      .filter((e) => e && typeof e.id === 'string' && typeof e.amount === 'number' && e.amount > 0)
      .map((e) => ({
        id: e.id,
        amount: e.amount,
        category: e.category,
        subCategory: e.subCategory || 'General',
        home: typeof e.home === 'string' && e.home.trim() ? e.home.trim() : settings.homes[0].name,
        paymentMode: e.paymentMode || 'UPI',
        date: typeof e.date === 'string' ? e.date : getLocalDateString(),
        logger: typeof e.logger === 'string' && e.logger.trim() ? e.logger.trim() : settings.activeLogger,
        note: typeof e.note === 'string' ? e.note : '',
        createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
        ...(typeof e.recurringRuleId === 'string' && e.recurringRuleId.trim()
          ? { recurringRuleId: e.recurringRuleId.trim() }
          : {}),
      }));

    const activityLogs: ActivityLogEntry[] = Array.isArray(parsed.activityLogs)
      ? parsed.activityLogs
          .filter((l) => l && typeof l.id === 'string' && typeof l.title === 'string')
          .slice(0, MAX_STORED_LOGS)
      : [];

    const deleteRequests: DeleteRequest[] = Array.isArray(parsed.deleteRequests)
      ? parsed.deleteRequests.filter(
          (r) => r && typeof r.id === 'string' && typeof r.expenseId === 'string' && r.expenseSnapshot
        )
      : [];

    const builtInLower = new Set(CATEGORIES.map((c) => c.toLowerCase()));
    const customCategories: string[] = Array.isArray(parsed.customCategories)
      ? Array.from(
          new Set(
            parsed.customCategories
              .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
              .map((c) => c.trim())
              .filter((c) => !builtInLower.has(c.toLowerCase()))
          )
        )
      : [];

    return {
      version: 3,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      settings,
      expenses,
      customCategories,
      customSubCategories:
        parsed.customSubCategories && typeof parsed.customSubCategories === 'object'
          ? parsed.customSubCategories
          : {},
      activityLogs,
      deleteRequests,
    };
  } catch {
    return null;
  }
}
