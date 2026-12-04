export type Household = string;

export interface HomeConfig {
  id: string;
  name: string;
  monthlyBudget: number;
}

export type LoggerName = string;

export type ExpenseCategory = string;

export type PaymentMode = 'UPI' | 'Cash' | 'Credit Card' | 'Debit / Bank';

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

export type AppModule = 'entry' | 'ledger' | 'investments' | 'debts';

export type ThemeMode = 'light' | 'dark';

export type UserRole = 'admin' | 'contributor';

export type InvestmentAction =
  | 'Buy / Lump Sum'
  | 'SIP Installment'
  | 'Redeem / Withdraw'
  | 'Update Value';

export type InvestmentAssetClass =
  | 'Mutual Fund (Index/Equity)'
  | 'Indian Stocks'
  | 'Fixed Deposit (FD)'
  | 'Recurring Deposit (RD)'
  | 'PPF / EPF / NPS'
  | 'Gold / SGB'
  | 'Other';

export const INVESTMENT_ACTIONS: InvestmentAction[] = [
  'Buy / Lump Sum',
  'SIP Installment',
  'Redeem / Withdraw',
  'Update Value',
];

export const INVESTMENT_ASSET_CLASSES: InvestmentAssetClass[] = [
  'Mutual Fund (Index/Equity)',
  'Indian Stocks',
  'Fixed Deposit (FD)',
  'Recurring Deposit (RD)',
  'PPF / EPF / NPS',
  'Gold / SGB',
  'Other',
];

export const INVESTMENT_INVESTORS: string[] = [
  'Prabhushankar MS',
  'Sivagamasundari',
  'M K Sreedharan',
  'Nagalakshmi',
];

export interface InvestmentRecord {
  id: string; // UUID Entry ID
  date: string; // YYYY-MM-DD (exported as DD-MM-YYYY)
  time: string; // HH-MM-SS AM/PM
  home: Household;
  investor: string;
  action: InvestmentAction;
  assetClass: InvestmentAssetClass;
  schemeName: string;
  folioPlatform: string;
  amount: number;
  sipDay?: number; // 1–31 when Monthly SIP
  maturityDate?: string; // YYYY-MM-DD (exported as DD-MM-YYYY)
  interestRate?: number; // % p.a.
  loggedBy: string;
  note: string;
  source: 'Manual' | 'SIP Auto' | 'Sheet Sync';
  createdAt: string; // ISO timestamp
}

export type DebtType =
  | 'Home Loan'
  | 'Vehicle Loan'
  | 'Personal Loan'
  | 'Credit Card EMI'
  | 'Gold Loan'
  | 'Informal / Hand Loan';

export type DebtStatus = 'Active' | 'Closed';

export type DebtPaymentType =
  | 'Regular EMI'
  | 'Extra Prepayment (Principal)'
  | 'Part-Settlement'
  | 'Full Closure';

export const DEBT_TYPES: DebtType[] = [
  'Home Loan',
  'Vehicle Loan',
  'Personal Loan',
  'Credit Card EMI',
  'Gold Loan',
  'Informal / Hand Loan',
];

export const DEBT_BORROWERS: string[] = [
  'Prabhushankar MS',
  'Sivagamasundari',
  'Joint',
];

export const DEBT_PAYMENT_TYPES: DebtPaymentType[] = [
  'Regular EMI',
  'Extra Prepayment (Principal)',
  'Part-Settlement',
  'Full Closure',
];

export interface DebtRecord {
  id: string; // UUID Loan ID
  loanName: string;
  debtType: DebtType;
  lender: string;
  home: Household;
  borrower: string;
  originalPrincipal: number;
  currentOutstanding: number;
  interestRate: number; // allows 0 for interest-free hand loans
  monthlyEmi: number;
  emiDay: number; // 1–31
  startDate: string; // YYYY-MM-DD (exported as DD-MM-YYYY)
  tenureMonths: number;
  status: DebtStatus;
  note: string;
  createdAt: string; // ISO timestamp
}

export interface DebtPaymentRecord {
  id: string; // UUID Entry ID
  date: string; // YYYY-MM-DD (exported as DD-MM-YYYY)
  time: string; // HH-MM-SS AM/PM
  loanId: string;
  loanName: string;
  home: Household;
  paymentType: DebtPaymentType;
  totalPaid: number;
  principalComponent: number;
  interestComponent: number;
  countAsExpense: boolean;
  linkedExpenseId?: string;
  loggedBy: string;
  note: string;
  source: 'Manual' | 'Sheet Sync';
  createdAt: string; // ISO timestamp
}

export interface ExpenseRecord {
  id: string;
  amount: number;
  category: ExpenseCategory;
  subCategory: string;
  home: Household;
  paymentMode: PaymentMode;
  date: string; // YYYY-MM-DD (local date)
  logger: LoggerName;
  authorUid?: string;
  note: string;
  createdAt: string; // ISO timestamp
  recurringRuleId?: string;
}

export interface RecurringExpenseRule {
  id: string;
  title: string;
  amount: number;
  category: ExpenseCategory;
  subCategory: string;
  home: Household;
  paymentMode: PaymentMode;
  dayOfMonth: number; // 1–31 (clamped to month end for shorter months)
  note: string;
  enabled: boolean;
  lastGeneratedMonth?: string; // YYYY-MM
  createdAt: string;
}

export interface DeleteRequest {
  id: string;
  expenseId: string;
  expenseSnapshot: ExpenseRecord;
  requestedBy: string;
  requestedByRole: UserRole;
  reason: string;
  requestedAt: string; // ISO timestamp
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: string;
  resolvedBy?: string;
}

