import type { User } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  PRIMARY_LEDGER_ID,
} from '../firebase';
import { CATALOG_MANAGED_KEY } from './categories';
import {
  DEFAULT_HOMES,
  PAYMENT_MODES,
  type ActivityLogEntry,
  type AppSettings,
  type DeleteRequest,
  type ExpenseRecord,
  type HomeConfig,
  type PaymentMode,
  type RecurringExpenseRule,
  type ThemeMode,
  type UserRole,
} from '../types/expense';
import { getDefaultCycleEndDate, getDefaultCycleStartDate, getLocalDateString } from './finance';
import type { CustomSubCategoryMap, LedgerBackupPayload } from './storage';

const VALID_PAYMENT_MODES = new Set<PaymentMode>(PAYMENT_MODES.map((p) => p.id));

export interface CloudMember {
  uid: string;
  ledgerId: string;
  displayName: string;
  role: UserRole;
  inviteId: string;
  joinedAt: string;
}

export interface CloudInvite {
  id: string;
  ledgerId: string;
  invitedEmail: string;
  role: 'contributor';
  status: 'pending' | 'accepted' | 'revoked';
  invitedByUid: string;
  acceptedByUid: string;
  createdAt: string;
}

export interface CloudLedgerWorkspace {
  id: string;
  name: string;
  ownerUid: string;
  memberUids: string[];
  homes: HomeConfig[];
  cycleStartDate: string;
  cycleEndDate: string;
  budgetAlertThreshold: number;
  recurringExpenses: RecurringExpenseRule[];
  customCategories: string[];
  customSubCategories: CustomSubCategoryMap;
  googleSheetId: string;
  googleSheetUrl: string;
  googleSheetTitle: string;
  lastSheetBackupAt: string;
}

export interface UserPreferencesDoc {
  theme: ThemeMode;
  hapticsEnabled: boolean;
}

export type AccessResolutionResult =
  | {
      status: 'authorized';
      role: UserRole;
      isBootstrapAdmin: boolean;
      memberUids: string[];
      justJoined?: boolean;
      migratedLocalCount?: number;
    }
  | {
      status: 'not_invited';
      email: string;
    };

// ---------------------------------------------------------------------------
// Strict Blueprint-Synchronized Sanitization Helpers
// ---------------------------------------------------------------------------
export function sanitizeId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeString(val: unknown, maxLength: number, fallback = ''): string {
  const str = typeof val === 'string' ? val.trim() : fallback;
  return str.slice(0, maxLength);
}

function sanitizeNonEmpty(val: unknown, maxLength: number, fallback: string): string {
  const str = sanitizeString(val, maxLength);
  return str.length > 0 ? str : fallback.slice(0, maxLength);
}

function sanitizeDate(val: unknown, fallback = getLocalDateString()): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
    return val;
  }
  return fallback;
}

function sanitizePaymentMode(val: unknown): PaymentMode {
  return typeof val === 'string' && VALID_PAYMENT_MODES.has(val as PaymentMode)
    ? (val as PaymentMode)
    : 'UPI';
}

function sanitizeMemberUids(uids: string[], fallbackUid: string): string[] {
  const clean = Array.from(
    new Set(
      uids
        .filter((u) => typeof u === 'string' && u.trim().length > 0)
        .map((u) => sanitizeId(u, 'uid'))
    )
  ).slice(0, 10);
  if (clean.length === 0) return [sanitizeId(fallbackUid, 'uid')];
  return clean;
}

function timestampToIso(val: unknown, fallback = new Date().toISOString()): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return fallback;
}

export function createInviteIdForEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const safeSlug = normalized.replace(/[^a-z0-9]/g, '_').slice(0, 48);
  return sanitizeId(`inv_${safeSlug}_${(hash >>> 0).toString(36)}`, 'inv');
}

export function isBootstrapAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL);
}

function buildExpenseSnapshotPayload(record: ExpenseRecord) {
  return {
    id: sanitizeId(record.id, 'exp'),
    amount: Math.min(100_000_000, Math.max(0.01, Math.round(record.amount * 100) / 100)),
    category: sanitizeNonEmpty(record.category, 40, 'Other'),
    subCategory: sanitizeNonEmpty(record.subCategory, 60, 'General'),
    home: sanitizeNonEmpty(record.home, 40, 'Own Home'),
    paymentMode: sanitizePaymentMode(record.paymentMode),
    date: sanitizeDate(record.date),
    logger: sanitizeNonEmpty(record.logger, 80, 'User'),
    note: sanitizeString(record.note, 200),
    createdAt: sanitizeNonEmpty(record.createdAt, 40, new Date().toISOString()),
    ...(record.recurringRuleId
      ? { recurringRuleId: sanitizeString(record.recurringRuleId, 128) }
      : {}),
  };
}

function sanitizeHomes(homes: HomeConfig[]): HomeConfig[] {
  const cleaned = homes
    .filter((h) => h && typeof h.name === 'string' && h.name.trim().length > 0)
    .slice(0, 10)
    .map((h) => ({
      id: sanitizeId(h.id || h.name, 'home'),
      name: sanitizeNonEmpty(h.name, 40, 'Own Home'),
      monthlyBudget: Math.max(0, Math.round(Number(h.monthlyBudget) || 0)),
    }));
  return cleaned.length > 0 ? cleaned : DEFAULT_HOMES.map((h) => ({ ...h }));
}

function sanitizeRecurring(rules: RecurringExpenseRule[]): RecurringExpenseRule[] {
  return (rules || []).slice(0, 40).map((r) => ({
    id: sanitizeId(r.id || r.title, 'rec'),
    title: sanitizeNonEmpty(r.title, 40, 'Monthly Bill'),
    amount: Math.min(100_000_000, Math.max(0.01, Math.round((Number(r.amount) || 1) * 100) / 100)),
    category: sanitizeNonEmpty(r.category, 40, 'Utilities'),
    subCategory: sanitizeNonEmpty(r.subCategory, 60, 'General'),
    home: sanitizeNonEmpty(r.home, 40, 'Own Home'),
    paymentMode: sanitizePaymentMode(r.paymentMode),
    dayOfMonth: Math.min(31, Math.max(1, Math.round(Number(r.dayOfMonth) || 1))),
    note: sanitizeString(r.note, 120),
    enabled: Boolean(r.enabled),
    ...(r.lastGeneratedMonth ? { lastGeneratedMonth: sanitizeString(r.lastGeneratedMonth, 7) } : {}),
    createdAt: sanitizeNonEmpty(r.createdAt, 40, new Date().toISOString()),
  }));
}

