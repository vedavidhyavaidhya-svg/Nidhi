import type {
  AppModule,
  DebtPaymentType,
  DebtStatus,
  DebtType,
  InvestmentAction,
  InvestmentAssetClass,
  WizardDraft,
  WizardStep,
} from '../types/expense';

const SESSION_STATE_KEY = 'nidhi_session_state_v1';
const INVESTMENT_DRAFT_KEY = 'nidhi_draft_investment_v1';
const ADD_LOAN_DRAFT_KEY = 'nidhi_draft_loan_v1';
const DEBT_PAYMENT_DRAFT_KEY = 'nidhi_draft_debt_payment_v1';

export interface PersistedAppSessionState {
  activeModule?: AppModule;
  entryStep?: WizardStep;
  entryDraft?: WizardDraft;
  investmentsWizardOpen?: boolean;
  debtsLoanModalOpen?: boolean;
  debtsEditingLoanId?: string | null;
  debtsPaymentModal?: {
    open: boolean;
    loanId?: string;
    paymentType?: DebtPaymentType;
  };
  lastActiveAt?: number;
}

export interface PersistedInvestmentDraft {
  step: 1 | 2 | 3 | 4;
  assetClass: InvestmentAssetClass;
  schemeName: string;
  folioPlatform: string;
  home: string;
  investor: string;
  scheduleMode: 'one-time' | 'sip';
  sipDay: number;
  maturityDate: string;
  interestRate: string;
  rawAmount: string;
  action: InvestmentAction;
  mfPlan: 'Direct Growth' | 'Regular';
  stockQuantity: string;
  stockPricePerShare: string;
  fdPayoutType: 'Cumulative' | 'Monthly' | 'Quarterly';
  retirementSubType: 'PPF' | 'EPF' | 'NPS';
  lockInMaturityYear: string;
  goldSubType: 'SGB' | 'Digital Gold' | 'Physical Gold';
  goldWeightGrams: string;
  date: string;
  time12h: string;
  note: string;
  updatedAt: number;
}

export interface PersistedAddLoanDraft {
  editingLoanId: string | null;
  debtType: DebtType;
  loanName: string;
  lender: string;
  home: string;
  borrower: string;
  originalPrincipal: string;
  currentOutstanding: string;
  outstandingTouched: boolean;
  interestRate: string;
  monthlyEmi: string;
  emiDay: number;
  startDate: string;
  tenureMonths: string;
  status: DebtStatus;
  rateType: 'Floating' | 'Fixed';
  vehicleInfo: string;
  purpose: string;
  noCostEmi: boolean;
  merchantItem: string;
  jewelWeightGrams: string;
  goldRepaymentMode: 'Monthly Interest' | 'Bullet at Maturity';
  goldMaturityDate: string;
  handRepaymentType: 'Flexible / Random Amount' | 'Step-Up EMI' | 'Fixed Monthly';
  stepUpValue: string;
  stepUpMode: 'INR' | 'PERCENT';
  stepUpFrequency: 'Quarterly' | 'Every 6 Months' | 'Yearly';
  note: string;
  updatedAt: number;
}

export interface PersistedDebtPaymentDraft {
  step: 1 | 2 | 3;
  selectedLoanId: string;
  paymentType: DebtPaymentType;
  rawAmount: string;
  splitOpen: boolean;
  manualSplit: boolean;
  principalInput: string;
  interestInput: string;
  countAsExpense: boolean;
  date: string;
  time12h: string;
  note: string;
  updatedAt: number;
}

const DRAFT_MAX_AGE_MS = 1000 * 60 * 60 * 24; // 24 hours

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function loadAppSessionState(): PersistedAppSessionState {
  return safeReadJson<PersistedAppSessionState>(SESSION_STATE_KEY) || {};
}

export function patchAppSessionState(patch: Partial<PersistedAppSessionState>): void {
  const current = loadAppSessionState();
  safeWriteJson(SESSION_STATE_KEY, {
    ...current,
    ...patch,
  });
}

export function recordAppActiveNow(): void {
  patchAppSessionState({ lastActiveAt: Date.now() });
}

export function clearAppActiveTimestamp(): void {
  patchAppSessionState({ lastActiveAt: 0 });
}

export function loadInvestmentWizardDraft(): PersistedInvestmentDraft | null {
  const data = safeReadJson<PersistedInvestmentDraft>(INVESTMENT_DRAFT_KEY);
  if (!data || Date.now() - (data.updatedAt || 0) > DRAFT_MAX_AGE_MS) return null;
  return data;
}

export function saveInvestmentWizardDraft(draft: Omit<PersistedInvestmentDraft, 'updatedAt'>): void {
  safeWriteJson(INVESTMENT_DRAFT_KEY, { ...draft, updatedAt: Date.now() });
}

export function clearInvestmentWizardDraft(): void {
  safeRemove(INVESTMENT_DRAFT_KEY);
}

export function loadAddLoanDraft(): PersistedAddLoanDraft | null {
  const data = safeReadJson<PersistedAddLoanDraft>(ADD_LOAN_DRAFT_KEY);
  if (!data || Date.now() - (data.updatedAt || 0) > DRAFT_MAX_AGE_MS) return null;
  return data;
}

export function saveAddLoanDraft(draft: Omit<PersistedAddLoanDraft, 'updatedAt'>): void {
  safeWriteJson(ADD_LOAN_DRAFT_KEY, { ...draft, updatedAt: Date.now() });
}

export function clearAddLoanDraft(): void {
  safeRemove(ADD_LOAN_DRAFT_KEY);
}

export function loadDebtPaymentDraft(): PersistedDebtPaymentDraft | null {
  const data = safeReadJson<PersistedDebtPaymentDraft>(DEBT_PAYMENT_DRAFT_KEY);
  if (!data || Date.now() - (data.updatedAt || 0) > DRAFT_MAX_AGE_MS) return null;
  return data;
}

export function saveDebtPaymentDraft(draft: Omit<PersistedDebtPaymentDraft, 'updatedAt'>): void {
  safeWriteJson(DEBT_PAYMENT_DRAFT_KEY, { ...draft, updatedAt: Date.now() });
}

export function clearDebtPaymentDraft(): void {
  safeRemove(DEBT_PAYMENT_DRAFT_KEY);
}

export function clearAllAdminSessionDrafts(): void {
  clearInvestmentWizardDraft();
  clearAddLoanDraft();
  clearDebtPaymentDraft();
  const current = loadAppSessionState();
  const nextModule =
    current.activeModule === 'investments' || current.activeModule === 'debts'
      ? 'ledger'
      : current.activeModule;
  patchAppSessionState({
    activeModule: nextModule,
    investmentsWizardOpen: false,
    debtsLoanModalOpen: false,
    debtsEditingLoanId: null,
    debtsPaymentModal: { open: false },
  });
}

export function clearAllSessionDrafts(): void {
  safeRemove(SESSION_STATE_KEY);
  clearInvestmentWizardDraft();
  clearAddLoanDraft();
  clearDebtPaymentDraft();
}