export type ActivityActionType =
  | 'expense_created'
  | 'expense_updated'
  | 'expense_deleted'
  | 'expense_restored'
  | 'recurring_auto_logged'
  | 'delete_requested'
  | 'delete_approved'
  | 'delete_rejected'
  | 'settings_updated'
  | 'theme_changed'
  | 'role_switched'
  | 'home_added'
  | 'home_renamed'
  | 'home_removed'
  | 'budget_changed'
  | 'alert_limit_changed'
  | 'cycle_dates_changed'
  | 'haptics_toggled'
  | 'recurring_added'
  | 'recurring_updated'
  | 'recurring_toggled'
  | 'recurring_deleted'
  | 'custom_category_added'
  | 'category_updated'
  | 'category_deleted'
  | 'custom_subcategory_added'
  | 'subcategory_updated'
  | 'subcategory_deleted'
  | 'home_switched'
  | 'module_switched'
  | 'filter_changed'
  | 'csv_exported'
  | 'json_backed_up'
  | 'json_restored'
  | 'ledger_cleared'
  | 'sheet_linked'
  | 'sheet_backed_up'
  | 'sheet_restored'
  | 'google_signed_in'
  | 'google_signed_out'
  | 'member_invited'
  | 'invite_revoked'
  | 'member_removed'
  | 'member_joined'
  | 'investment_created'
  | 'investment_deleted'
  | 'debt_created'
  | 'debt_updated'
  | 'debt_deleted'
  | 'debt_payment_logged';

export const ADMIN_ONLY_ACTIVITY_ACTIONS: ReadonlySet<ActivityActionType> = new Set<ActivityActionType>([
  'investment_created',
  'investment_deleted',
  'debt_created',
  'debt_updated',
  'debt_deleted',
  'debt_payment_logged',
]);

export interface ActivityLogEntry {
  id: string;
  timestamp: string; // ISO timestamp
  action: ActivityActionType;
  title: string;
  details: string;
  actor: string;
  role: UserRole;
}

export interface AppSettings {
  activeLogger: LoggerName;
  activeRole: UserRole;
  homes: HomeConfig[];
  cycleStartDate: string; // YYYY-MM-DD (defaults to Day 1 of month)
  cycleEndDate: string; // YYYY-MM-DD
  hapticsEnabled: boolean;
  theme: ThemeMode;
  budgetAlertThreshold: number; // Percentage (50–100) at which budget alert triggers
  recurringExpenses: RecurringExpenseRule[];
  googleSheetId: string;
  googleSheetUrl: string;
  googleSheetTitle: string;
  lastSheetBackupAt: string;
}

export interface WizardDraft {
  rawAmount: string;
  category: ExpenseCategory | null;
  subCategory: string;
  home: Household;
  paymentMode: PaymentMode;
  date: string; // YYYY-MM-DD
  note: string;
  isRecurring: boolean;
  recurringDayOfMonth: number;
  recurringTitle: string;
}

export const DEFAULT_HOMES: HomeConfig[] = [
  { id: 'own-home', name: 'Own Home', monthlyBudget: 25000 },
  { id: 'parents-home', name: "Parents' Home", monthlyBudget: 15000 },
];

export const CATEGORIES: ExpenseCategory[] = [
  'Groceries',
  'Tiffin/Dining',
  'Utilities',
  'Fuel/Commute',
  'Medical',
  'Household/Maintenance',
  'Other',
];

export const SUB_CATEGORIES: Record<string, string[]> = {
  Groceries: [
    'Vegetables & Fruits',
    'Milk & Dairy',
    'Provisions & Staples',
    'Rice, Flour & Dal',
    'Snacks & Bakery',
    'Eggs, Meat & Fish',
    'Spices & Dry Fruits',
  ],
  'Tiffin/Dining': [
    'Morning Tiffin',
    'Filter Coffee & Tea',
    'Lunch / Meals',
    'Dinner Out',
    'Online Food Delivery',
    'Sweets & Savouries',
  ],
  Utilities: [
    'Electricity (EB)',
    'Can Water / Water Bill',
    'Cooking Gas (LPG)',
    'Broadband / Wi-Fi',
    'Mobile Recharge',
    'DTH & Subscriptions',
  ],
  'Fuel/Commute': [
    'Petrol / Diesel',
    'Auto / Cab',
    'Metro / Bus / Train',
    'Parking & FASTag Toll',
    'Vehicle Service',
  ],
  Medical: [
    'Pharmacy / Medicines',
    'Doctor Consultation',
    'Lab Tests & Scans',
    'Dental / Eye Care',
    'Health Supplements',
  ],
  'Household/Maintenance': [
    'House Rent',
    'Maid / Cook Salary',
    'Plumbing & Electrical',
    'Cleaning Supplies',
    'Appliance Repair',
    'Society Maintenance',
    'Home Essentials',
  ],
  Other: [
    'Gifts & Festivals',
    'Temple / Donation',
    'Clothing & Personal',
    'Books & Stationery',
    'Miscellaneous',
  ],
};

export const PAYMENT_MODES: Array<{
  id: PaymentMode;
  label: string;
  hint: string;
}> = [
  { id: 'UPI', label: 'UPI', hint: 'GPay, PhonePe, Paytm' },
  { id: 'Cash', label: 'Cash', hint: 'Wallet or petty cash' },
  { id: 'Credit Card', label: 'Credit Card', hint: 'Card swipe or tap' },
  { id: 'Debit / Bank', label: 'Debit / Bank', hint: 'IMPS, NEFT or debit' },
];