function sanitizeCustomCategories(cats: string[]): string[] {
  return Array.from(
    new Set(
      (cats || [])
        .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        .map((c) => c.trim().slice(0, 40))
    )
  ).slice(0, 30);
}

function sanitizeCustomSubMap(map: CustomSubCategoryMap): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [k, list] of Object.entries(map || {})) {
    let cleanKey = k.trim().slice(0, 40);
    if (cleanKey === '__catalog_v1__') {
      cleanKey = CATALOG_MANAGED_KEY;
    }
    // Firestore forbids map keys matching /^__.*__$/
    if (!cleanKey || /^__.*__$/.test(cleanKey) || !Array.isArray(list)) continue;
    const cleanVals = Array.from(
      new Set(
        list
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map((v) => v.trim().slice(0, 60))
      )
    ).slice(0, 30);
    if (cleanVals.length > 0) {
      out[cleanKey] = cleanVals;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Private User Profile & Preferences (Pillar 6 Split Collection)
// ---------------------------------------------------------------------------
export async function syncUserPrivateProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  try {
    const existing = await getDoc(ref);
    const email = sanitizeNonEmpty((user.email || '').toLowerCase(), 254, 'unknown@example.com');
    const displayName = sanitizeString(user.displayName || email.split('@')[0], 80);
    const photoURL = sanitizeString(user.photoURL || '', 500);

    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferencesDoc | null> {
  const path = `users/${uid}/private/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'preferences'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      theme: data.theme === 'dark' ? 'dark' : 'light',
      hapticsEnabled: typeof data.hapticsEnabled === 'boolean' ? data.hapticsEnabled : true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(uid: string, prefs: UserPreferencesDoc): Promise<void> {
  const path = `users/${uid}/private/preferences`;
  const ref = doc(db, 'users', uid, 'private', 'preferences');
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid,
        theme: prefs.theme === 'dark' ? 'dark' : 'light',
        hapticsEnabled: Boolean(prefs.hapticsEnabled),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        theme: prefs.theme === 'dark' ? 'dark' : 'light',
        hapticsEnabled: Boolean(prefs.hapticsEnabled),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Workspace Bootstrap, Local-to-Cloud Migration & Invite Acceptance
// ---------------------------------------------------------------------------
export interface LocalMigrationSeed {
  settings: AppSettings;
  expenses: ExpenseRecord[];
  customCategories: string[];
  customSubCategories: CustomSubCategoryMap;
  deleteRequests: DeleteRequest[];
  activityLogs: ActivityLogEntry[];
}

export async function resolveUserLedgerAccess(
  user: User,
  localSeed: LocalMigrationSeed
): Promise<AccessResolutionResult> {
  const email = (user.email || '').trim().toLowerCase();
  const displayName = sanitizeNonEmpty(
    user.displayName || email.split('@')[0] || 'User',
    80,
    'User'
  );

  // Sync user's private PII profile first
  await syncUserPrivateProfile(user);

  const bootstrapAdmin = isBootstrapAdminEmail(email);
  let isAdminUser = bootstrapAdmin;

  if (!isAdminUser) {
    const adminDocPath = `admins/${user.uid}`;
    try {
      const adminSnap = await getDoc(doc(db, 'admins', user.uid));
      isAdminUser = adminSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, adminDocPath);
    }
  }

  const ledgerPath = `ledgers/${PRIMARY_LEDGER_ID}`;
  const ledgerRef = doc(db, 'ledgers', PRIMARY_LEDGER_ID);

  if (isAdminUser) {
    let ledgerSnap;
    try {
      ledgerSnap = await getDoc(ledgerRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, ledgerPath);
    }

    if (!ledgerSnap.exists()) {
      // First-time Admin cloud initialization + migrate any pre-existing local data!
      const memberUids = [user.uid];
      try {
        await setDoc(ledgerRef, {
          id: PRIMARY_LEDGER_ID,
          name: 'Nidhi',
          ownerUid: user.uid,
          memberUids,
          lastJoinedInviteId: '',
          homes: sanitizeHomes(localSeed.settings.homes),
          cycleStartDate: sanitizeDate(
            localSeed.settings.cycleStartDate,
            getDefaultCycleStartDate()
          ),
          cycleEndDate: sanitizeDate(localSeed.settings.cycleEndDate, getDefaultCycleEndDate()),
          budgetAlertThreshold: Math.min(
            100,
            Math.max(50, Math.round(localSeed.settings.budgetAlertThreshold || 80))
          ),
          recurringExpenses: sanitizeRecurring(localSeed.settings.recurringExpenses || []),
          customCategories: sanitizeCustomCategories(localSeed.customCategories || []),
          customSubCategories: sanitizeCustomSubMap(localSeed.customSubCategories || {}),
          googleSheetId: sanitizeString(localSeed.settings.googleSheetId, 128),
          googleSheetUrl: sanitizeString(localSeed.settings.googleSheetUrl, 300),
          googleSheetTitle: sanitizeString(localSeed.settings.googleSheetTitle, 120),
          lastSheetBackupAt: sanitizeString(localSeed.settings.lastSheetBackupAt, 40),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, ledgerPath);
      }

      // Create Admin member doc
      const memberPath = `ledgers/${PRIMARY_LEDGER_ID}/members/${user.uid}`;
      try {
        await setDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', user.uid), {
          uid: user.uid,
          ledgerId: PRIMARY_LEDGER_ID,
          displayName,
          role: 'admin',
          inviteId: '',
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, memberPath);
      }

      // Migrate any existing local expenses, deleteRequests, and recent activity logs in batches
      let migratedCount = 0;
      const validExpenseIds = new Set<string>();

      for (let i = 0; i < localSeed.expenses.length; i += 400) {
        const chunk = localSeed.expenses.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const exp of chunk) {
          if (!exp || exp.amount <= 0) continue;
          const safeId = sanitizeId(exp.id, 'exp');
          validExpenseIds.add(safeId);
          batch.set(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', safeId), {
            id: safeId,
            ledgerId: PRIMARY_LEDGER_ID,
            authorUid: user.uid,
            memberUids,
            amount: Math.min(100_000_000, Math.max(0.01, Math.round(exp.amount * 100) / 100)),
            category: sanitizeNonEmpty(exp.category, 40, 'Other'),
            subCategory: sanitizeNonEmpty(exp.subCategory, 60, 'General'),
            home: sanitizeNonEmpty(exp.home, 40, 'Own Home'),
            paymentMode: sanitizePaymentMode(exp.paymentMode),
            date: sanitizeDate(exp.date),
            logger: sanitizeNonEmpty(exp.logger || displayName, 80, displayName),
            note: sanitizeString(exp.note, 200),
            recurringRuleId: sanitizeString(exp.recurringRuleId || '', 128),
            createdAtClient: sanitizeNonEmpty(exp.createdAt, 40, new Date().toISOString()),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          migratedCount += 1;
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, `ledgers/${PRIMARY_LEDGER_ID}/expenses`);
        }
      }

      // Migrate pending delete requests that reference migrated expenses
      const pendingToMigrate = (localSeed.deleteRequests || []).filter(
        (r) => r.status === 'pending' && validExpenseIds.has(sanitizeId(r.expenseId, 'exp'))
      );
      if (pendingToMigrate.length > 0) {
        const batch = writeBatch(db);
        for (const req of pendingToMigrate.slice(0, 100)) {
          const safeReqId = sanitizeId(req.id, 'delreq');
          const safeExpId = sanitizeId(req.expenseId, 'exp');
          batch.set(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests', safeReqId), {
            id: safeReqId,
            ledgerId: PRIMARY_LEDGER_ID,
            expenseId: safeExpId,
            expenseSnapshot: buildExpenseSnapshotPayload({
              ...req.expenseSnapshot,
              id: safeExpId,
            }),
            requestedByUid: user.uid,
            requestedBy: sanitizeNonEmpty(req.requestedBy, 80, displayName),
            requestedByRole: req.requestedByRole === 'admin' ? 'admin' : 'contributor',
            reason: sanitizeString(req.reason, 200),
            requestedAtClient: sanitizeNonEmpty(req.requestedAt, 40, new Date().toISOString()),
            status: 'pending',
            resolvedAt: '',
            resolvedBy: '',
            memberUids,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `ledgers/${PRIMARY_LEDGER_ID}/deleteRequests`
          );
        }
      }

      // Migrate up to 150 most recent local activity logs
      const logsToMigrate = (localSeed.activityLogs || []).slice(0, 150);
      if (logsToMigrate.length > 0) {
        const batch = writeBatch(db);
        for (const log of logsToMigrate) {
          const safeLogId = sanitizeId(log.id, 'log');
          batch.set(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'activityLogs', safeLogId), {
            id: safeLogId,
            ledgerId: PRIMARY_LEDGER_ID,
            actorUid: user.uid,
            action: sanitizeNonEmpty(log.action, 60, 'settings_updated'),
            title: sanitizeNonEmpty(log.title, 160, 'Action logged'),
            details: sanitizeString(log.details, 400),
            actor: sanitizeNonEmpty(log.actor || displayName, 80, displayName),
            role: log.role === 'contributor' ? 'contributor' : 'admin',
            timestampClient: sanitizeNonEmpty(log.timestamp, 40, new Date().toISOString()),
            memberUids,
            createdAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.WRITE,
            `ledgers/${PRIMARY_LEDGER_ID}/activityLogs`
          );
        }
      }

      return {
        status: 'authorized',
        role: 'admin',
        isBootstrapAdmin: bootstrapAdmin,
        memberUids,
        migratedLocalCount: migratedCount,
      };
    } else {
      // Ledger already exists — ensure Admin UID is in memberUids and member profile exists
      const data = ledgerSnap.data();
      const existingUids: string[] = Array.isArray(data.memberUids) ? data.memberUids : [];
      if (!existingUids.includes(user.uid)) {
        try {
          await updateDoc(ledgerRef, {
            memberUids: arrayUnion(user.uid),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, ledgerPath);
        }
      }

      const memberRef = doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', user.uid);
      const memberPath = `ledgers/${PRIMARY_LEDGER_ID}/members/${user.uid}`;
      try {
        const memberSnap = await getDoc(memberRef);
        if (!memberSnap.exists()) {
          await setDoc(memberRef, {
            uid: user.uid,
            ledgerId: PRIMARY_LEDGER_ID,
            displayName,
            role: 'admin',
            inviteId: '',
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (memberSnap.data().displayName !== displayName) {
          await updateDoc(memberRef, {
            displayName,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, memberPath);
      }

      const resolvedUids = existingUids.includes(user.uid)
        ? existingUids
        : [...existingUids, user.uid];

      return {
        status: 'authorized',
        role: 'admin',
        isBootstrapAdmin: bootstrapAdmin,
        memberUids: resolvedUids,
      };
    }
  }

  // Non-Admin User: check if already a member of /ledgers/primary via secure list query
  let memberLedgersSnap;
  try {
    memberLedgersSnap = await getDocs(
      query(collection(db, 'ledgers'), where('memberUids', 'array-contains', user.uid))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ledgers');
  }

  const matchedLedgerDoc = memberLedgersSnap.docs.find((d) => d.id === PRIMARY_LEDGER_ID);
  if (matchedLedgerDoc) {
    const matchedUids = Array.isArray(matchedLedgerDoc.data().memberUids)
      ? (matchedLedgerDoc.data().memberUids as string[])
      : [user.uid];
    const memberRef = doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', user.uid);
    const memberPath = `ledgers/${PRIMARY_LEDGER_ID}/members/${user.uid}`;
    try {
      const mSnap = await getDoc(memberRef);
      if (mSnap.exists() && mSnap.data().displayName !== displayName) {
        await updateDoc(memberRef, {
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
      const role: UserRole = mSnap.exists() && mSnap.data().role === 'admin' ? 'admin' : 'contributor';
      return {
        status: 'authorized',
        role,
        isBootstrapAdmin: false,
        memberUids: matchedUids,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, memberPath);
    }
  }

  // Not yet a member: check for a pending Admin invite matching verified Google email
  let inviteSnap;
  try {
    inviteSnap = await getDocs(
      query(collection(db, 'invites'), where('invitedEmail', '==', email))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'invites');
  }

  const pendingInviteDoc = inviteSnap.docs.find(
    (d) => d.data().status === 'pending' && d.data().ledgerId === PRIMARY_LEDGER_ID
  );

  if (pendingInviteDoc) {
    const inviteId = pendingInviteDoc.id;
    const batch = writeBatch(db);
    batch.set(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', user.uid), {
      uid: user.uid,
      ledgerId: PRIMARY_LEDGER_ID,
      displayName,
      role: 'contributor',
      inviteId,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'invites', inviteId), {
      status: 'accepted',
      acceptedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
    batch.update(ledgerRef, {
      memberUids: arrayUnion(user.uid),
      lastJoinedInviteId: inviteId,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `ledgers/${PRIMARY_LEDGER_ID}`);
    }

    let joinedMemberUids = [user.uid];
    try {
      const updatedLedger = await getDoc(ledgerRef);
      if (updatedLedger.exists() && Array.isArray(updatedLedger.data().memberUids)) {
        joinedMemberUids = updatedLedger.data().memberUids as string[];
      }
    } catch {
      // Fallback handled once onSnapshot delivers parent workspace doc
    }

    return {
      status: 'authorized',
      role: 'contributor',
      isBootstrapAdmin: false,
      memberUids: joinedMemberUids,
      justJoined: true,
    };
  }

  return {
    status: 'not_invited',
    email,
  };
}

// ---------------------------------------------------------------------------
// Real-Time Firestore Subscriptions
// ---------------------------------------------------------------------------
export function subscribeToLedgerWorkspace(
  onData: (workspace: CloudLedgerWorkspace) => void,
  onRevoked: () => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `ledgers/${PRIMARY_LEDGER_ID}`;
  return onSnapshot(
    doc(db, 'ledgers', PRIMARY_LEDGER_ID),
    (snap) => {
      if (!snap.exists()) {
        onRevoked();
        return;
      }
      const d = snap.data();
      onData({
        id: snap.id,
        name: typeof d.name === 'string' ? d.name : 'Nidhi',
        ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : '',
        memberUids: Array.isArray(d.memberUids) ? d.memberUids : [],
        homes: sanitizeHomes(Array.isArray(d.homes) ? d.homes : DEFAULT_HOMES),
        cycleStartDate: sanitizeDate(d.cycleStartDate, getDefaultCycleStartDate()),
        cycleEndDate: sanitizeDate(d.cycleEndDate, getDefaultCycleEndDate()),
        budgetAlertThreshold:
          typeof d.budgetAlertThreshold === 'number'
            ? Math.min(100, Math.max(50, Math.round(d.budgetAlertThreshold)))
            : 80,
        recurringExpenses: sanitizeRecurring(
          Array.isArray(d.recurringExpenses) ? d.recurringExpenses : []
        ),
        customCategories: sanitizeCustomCategories(
          Array.isArray(d.customCategories) ? d.customCategories : []
        ),
        customSubCategories:
          d.customSubCategories && typeof d.customSubCategories === 'object'
            ? (d.customSubCategories as CustomSubCategoryMap)
            : {},
        googleSheetId: typeof d.googleSheetId === 'string' ? d.googleSheetId : '',
        googleSheetUrl: typeof d.googleSheetUrl === 'string' ? d.googleSheetUrl : '',
        googleSheetTitle: typeof d.googleSheetTitle === 'string' ? d.googleSheetTitle : '',
        lastSheetBackupAt: typeof d.lastSheetBackupAt === 'string' ? d.lastSheetBackupAt : '',
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface ExpenseSubscriptionMeta {
  authorUidMap: Map<string, string>;
  newlyAdded: Array<{ record: ExpenseRecord; authorUid: string }>;
  isInitial: boolean;
}

export function subscribeToExpenses(
  uid: string,
  isBootstrapAdmin: boolean,
  onData: (
    expenses: ExpenseRecord[],
    docMemberMap: Map<string, string[]>,
    meta: ExpenseSubscriptionMeta
  ) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses`;
  const colRef = collection(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses');
  const q = isBootstrapAdmin ? colRef : query(colRef, where('memberUids', 'array-contains', uid));
  let isInitial = true;

  return onSnapshot(
    q,
    (snap) => {
      const docMemberMap = new Map<string, string[]>();
      const authorUidMap = new Map<string, string>();
      const recordById = new Map<string, ExpenseRecord>();

      const list: ExpenseRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          docMemberMap.set(d.id, Array.isArray(data.memberUids) ? data.memberUids : []);
          const authorUid = typeof data.authorUid === 'string' ? data.authorUid : '';
          authorUidMap.set(d.id, authorUid);

          const record: ExpenseRecord = {
            id: d.id,
            amount: Number(data.amount) || 0,
            category: typeof data.category === 'string' ? data.category : 'Other',
            subCategory: typeof data.subCategory === 'string' ? data.subCategory : 'General',
            home: typeof data.home === 'string' ? data.home : 'Own Home',
            paymentMode: sanitizePaymentMode(data.paymentMode),
            date: sanitizeDate(data.date),
            logger: typeof data.logger === 'string' ? data.logger : 'User',
            ...(authorUid ? { authorUid } : {}),
            note: typeof data.note === 'string' ? data.note : '',
            createdAt:
              typeof data.createdAtClient === 'string' && data.createdAtClient
                ? data.createdAtClient
                : timestampToIso(data.createdAt),
            ...(typeof data.recurringRuleId === 'string' && data.recurringRuleId.trim()
              ? { recurringRuleId: data.recurringRuleId.trim() }
              : {}),
          };
          recordById.set(d.id, record);
          return record;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const newlyAdded: Array<{ record: ExpenseRecord; authorUid: string }> = [];
      if (!isInitial) {
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            const rec = recordById.get(change.doc.id);
            if (rec) {
              newlyAdded.push({
                record: rec,
                authorUid: authorUidMap.get(change.doc.id) || '',
              });
            }
          }
        }
      }

      const currentIsInitial = isInitial;
      isInitial = false;

      onData(list, docMemberMap, {
        authorUidMap,
        newlyAdded,
        isInitial: currentIsInitial,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeToDeleteRequests(
  uid: string,
  isBootstrapAdmin: boolean,
  onData: (requests: DeleteRequest[], docMemberMap: Map<string, string[]>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `ledgers/${PRIMARY_LEDGER_ID}/deleteRequests`;
  const colRef = collection(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests');
  const q = isBootstrapAdmin ? colRef : query(colRef, where('memberUids', 'array-contains', uid));

  return onSnapshot(
    q,
    (snap) => {
      const docMemberMap = new Map<string, string[]>();
      const list: DeleteRequest[] = snap.docs
        .map((d): DeleteRequest => {
          const data = d.data();
          docMemberMap.set(d.id, Array.isArray(data.memberUids) ? data.memberUids : []);
          const requestedByRole: UserRole =
            data.requestedByRole === 'admin' ? 'admin' : 'contributor';
          const status: DeleteRequest['status'] =
            data.status === 'approved' || data.status === 'rejected' ? data.status : 'pending';
          return {
            id: d.id,
            expenseId: typeof data.expenseId === 'string' ? data.expenseId : '',
            expenseSnapshot: data.expenseSnapshot as ExpenseRecord,
            requestedBy: typeof data.requestedBy === 'string' ? data.requestedBy : 'Contributor',
            requestedByRole,
            reason: typeof data.reason === 'string' ? data.reason : '',
            requestedAt:
              typeof data.requestedAtClient === 'string' && data.requestedAtClient
                ? data.requestedAtClient
                : timestampToIso(data.createdAt),
            status,
            resolvedAt:
              typeof data.resolvedAt === 'string' && data.resolvedAt ? data.resolvedAt : undefined,
            resolvedBy:
              typeof data.resolvedBy === 'string' && data.resolvedBy ? data.resolvedBy : undefined,
          };
        })
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));

      onData(list, docMemberMap);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export interface ActivityLogSnapshotMeta {
  actorUidMap: Map<string, string>;
  newlyAdded: Array<{ entry: ActivityLogEntry; actorUid: string }>;
  isInitial: boolean;
}

export function subscribeToActivityLogs(
  uid: string,
  isBootstrapAdmin: boolean,
  onData: (
    logs: ActivityLogEntry[],
    docMemberMap: Map<string, string[]>,
    meta: ActivityLogSnapshotMeta
  ) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `ledgers/${PRIMARY_LEDGER_ID}/activityLogs`;
  const colRef = collection(db, 'ledgers', PRIMARY_LEDGER_ID, 'activityLogs');
  const q = isBootstrapAdmin ? colRef : query(colRef, where('memberUids', 'array-contains', uid));

  let isInitial = true;

  return onSnapshot(
    q,
    (snap) => {
      const docMemberMap = new Map<string, string[]>();
      const actorUidMap = new Map<string, string>();
      const entryById = new Map<string, ActivityLogEntry>();

      const list: ActivityLogEntry[] = snap.docs
        .map((d): ActivityLogEntry => {
          const data = d.data();
          docMemberMap.set(d.id, Array.isArray(data.memberUids) ? data.memberUids : []);
          actorUidMap.set(d.id, typeof data.actorUid === 'string' ? data.actorUid : '');
          const role: UserRole = data.role === 'contributor' ? 'contributor' : 'admin';
          const entry: ActivityLogEntry = {
            id: d.id,
            timestamp:
              typeof data.timestampClient === 'string' && data.timestampClient
                ? data.timestampClient
                : timestampToIso(data.createdAt),
            action: (data.action || 'settings_updated') as ActivityLogEntry['action'],
            title: typeof data.title === 'string' ? data.title : '',
            details: typeof data.details === 'string' ? data.details : '',
            actor: typeof data.actor === 'string' ? data.actor : 'User',
            role,
          };
          entryById.set(d.id, entry);
          return entry;
        })
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, 1500);

      const newlyAdded: Array<{ entry: ActivityLogEntry; actorUid: string }> = [];
      if (!isInitial) {
        for (const change of snap.docChanges()) {
          if (change.type === 'added') {
            const entry = entryById.get(change.doc.id);
            if (entry) {
              newlyAdded.push({
                entry,
                actorUid: actorUidMap.get(change.doc.id) || '',
              });
            }
          }
        }
      }

      const currentIsInitial = isInitial;
      isInitial = false;

      onData(list, docMemberMap, {
        actorUidMap,
        newlyAdded,
        isInitial: currentIsInitial,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeToAdminMembersAndInvites(
  onMembers: (members: CloudMember[]) => void,
  onInvites: (invites: CloudInvite[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const membersPath = `ledgers/${PRIMARY_LEDGER_ID}/members`;
  const invitesPath = 'invites';

  const unsubMembers = onSnapshot(
    collection(db, 'ledgers', PRIMARY_LEDGER_ID, 'members'),
    (snap) => {
      const members: CloudMember[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          ledgerId: PRIMARY_LEDGER_ID,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Member',
          role: data.role === 'admin' ? 'admin' : 'contributor',
          inviteId: typeof data.inviteId === 'string' ? data.inviteId : '',
          joinedAt: timestampToIso(data.joinedAt),
        };
      });
      onMembers(members);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, membersPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  const unsubInvites = onSnapshot(
    collection(db, 'invites'),
    (snap) => {
      const invites: CloudInvite[] = snap.docs
        .filter((d) => d.data().ledgerId === PRIMARY_LEDGER_ID)
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ledgerId: PRIMARY_LEDGER_ID,
            invitedEmail: typeof data.invitedEmail === 'string' ? data.invitedEmail : '',
            role: 'contributor' as const,
            status:
              data.status === 'accepted' || data.status === 'revoked' ? data.status : 'pending',
            invitedByUid: typeof data.invitedByUid === 'string' ? data.invitedByUid : '',
            acceptedByUid: typeof data.acceptedByUid === 'string' ? data.acceptedByUid : '',
            createdAt: timestampToIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onInvites(invites);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, invitesPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );

  return () => {
    unsubMembers();
    unsubInvites();
  };
}

export async function loadLedgerMembersByUids(uids: string[]): Promise<CloudMember[]> {
  const uniqueUids = Array.from(
    new Set(uids.filter((u) => typeof u === 'string' && u.trim().length > 0))
  ).slice(0, 10);

  if (uniqueUids.length === 0) return [];

  const results = await Promise.all(
    uniqueUids.map(async (uid): Promise<CloudMember | null> => {
      try {
        const snap = await getDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', uid));
        if (!snap.exists()) return null;
        const data = snap.data();
        return {
          uid: snap.id,
          ledgerId: PRIMARY_LEDGER_ID,
          displayName: typeof data.displayName === 'string' ? data.displayName : 'Member',
          role: data.role === 'admin' ? 'admin' : 'contributor',
          inviteId: typeof data.inviteId === 'string' ? data.inviteId : '',
          joinedAt: timestampToIso(data.joinedAt),
        };
      } catch {
        return null;
      }
    })
  );

  return results.filter((m): m is CloudMember => m !== null);
}

// ---------------------------------------------------------------------------
// Cloud Mutations (Validated & Blueprint-Bounded)
// ---------------------------------------------------------------------------
export async function cloudCreateExpense(
  record: ExpenseRecord,
  authorUid: string,
  memberUids: string[]
): Promise<void> {
  const safeId = sanitizeId(record.id, 'exp');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses/${safeId}`;
  try {
    await setDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', safeId), {
      id: safeId,
      ledgerId: PRIMARY_LEDGER_ID,
      authorUid,
      memberUids: sanitizeMemberUids(memberUids, authorUid),
      amount: Math.min(100_000_000, Math.max(0.01, Math.round(record.amount * 100) / 100)),
      category: sanitizeNonEmpty(record.category, 40, 'Other'),
      subCategory: sanitizeNonEmpty(record.subCategory, 60, 'General'),
      home: sanitizeNonEmpty(record.home, 40, 'Own Home'),
      paymentMode: sanitizePaymentMode(record.paymentMode),
      date: sanitizeDate(record.date),
      logger: sanitizeNonEmpty(record.logger, 80, 'User'),
      note: sanitizeString(record.note, 200),
      recurringRuleId: sanitizeString(record.recurringRuleId || '', 128),
      createdAtClient: sanitizeNonEmpty(record.createdAt, 40, new Date().toISOString()),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudUpdateExpense(record: ExpenseRecord): Promise<void> {
  const safeId = sanitizeId(record.id, 'exp');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses/${safeId}`;
  try {
    await updateDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', safeId), {
      amount: Math.min(100_000_000, Math.max(0.01, Math.round(record.amount * 100) / 100)),
      category: sanitizeNonEmpty(record.category, 40, 'Other'),
      subCategory: sanitizeNonEmpty(record.subCategory, 60, 'General'),
      home: sanitizeNonEmpty(record.home, 40, 'Own Home'),
      paymentMode: sanitizePaymentMode(record.paymentMode),
      date: sanitizeDate(record.date),
      note: sanitizeString(record.note, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudDeleteExpense(
  expenseId: string,
  pendingRequestIdsToApprove: string[],
  resolvedBy: string
): Promise<void> {
  const safeId = sanitizeId(expenseId, 'exp');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', safeId));
    const resolvedIso = new Date().toISOString();
    for (const reqId of pendingRequestIdsToApprove) {
      batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests', sanitizeId(reqId, 'req')), {
        status: 'approved',
        resolvedAt: resolvedIso,
        resolvedBy: sanitizeNonEmpty(resolvedBy, 80, 'Admin'),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cloudCreateDeleteRequest(
  req: DeleteRequest,
  requestedByUid: string,
  memberUids: string[]
): Promise<void> {
  const safeId = sanitizeId(req.id, 'delreq');
  const safeExpId = sanitizeId(req.expenseId, 'exp');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/deleteRequests/${safeId}`;
  try {
    await setDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests', safeId), {
      id: safeId,
      ledgerId: PRIMARY_LEDGER_ID,
      expenseId: safeExpId,
      expenseSnapshot: buildExpenseSnapshotPayload({
        ...req.expenseSnapshot,
        id: safeExpId,
      }),
      requestedByUid,
      requestedBy: sanitizeNonEmpty(req.requestedBy, 80, 'Contributor'),
      requestedByRole: req.requestedByRole === 'admin' ? 'admin' : 'contributor',
      reason: sanitizeString(req.reason, 200),
      requestedAtClient: sanitizeNonEmpty(req.requestedAt, 40, new Date().toISOString()),
      status: 'pending',
      resolvedAt: '',
      resolvedBy: '',
      memberUids: sanitizeMemberUids(memberUids, requestedByUid),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudResolveDeleteRequest(
  requestId: string,
  status: 'approved' | 'rejected',
  resolvedBy: string,
  expenseIdToDelete?: string
): Promise<void> {
  const safeReqId = sanitizeId(requestId, 'delreq');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/deleteRequests/${safeReqId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests', safeReqId), {
      status,
      resolvedAt: new Date().toISOString(),
      resolvedBy: sanitizeNonEmpty(resolvedBy, 80, 'Admin'),
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved' && expenseIdToDelete) {
      batch.delete(
        doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', sanitizeId(expenseIdToDelete, 'exp'))
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudCreateActivityLog(
  log: ActivityLogEntry,
  actorUid: string,
  memberUids: string[]
): Promise<void> {
  const safeId = sanitizeId(log.id, 'log');
  const path = `ledgers/${PRIMARY_LEDGER_ID}/activityLogs/${safeId}`;
  try {
    await setDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'activityLogs', safeId), {
      id: safeId,
      ledgerId: PRIMARY_LEDGER_ID,
      actorUid,
      action: sanitizeNonEmpty(log.action, 60, 'settings_updated'),
      title: sanitizeNonEmpty(log.title, 160, 'Action logged'),
      details: sanitizeString(log.details, 400),
      actor: sanitizeNonEmpty(log.actor, 80, 'User'),
      role: log.role === 'contributor' ? 'contributor' : 'admin',
      timestampClient: sanitizeNonEmpty(log.timestamp, 40, new Date().toISOString()),
      memberUids: sanitizeMemberUids(memberUids, actorUid),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cloudUpdateLedgerConfig(
  updates: Partial<{
    homes: HomeConfig[];
    cycleStartDate: string;
    cycleEndDate: string;
    budgetAlertThreshold: number;
    recurringExpenses: RecurringExpenseRule[];
    customCategories: string[];
    customSubCategories: CustomSubCategoryMap;
    googleSheetId: string;
    googleSheetUrl: string;
    googleSheetTitle: string;
    lastSheetBackupAt: string;
  }>
): Promise<void> {
  const path = `ledgers/${PRIMARY_LEDGER_ID}`;
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.homes) payload.homes = sanitizeHomes(updates.homes);
  if (updates.cycleStartDate) payload.cycleStartDate = sanitizeDate(updates.cycleStartDate);
  if (updates.cycleEndDate) payload.cycleEndDate = sanitizeDate(updates.cycleEndDate);
  if (typeof updates.budgetAlertThreshold === 'number') {
    payload.budgetAlertThreshold = Math.min(
      100,
      Math.max(50, Math.round(updates.budgetAlertThreshold))
    );
  }
  if (updates.recurringExpenses) {
    payload.recurringExpenses = sanitizeRecurring(updates.recurringExpenses);
  }
  if (updates.customCategories) {
    payload.customCategories = sanitizeCustomCategories(updates.customCategories);
  }
  if (updates.customSubCategories) {
    payload.customSubCategories = sanitizeCustomSubMap(updates.customSubCategories);
  }
  if (typeof updates.googleSheetId === 'string') {
    payload.googleSheetId = sanitizeString(updates.googleSheetId, 128);
  }
  if (typeof updates.googleSheetUrl === 'string') {
    payload.googleSheetUrl = sanitizeString(updates.googleSheetUrl, 300);
  }
  if (typeof updates.googleSheetTitle === 'string') {
    payload.googleSheetTitle = sanitizeString(updates.googleSheetTitle, 120);
  }
  if (typeof updates.lastSheetBackupAt === 'string') {
    payload.lastSheetBackupAt = sanitizeString(updates.lastSheetBackupAt, 40);
  }

  try {
    await updateDoc(doc(db, 'ledgers', PRIMARY_LEDGER_ID), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudBatchRenameExpenseHomes(
  expensesToUpdate: Array<{ id: string; nextHome: string }>
): Promise<void> {
  if (expensesToUpdate.length === 0) return;
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses`;
  try {
    for (let i = 0; i < expensesToUpdate.length; i += 400) {
      const chunk = expensesToUpdate.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', sanitizeId(item.id, 'exp')), {
          home: sanitizeNonEmpty(item.nextHome, 40, 'Own Home'),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudBatchRenameExpenseCategories(
  expensesToUpdate: Array<{ id: string; nextCategory: string; nextSubCategory: string }>
): Promise<void> {
  if (expensesToUpdate.length === 0) return;
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses`;
  try {
    for (let i = 0; i < expensesToUpdate.length; i += 400) {
      const chunk = expensesToUpdate.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', sanitizeId(item.id, 'exp')), {
          category: sanitizeNonEmpty(item.nextCategory, 40, 'Other'),
          subCategory: sanitizeNonEmpty(item.nextSubCategory, 60, 'General'),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin Member Management & Contributor Invitations
// ---------------------------------------------------------------------------
export async function cloudInviteContributor(emailRaw: string, invitedByUid: string): Promise<string> {
  const invitedEmail = emailRaw.trim().toLowerCase();
  if (!invitedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
    throw new Error('Please enter a valid Google email address.');
  }
  if (invitedEmail === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('This email is already the Admin account.');
  }

  const inviteId = createInviteIdForEmail(invitedEmail);
  const path = `invites/${inviteId}`;
  const ref = doc(db, 'invites', inviteId);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: inviteId,
        ledgerId: PRIMARY_LEDGER_ID,
        invitedEmail,
        role: 'contributor',
        status: 'pending',
        invitedByUid,
        acceptedByUid: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        status: 'pending',
        acceptedByUid: '',
        updatedAt: serverTimestamp(),
      });
    }
    return inviteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cloudRevokeInvite(inviteId: string): Promise<void> {
  const safeId = sanitizeId(inviteId, 'inv');
  const path = `invites/${safeId}`;
  try {
    await updateDoc(doc(db, 'invites', safeId), {
      status: 'revoked',
      acceptedByUid: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cloudRemoveContributorMember(
  targetUid: string,
  currentMemberUids: string[],
  relatedInviteId?: string
): Promise<string[]> {
  const nextMemberUids = currentMemberUids.filter((u) => u !== targetUid);
  if (nextMemberUids.length === 0) {
    throw new Error('Cannot remove the last member of the ledger.');
  }
  const path = `ledgers/${PRIMARY_LEDGER_ID}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID), {
      memberUids: nextMemberUids,
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'members', targetUid));
    if (relatedInviteId) {
      batch.update(doc(db, 'invites', sanitizeId(relatedInviteId, 'inv')), {
        status: 'revoked',
        acceptedByUid: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return nextMemberUids;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Ensures every expense, delete request, and activity log has the latest memberUids list
 * so newly joined Contributors see full history and removed Contributors immediately lose list access.
 */
export async function cloudSyncMemberUidsAcrossCollections(
  canonicalMemberUids: string[],
  expenseMemberMap: Map<string, string[]>,
  deleteReqMemberMap: Map<string, string[]>,
  logMemberMap: Map<string, string[]>
): Promise<void> {
  const canonicalKey = [...canonicalMemberUids].sort().join(',');
  const pendingOps: Array<{ col: 'expenses' | 'deleteRequests' | 'activityLogs'; id: string }> = [];

  for (const [id, uids] of expenseMemberMap.entries()) {
    if ([...uids].sort().join(',') !== canonicalKey) {
      pendingOps.push({ col: 'expenses', id });
    }
  }
  for (const [id, uids] of deleteReqMemberMap.entries()) {
    if ([...uids].sort().join(',') !== canonicalKey) {
      pendingOps.push({ col: 'deleteRequests', id });
    }
  }
  for (const [id, uids] of logMemberMap.entries()) {
    if ([...uids].sort().join(',') !== canonicalKey) {
      pendingOps.push({ col: 'activityLogs', id });
    }
  }

  if (pendingOps.length === 0) return;

  try {
    for (let i = 0; i < pendingOps.length; i += 400) {
      const chunk = pendingOps.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, 'ledgers', PRIMARY_LEDGER_ID, op.col, op.id);
        if (op.col === 'activityLogs') {
          batch.update(ref, { memberUids: canonicalMemberUids });
        } else {
          batch.update(ref, {
            memberUids: canonicalMemberUids,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `ledgers/${PRIMARY_LEDGER_ID}`);
  }
}

export async function cloudClearAllExpenses(
  expenseIds: string[],
  pendingRequestIds: string[],
  resolvedBy: string
): Promise<void> {
  const path = `ledgers/${PRIMARY_LEDGER_ID}/expenses`;
  try {
    const resolvedIso = new Date().toISOString();
    const ops: Array<() => void> = [];
    let batch = writeBatch(db);
    let count = 0;

    const flush = async () => {
      if (count > 0) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    };

    for (const id of expenseIds) {
      batch.delete(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', sanitizeId(id, 'exp')));
      count++;
      if (count >= 400) await flush();
    }
    for (const reqId of pendingRequestIds) {
      batch.update(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'deleteRequests', sanitizeId(reqId, 'req')), {
        status: 'approved',
        resolvedAt: resolvedIso,
        resolvedBy: sanitizeNonEmpty(resolvedBy, 80, 'Admin'),
        updatedAt: serverTimestamp(),
      });
      count++;
      if (count >= 400) await flush();
    }
    await flush();
    void ops;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cloudRestoreFromBackup(
  backup: LedgerBackupPayload,
  adminUid: string,
  memberUids: string[],
  existingExpenseIds: string[]
): Promise<void> {
  const cleanMemberUids = sanitizeMemberUids(memberUids, adminUid);

  // 1. Update ledger settings/config
  await cloudUpdateLedgerConfig({
    homes: backup.settings.homes,
    cycleStartDate: backup.settings.cycleStartDate,
    cycleEndDate: backup.settings.cycleEndDate,
    budgetAlertThreshold: backup.settings.budgetAlertThreshold,
    recurringExpenses: backup.settings.recurringExpenses || [],
    customCategories: backup.customCategories || [],
    customSubCategories: backup.customSubCategories || {},
    googleSheetId: backup.settings.googleSheetId || '',
    googleSheetUrl: backup.settings.googleSheetUrl || '',
    googleSheetTitle: backup.settings.googleSheetTitle || '',
    lastSheetBackupAt: backup.settings.lastSheetBackupAt || '',
  });

  // 2. Replace expenses
  const backupIds = new Set(backup.expenses.map((e) => sanitizeId(e.id, 'exp')));
  const idsToDelete = existingExpenseIds.filter((id) => !backupIds.has(id));

  try {
    let batch = writeBatch(db);
    let count = 0;
    const flush = async () => {
      if (count > 0) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    };

    for (const delId of idsToDelete) {
      batch.delete(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', delId));
      count++;
      if (count >= 400) await flush();
    }

    for (const exp of backup.expenses) {
      if (!exp || exp.amount <= 0) continue;
      const safeId = sanitizeId(exp.id, 'exp');
      batch.set(doc(db, 'ledgers', PRIMARY_LEDGER_ID, 'expenses', safeId), {
        id: safeId,
        ledgerId: PRIMARY_LEDGER_ID,
        authorUid: adminUid,
        memberUids: cleanMemberUids,
        amount: Math.min(100_000_000, Math.max(0.01, Math.round(exp.amount * 100) / 100)),
        category: sanitizeNonEmpty(exp.category, 40, 'Other'),
        subCategory: sanitizeNonEmpty(exp.subCategory, 60, 'General'),
        home: sanitizeNonEmpty(exp.home, 40, 'Own Home'),
        paymentMode: sanitizePaymentMode(exp.paymentMode),
        date: sanitizeDate(exp.date),
        logger: sanitizeNonEmpty(exp.logger, 80, 'User'),
        note: sanitizeString(exp.note, 200),
        recurringRuleId: sanitizeString(exp.recurringRuleId || '', 128),
        createdAtClient: sanitizeNonEmpty(exp.createdAt, 40, new Date().toISOString()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
      if (count >= 400) await flush();
    }

    await flush();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ledgers/${PRIMARY_LEDGER_ID}/expenses`);
  }

  // Delete unused helper if not needed
  void deleteDoc;
}
