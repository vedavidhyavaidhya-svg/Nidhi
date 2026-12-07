import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Landmark, Sparkles, TrendingUp, X } from 'lucide-react';
import {
  DEBT_BORROWERS,
  DEBT_TYPES,
  type DebtRecord,
  type DebtStatus,
  type DebtType,
  type HomeConfig,
} from '../types/expense';
import { useBackHandler } from '../utils/backNavigation';
import {
  claimSaveSubmission,
  completeSaveSubmission,
  findDuplicateLoans,
  normalizeText,
} from '../utils/duplicateGuard';
import { formatDateDDMMYYYY, formatINR, getLocalDateString } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import { createUuid } from '../utils/portfolioMath';
import {
  clearAddLoanDraft,
  loadAddLoanDraft,
  saveAddLoanDraft,
} from '../utils/sessionDrafts';
import { DuplicateWarningBanner } from './DuplicateWarningBanner';

interface AddLoanModalProps {
  homes: HomeConfig[];
  existingDebts?: DebtRecord[];
  editingLoan?: DebtRecord | null;
  onClose: () => void;
  onSave: (loan: DebtRecord, isEdit: boolean) => Promise<void> | void;
}

type HomeRateType = 'Floating' | 'Fixed';
type GoldRepaymentMode = 'Monthly Interest' | 'Bullet at Maturity';
type HandLoanRepaymentType = 'Flexible / Random Amount' | 'Step-Up EMI' | 'Fixed Monthly';
type StepUpMode = 'INR' | 'PERCENT';
type StepUpFrequency = 'Quarterly' | 'Every 6 Months' | 'Yearly';

interface ParsedDebtNoteMeta {
  rateType: HomeRateType;
  vehicleInfo: string;
  purpose: string;
  noCostEmi: boolean;
  merchantItem: string;
  jewelWeightGrams: string;
  goldRepaymentMode: GoldRepaymentMode;
  goldMaturityDate: string;
  handRepaymentType: HandLoanRepaymentType;
  stepUpValue: string;
  stepUpMode: StepUpMode;
  stepUpFrequency: StepUpFrequency;
  freeNote: string;
}

function ddmmyyyyToIso(raw: string): string {
  const m = raw.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return raw.trim();
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Automatically derives standard Indian credit card revolving APR from issuer terms
 * (or 0% when No-Cost EMI is enabled).
 */
function resolveCreditCardAutoRate(
  issuer: string,
  noCostEmi: boolean
): { annualRate: number; monthlyRate: number; termsLabel: string } {
  if (noCostEmi) {
    return {
      annualRate: 0,
      monthlyRate: 0,
      termsLabel: 'No-Cost EMI (0% interest)',
    };
  }
  const lower = issuer.toLowerCase();
  if (lower.includes('hdfc')) {
    return { annualRate: 43.2, monthlyRate: 3.6, termsLabel: 'HDFC Card terms (3.6%/mo)' };
  }
  if (lower.includes('axis')) {
    return { annualRate: 43.2, monthlyRate: 3.6, termsLabel: 'Axis Card terms (3.6%/mo)' };
  }
  if (lower.includes('icici')) {
    return { annualRate: 42.0, monthlyRate: 3.5, termsLabel: 'ICICI Card terms (3.5%/mo)' };
  }
  if (lower.includes('sbi')) {
    return { annualRate: 42.0, monthlyRate: 3.5, termsLabel: 'SBI Card terms (3.5%/mo)' };
  }
  if (lower.includes('idfc')) {
    return { annualRate: 42.0, monthlyRate: 3.5, termsLabel: 'IDFC FIRST terms (3.5%/mo)' };
  }
  if (lower.includes('kotak')) {
    return { annualRate: 42.0, monthlyRate: 3.5, termsLabel: 'Kotak Card terms (3.5%/mo)' };
  }
  if (lower.includes('amex') || lower.includes('american express')) {
    return { annualRate: 42.0, monthlyRate: 3.5, termsLabel: 'Amex Card terms (3.5%/mo)' };
  }
  return {
    annualRate: 42.0,
    monthlyRate: 3.5,
    termsLabel: 'Standard Credit Card APR (3.5%/mo)',
  };
}

function parseDebtNoteMeta(loan?: DebtRecord | null): ParsedDebtNoteMeta {
  const defaults: ParsedDebtNoteMeta = {
    rateType: 'Floating',
    vehicleInfo: '',
    purpose: '',
    noCostEmi: loan ? loan.debtType === 'Credit Card EMI' && loan.interestRate === 0 : false,
    merchantItem: '',
    jewelWeightGrams: '',
    goldRepaymentMode:
      loan && loan.debtType === 'Gold Loan' && loan.monthlyEmi <= 0
        ? 'Bullet at Maturity'
        : 'Monthly Interest',
    goldMaturityDate: '',
    handRepaymentType:
      loan && loan.debtType === 'Informal / Hand Loan' && loan.monthlyEmi > 0
        ? 'Fixed Monthly'
        : 'Flexible / Random Amount',
    stepUpValue: '',
    stepUpMode: 'INR',
    stepUpFrequency: 'Yearly',
    freeNote: '',
  };

  if (!loan?.note) return defaults;

  const segments = loan.note
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  const leftover: string[] = [];

  for (const seg of segments) {
    if (seg.startsWith('Rate Type:')) {
      const val = seg.slice('Rate Type:'.length).trim();
      if (val === 'Fixed' || val === 'Floating') defaults.rateType = val;
    } else if (seg.startsWith('Vehicle:')) {
      defaults.vehicleInfo = seg.slice('Vehicle:'.length).trim();
    } else if (seg.startsWith('Purpose:')) {
      defaults.purpose = seg.slice('Purpose:'.length).trim();
    } else if (seg === 'No-Cost EMI (0%)') {
      defaults.noCostEmi = true;
    } else if (seg.startsWith('Merchant/Item:')) {
      defaults.merchantItem = seg.slice('Merchant/Item:'.length).trim();
    } else if (seg.startsWith('Available Limit:') || seg.startsWith('Statement Date:')) {
      // Auto-derived metadata; ignore so it doesn't duplicate on edit
    } else if (seg.startsWith('Jewel Weight:')) {
      defaults.jewelWeightGrams = seg.slice('Jewel Weight:'.length).replace(/g$/i, '').trim();
    } else if (seg.startsWith('Repayment:')) {
      const val = seg.slice('Repayment:'.length).trim();
      if (val === 'Bullet at Maturity' || val === 'Monthly Interest') {
        defaults.goldRepaymentMode = val;
      } else if (val === 'Flexible / Random Amount' || val === 'Flexible / Lump Sum') {
        defaults.handRepaymentType = 'Flexible / Random Amount';
      } else if (val === 'Step-Up EMI') {
        defaults.handRepaymentType = 'Step-Up EMI';
      } else if (val === 'Fixed Monthly' || val === 'Monthly Installment') {
        defaults.handRepaymentType = 'Fixed Monthly';
      }
    } else if (seg.startsWith('Step-Up:')) {
      const val = seg.slice('Step-Up:'.length).trim();
      if (val.includes('Quarterly')) defaults.stepUpFrequency = 'Quarterly';
      else if (val.includes('Every 6 Months')) defaults.stepUpFrequency = 'Every 6 Months';
      else defaults.stepUpFrequency = 'Yearly';

      const pctMatch = val.match(/\+?(\d+(?:\.\d+)?)%/);
      const inrMatch = val.match(/\+?₹?([\d,]+(?:\.\d+)?)/);
      if (pctMatch) {
        defaults.stepUpMode = 'PERCENT';
        defaults.stepUpValue = pctMatch[1];
      } else if (inrMatch) {
        defaults.stepUpMode = 'INR';
        defaults.stepUpValue = inrMatch[1].replace(/,/g, '');
      }
    } else if (seg.startsWith('Maturity:')) {
      defaults.goldMaturityDate = ddmmyyyyToIso(seg.slice('Maturity:'.length).trim());
    } else {
      leftover.push(seg);
    }
  }

  defaults.freeNote = leftover.join(' | ');
  return defaults;
}

const DEBT_TYPE_UI: Record<
  DebtType,
  {
    nameLabel: string;
    namePlaceholder: string;
    lenderLabel: string;
    lenderPlaceholder: string;
    principalLabel: string;
    outstandingLabel: string;
    emiLabel: string;
    emiDayLabel: string;
    tenureLabel: string;
    startDateLabel: string;
    notePlaceholder: string;
  }
> = {
  'Home Loan': {
    nameLabel: 'Loan Name',
    namePlaceholder: 'e.g., SBI Home Loan, Flat Mortgage',
    lenderLabel: 'Lender',
    lenderPlaceholder: 'e.g., SBI, HDFC, LIC HFL',
    principalLabel: 'Original Principal (₹)',
    outstandingLabel: 'Current Outstanding (₹)',
    emiLabel: 'Monthly EMI (₹)',
    emiDayLabel: 'EMI Day',
    tenureLabel: 'Remaining Tenure (Months)',
    startDateLabel: 'Start Date',
    notePlaceholder: 'Loan account no., property ref, remarks...',
  },
  'Vehicle Loan': {
    nameLabel: 'Vehicle Loan Name',
    namePlaceholder: 'e.g., Creta Car Loan, Scooter Loan',
    lenderLabel: 'Lender',
    lenderPlaceholder: 'e.g., HDFC, IDFC FIRST',
    principalLabel: 'Original Principal (₹)',
    outstandingLabel: 'Current Outstanding (₹)',
    emiLabel: 'Monthly EMI (₹)',
    emiDayLabel: 'EMI Day',
    tenureLabel: 'Remaining Tenure (Months)',
    startDateLabel: 'Start Date',
    notePlaceholder: 'Dealer, hypothecation or loan account remarks...',
  },
  'Personal Loan': {
    nameLabel: 'Loan Name',
    namePlaceholder: 'e.g., ICICI Personal Loan, Top-Up Loan',
    lenderLabel: 'Lender',
    lenderPlaceholder: 'e.g., ICICI, Bajaj Finserv, Axis',
    principalLabel: 'Original Principal (₹)',
    outstandingLabel: 'Current Outstanding (₹)',
    emiLabel: 'Monthly EMI (₹)',
    emiDayLabel: 'EMI Day',
    tenureLabel: 'Remaining Tenure (Months)',
    startDateLabel: 'Start Date',
    notePlaceholder: 'Account number, foreclosure terms, remarks...',
  },
  'Credit Card EMI': {
    nameLabel: 'Card / Account Name',
    namePlaceholder: 'e.g., HDFC Millennia Card, Amazon Pay ICICI',
    lenderLabel: 'Card Issuer & Last 4 Digits',
    lenderPlaceholder: 'e.g., HDFC Millennia • 4821',
    principalLabel: 'Total Credit Limit (₹)',
    outstandingLabel: 'Available Credit Limit (₹)',
    emiLabel: 'Monthly EMI (₹)',
    emiDayLabel: 'Billing / EMI Day',
    tenureLabel: 'Remaining Installments',
    startDateLabel: 'Statement Date',
    notePlaceholder: 'Due date reminder, reward tier, remarks...',
  },
  'Gold Loan': {
    nameLabel: 'Gold Loan Name',
    namePlaceholder: 'e.g., SBI Gold Loan, Jewellery Pledge',
    lenderLabel: 'Lender',
    lenderPlaceholder: 'e.g., SBI, Indian Bank, Muthoot',
    principalLabel: 'Sanctioned Principal (₹)',
    outstandingLabel: 'Current Outstanding (₹)',
    emiLabel: 'Monthly Interest / EMI (₹)',
    emiDayLabel: 'Interest Due Day',
    tenureLabel: 'Tenure (Months)',
    startDateLabel: 'Start Date',
    notePlaceholder: 'Pledge receipt no., ornament list, remarks...',
  },
  'Informal / Hand Loan': {
    nameLabel: 'Loan Title',
    namePlaceholder: 'e.g., Hand Loan, Family Support',
    lenderLabel: 'Person Name',
    lenderPlaceholder: 'e.g., Relative, Friend',
    principalLabel: 'Borrowed Amount (₹)',
    outstandingLabel: 'Current Outstanding (₹)',
    emiLabel: 'Monthly Installment (₹)',
    emiDayLabel: 'Installment Day',
    tenureLabel: 'Estimated Months',
    startDateLabel: 'Start Date',
    notePlaceholder: 'Agreement details, payment reminder, remarks...',
  },
};

export function AddLoanModal({
  homes,
  existingDebts = [],
  editingLoan,
  onClose,
  onSave,
}: AddLoanModalProps) {
  const isEdit = Boolean(editingLoan);
  const initialMeta = useMemo(() => parseDebtNoteMeta(editingLoan), [editingLoan]);
  const [awaitingDuplicateConfirm, setAwaitingDuplicateConfirm] = useState(false);
  const warningRef = useRef<HTMLDivElement | null>(null);

  // Restore saved in-progress draft if it matches the same create/edit session
  const restoredDraft = useMemo(() => {
    const saved = loadAddLoanDraft();
    if (!saved) return null;
    const expectedId = editingLoan?.id || null;
    return saved.editingLoanId === expectedId ? saved : null;
  }, [editingLoan?.id]);

  const homeNames = useMemo(() => {
    const names = homes.map((h) => h.name).filter(Boolean);
    return names.length > 0 ? names : ['JKB', 'Shyams', 'MDPKM'];
  }, [homes]);

  const [debtType, setDebtType] = useState<DebtType>(
    restoredDraft?.debtType || editingLoan?.debtType || 'Home Loan'
  );
  const [loanName, setLoanName] = useState<string>(
    restoredDraft?.loanName ?? editingLoan?.loanName ?? ''
  );
  const [lender, setLender] = useState<string>(
    restoredDraft?.lender ?? editingLoan?.lender ?? ''
  );
  const [home, setHome] = useState<string>(
    restoredDraft?.home || editingLoan?.home || homeNames[0]
  );
  const [borrower, setBorrower] = useState<string>(
    restoredDraft?.borrower || editingLoan?.borrower || DEBT_BORROWERS[0]
  );
  const [originalPrincipal, setOriginalPrincipal] = useState<string>(
    restoredDraft?.originalPrincipal ?? (editingLoan ? String(editingLoan.originalPrincipal) : '')
  );

  // For Credit Card, the second field captures "Available Credit Limit"
  const [currentOutstanding, setCurrentOutstanding] = useState<string>(() => {
    if (restoredDraft) return restoredDraft.currentOutstanding;
    if (!editingLoan) return '';
    if (editingLoan.debtType === 'Credit Card EMI') {
      const avail = Math.max(
        0,
        Math.round((editingLoan.originalPrincipal - editingLoan.currentOutstanding) * 100) / 100
      );
      return String(avail);
    }
    return String(editingLoan.currentOutstanding);
  });

  const [outstandingTouched, setOutstandingTouched] = useState<boolean>(
    restoredDraft?.outstandingTouched ?? isEdit
  );
  const [interestRate, setInterestRate] = useState<string>(
    restoredDraft?.interestRate ??
      (editingLoan !== undefined && editingLoan !== null ? String(editingLoan.interestRate) : '')
  );
  const [monthlyEmi, setMonthlyEmi] = useState<string>(
    restoredDraft?.monthlyEmi ??
      (editingLoan && editingLoan.monthlyEmi > 0 ? String(editingLoan.monthlyEmi) : '')
  );
  const [emiDay, setEmiDay] = useState<number>(restoredDraft?.emiDay ?? editingLoan?.emiDay ?? 5);
  const [startDate, setStartDate] = useState<string>(
    restoredDraft?.startDate || editingLoan?.startDate || getLocalDateString()
  );
  const [tenureMonths, setTenureMonths] = useState<string>(
    restoredDraft?.tenureMonths ?? (editingLoan ? String(editingLoan.tenureMonths) : '12')
  );
  const [status, setStatus] = useState<DebtStatus>(
    restoredDraft?.status || editingLoan?.status || 'Active'
  );

  // Dynamic per-debt-type fields (persisted cleanly into `note` for Sheets compatibility)
  const [rateType, setRateType] = useState<HomeRateType>(
    restoredDraft?.rateType || initialMeta.rateType
  );
  const [vehicleInfo, setVehicleInfo] = useState<string>(
    restoredDraft?.vehicleInfo ?? initialMeta.vehicleInfo
  );
  const [purpose, setPurpose] = useState<string>(
    restoredDraft?.purpose ?? initialMeta.purpose
  );
  const [noCostEmi, setNoCostEmi] = useState<boolean>(
    restoredDraft?.noCostEmi ?? initialMeta.noCostEmi
  );
  const [merchantItem, setMerchantItem] = useState<string>(
    restoredDraft?.merchantItem ?? initialMeta.merchantItem
  );
  const [jewelWeightGrams, setJewelWeightGrams] = useState<string>(
    restoredDraft?.jewelWeightGrams ?? initialMeta.jewelWeightGrams
  );
  const [goldRepaymentMode, setGoldRepaymentMode] = useState<GoldRepaymentMode>(
    restoredDraft?.goldRepaymentMode || initialMeta.goldRepaymentMode
  );
  const [goldMaturityDate, setGoldMaturityDate] = useState<string>(
    restoredDraft?.goldMaturityDate ?? initialMeta.goldMaturityDate
  );
  const [handRepaymentType, setHandRepaymentType] = useState<HandLoanRepaymentType>(
    restoredDraft?.handRepaymentType || initialMeta.handRepaymentType
  );
  const [stepUpValue, setStepUpValue] = useState<string>(
    restoredDraft?.stepUpValue ?? initialMeta.stepUpValue
  );
  const [stepUpMode, setStepUpMode] = useState<StepUpMode>(
    restoredDraft?.stepUpMode || initialMeta.stepUpMode
  );
  const [stepUpFrequency, setStepUpFrequency] = useState<StepUpFrequency>(
    restoredDraft?.stepUpFrequency || initialMeta.stepUpFrequency
  );
  const [note, setNote] = useState<string>(restoredDraft?.note ?? initialMeta.freeNote);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-persist draft on every edit so switching apps never loses typed data
  useEffect(() => {
    saveAddLoanDraft({
      editingLoanId: editingLoan?.id || null,
      debtType,
      loanName,
      lender,
      home,
      borrower,
      originalPrincipal,
      currentOutstanding,
      outstandingTouched,
      interestRate,
      monthlyEmi,
      emiDay,
      startDate,
      tenureMonths,
      status,
      rateType,
      vehicleInfo,
      purpose,
      noCostEmi,
      merchantItem,
      jewelWeightGrams,
      goldRepaymentMode,
      goldMaturityDate,
      handRepaymentType,
      stepUpValue,
      stepUpMode,
      stepUpFrequency,
      note,
    });
  }, [
    editingLoan?.id,
    debtType,
    loanName,
    lender,
    home,
    borrower,
    originalPrincipal,
    currentOutstanding,
    outstandingTouched,
    interestRate,
    monthlyEmi,
    emiDay,
    startDate,
    tenureMonths,
    status,
    rateType,
    vehicleInfo,
    purpose,
    noCostEmi,
    merchantItem,
    jewelWeightGrams,
    goldRepaymentMode,
    goldMaturityDate,
    handRepaymentType,
    stepUpValue,
    stepUpMode,
    stepUpFrequency,
    note,
  ]);

  const handleExplicitClose = () => {
    clearAddLoanDraft();
    onClose();
  };

  useBackHandler(true, () => {
    triggerHaptic('stepBack');
    handleExplicitClose();
  });

  const ui = DEBT_TYPE_UI[debtType];
  const isCreditCard = debtType === 'Credit Card EMI';
  const isHandLoan = debtType === 'Informal / Hand Loan';
  const isStepUpHandLoan = isHandLoan && handRepaymentType === 'Step-Up EMI';
  const isFlexibleHandLoan = isHandLoan && handRepaymentType === 'Flexible / Random Amount';

  const creditCardRateInfo = useMemo(
    () => resolveCreditCardAutoRate(lender || loanName, noCostEmi),
    [lender, loanName, noCostEmi]
  );

  // Live Credit Card utilization preview
  const creditCardStats = useMemo(() => {
    if (!isCreditCard) return null;
    const totalLimit = parseFloat(originalPrincipal);
    const availLimit = parseFloat(currentOutstanding);
    if (!Number.isFinite(totalLimit) || totalLimit <= 0) return null;
    const safeAvail =
      Number.isFinite(availLimit) && availLimit >= 0 ? Math.min(availLimit, totalLimit) : totalLimit;
    const used = Math.max(0, Math.round((totalLimit - safeAvail) * 100) / 100);
    const utilization = (used / totalLimit) * 100;
    return { totalLimit, availLimit: safeAvail, used, utilization };
  }, [isCreditCard, originalPrincipal, currentOutstanding]);

  // Live Step-Up EMI schedule preview for Informal / Hand Loan
  const stepUpPreview = useMemo(() => {
    if (!isStepUpHandLoan) return null;
    const base = parseFloat(monthlyEmi);
    const inc = parseFloat(stepUpValue);
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(inc) || inc <= 0) return null;
    const step2 =
      stepUpMode === 'PERCENT' ? Math.round(base * (1 + inc / 100)) : Math.round(base + inc);
    const step3 =
      stepUpMode === 'PERCENT' ? Math.round(step2 * (1 + inc / 100)) : Math.round(step2 + inc);
    const unit =
      stepUpFrequency === 'Quarterly'
        ? 'Q'
        : stepUpFrequency === 'Every 6 Months'
          ? 'H'
          : 'Yr ';
    return `${unit}1: ${formatINR(base)} → ${unit}2: ${formatINR(step2)} → ${unit}3: ${formatINR(step3)}/mo`;
  }, [isStepUpHandLoan, monthlyEmi, stepUpValue, stepUpMode, stepUpFrequency]);

  // Fields hidden per Debt Type
  const hideInterestInput = isCreditCard;
  const hideMonthlyEmi =
    isCreditCard ||
    (debtType === 'Gold Loan' && goldRepaymentMode === 'Bullet at Maturity') ||
    isFlexibleHandLoan;

  const hideEmiDay = hideMonthlyEmi;
  const hideTenure = isCreditCard || isFlexibleHandLoan;

  const handleSelectDebtType = (nextType: DebtType) => {
    triggerHaptic('selection');
    setDebtType(nextType);
    if (!isEdit) {
      if (nextType === 'Informal / Hand Loan') {
        setInterestRate('0');
        setNoCostEmi(false);
      } else if (nextType === 'Credit Card EMI') {
        setOutstandingTouched(false);
      } else {
        setNoCostEmi(false);
        if (interestRate === '0') setInterestRate('');
      }
    }
  };

  const handleToggleNoCostEmi = (checked: boolean) => {
    triggerHaptic('selection');
    setNoCostEmi(checked);
  };

  const handlePrincipalChange = (val: string) => {
    setOriginalPrincipal(val);
    if (!outstandingTouched) {
      setCurrentOutstanding(val);
    }
  };

  const buildMergedNote = (computedAvailableLimit?: number): string => {
    const parts: string[] = [];

    if (debtType === 'Home Loan') {
      parts.push(`Rate Type: ${rateType}`);
    } else if (debtType === 'Vehicle Loan') {
      if (vehicleInfo.trim()) parts.push(`Vehicle: ${vehicleInfo.trim()}`);
    } else if (debtType === 'Personal Loan') {
      if (purpose.trim()) parts.push(`Purpose: ${purpose.trim()}`);
    } else if (debtType === 'Credit Card EMI') {
      if (noCostEmi) parts.push('No-Cost EMI (0%)');
      if (merchantItem.trim()) parts.push(`Merchant/Item: ${merchantItem.trim()}`);
      if (typeof computedAvailableLimit === 'number') {
        parts.push(`Available Limit: ${formatINR(computedAvailableLimit)}`);
      }
      if (startDate) {
        parts.push(`Statement Date: ${formatDateDDMMYYYY(startDate)}`);
      }
    } else if (debtType === 'Gold Loan') {
      if (jewelWeightGrams.trim()) parts.push(`Jewel Weight: ${jewelWeightGrams.trim()}g`);
      parts.push(`Repayment: ${goldRepaymentMode}`);
      if (goldMaturityDate) parts.push(`Maturity: ${formatDateDDMMYYYY(goldMaturityDate)}`);
    } else if (debtType === 'Informal / Hand Loan') {
      parts.push(`Repayment: ${handRepaymentType}`);
      if (handRepaymentType === 'Step-Up EMI') {
        const inc = parseFloat(stepUpValue);
        if (Number.isFinite(inc) && inc > 0) {
          const stepLabel =
            stepUpMode === 'PERCENT' ? `+${inc}%` : `+${formatINR(inc)}`;
          parts.push(`Step-Up: ${stepLabel} ${stepUpFrequency}`);
        }
      }
    }

    if (note.trim()) {
      parts.push(note.trim());
    }

    return parts.join(' | ');
  };

  const duplicateMatches = useMemo(
    () =>
      findDuplicateLoans(existingDebts, {
        editingLoanId: editingLoan?.id ?? null,
        loanName,
        lender,
        debtType,
        home,
        originalPrincipal: parseFloat(originalPrincipal) || 0,
      }),
    [existingDebts, editingLoan?.id, loanName, lender, debtType, home, originalPrincipal]
  );

  useEffect(() => {
    setAwaitingDuplicateConfirm(false);
  }, [loanName, lender, debtType, home, originalPrincipal]);

  const executeSave = async (bypassDuplicateCheck = false) => {
    if (isSaving) return;
    setError(null);

    const origNum = parseFloat(originalPrincipal);
    const secondNum = parseFloat(currentOutstanding === '' ? originalPrincipal : currentOutstanding);
    const rateNum = isCreditCard
      ? creditCardRateInfo.annualRate
      : parseFloat(interestRate === '' ? '0' : interestRate);
    const emiNum = hideMonthlyEmi ? 0 : parseFloat(monthlyEmi === '' ? '0' : monthlyEmi);
    const tenureNum = hideTenure ? 0 : parseInt(tenureMonths || '0', 10);

    if (!loanName.trim()) {
      setError(`Please enter a ${ui.nameLabel.toLowerCase()}.`);
      return;
    }
    if (!lender.trim()) {
      setError(`Please enter ${ui.lenderLabel.toLowerCase()}.`);
      return;
    }
    if (!Number.isFinite(origNum) || origNum <= 0) {
      setError(`${ui.principalLabel} must be greater than ₹0.`);
      return;
    }
    if (!Number.isFinite(secondNum) || secondNum < 0) {
      setError(`${ui.outstandingLabel} cannot be negative.`);
      return;
    }
    if (isCreditCard && secondNum > origNum) {
      setError('Available Credit Limit cannot exceed Total Credit Limit.');
      return;
    }
    if (!Number.isFinite(rateNum) || rateNum < 0) {
      setError('Interest rate must be 0 or higher.');
      return;
    }
    if (!Number.isFinite(emiNum) || emiNum < 0) {
      setError(`${ui.emiLabel} cannot be negative.`);
      return;
    }

    if (!bypassDuplicateCheck && duplicateMatches.length > 0 && !awaitingDuplicateConfirm) {
      triggerHaptic('error');
      setAwaitingDuplicateConfirm(true);
      warningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    const submissionKey = [
      'loan',
      isEdit ? editingLoan?.id : 'new',
      debtType,
      normalizeText(loanName),
      normalizeText(lender),
      normalizeText(home),
      origNum.toFixed(2),
    ].join('|');
    if (!claimSaveSubmission(submissionKey)) return;

    setIsSaving(true);
    setAwaitingDuplicateConfirm(false);
    triggerHaptic('saveSuccess');

    const computedOutstanding = isCreditCard
      ? Math.max(0, Math.round((origNum - secondNum) * 100) / 100)
      : Math.round(secondNum * 100) / 100;

    const resolvedStatus: DebtStatus = isCreditCard
      ? status
      : computedOutstanding <= 0
        ? 'Closed'
        : status;

    const statementDayFromDate = Number(startDate.split('-')[2]) || 1;

    const record: DebtRecord = {
      id: editingLoan?.id || createUuid(),
      loanName: loanName.trim(),
      debtType,
      lender: lender.trim(),
      home,
      borrower,
      originalPrincipal: Math.round(origNum * 100) / 100,
      currentOutstanding: computedOutstanding,
      interestRate: Math.round(rateNum * 100) / 100,
      monthlyEmi: Math.round(emiNum * 100) / 100,
      emiDay: isCreditCard
        ? Math.min(31, Math.max(1, statementDayFromDate))
        : hideEmiDay
          ? 1
          : Math.min(31, Math.max(1, emiDay)),
      startDate,
      tenureMonths: Number.isFinite(tenureNum) && tenureNum >= 0 ? tenureNum : 0,
      status: resolvedStatus,
      note: buildMergedNote(isCreditCard ? Math.round(secondNum * 100) / 100 : undefined),
      createdAt: editingLoan?.createdAt || new Date().toISOString(),
    };

    let succeeded = false;
    try {
      await onSave(record, isEdit);
      succeeded = true;
      clearAddLoanDraft();
      onClose();
    } finally {
      completeSaveSubmission(submissionKey, succeeded);
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSave(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? 'Edit Loan' : 'Add New Loan'}
      className="fixed inset-0 z-50 bg-m3-bg flex flex-col max-w-md mx-auto w-full h-[100dvh]"
    >
      <header className="shrink-0 px-4 pt-3 pb-3 border-b border-m3-outline-variant/45 bg-m3-bg flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-extrabold text-m3-on-surface truncate">
              {isEdit ? 'Edit Loan Details' : 'Add New Loan'}
            </h2>
            <p className="text-[11px] text-m3-on-surface-variant">
              {debtType} · Syncs to Debts Master
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            handleExplicitClose();
          }}
          aria-label="Close"
          className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {error && (
            <div className="p-3 rounded-2xl bg-m3-error-container text-m3-error text-xs font-semibold">
              {error}
            </div>
          )}

          {duplicateMatches.length > 0 && (
            <div ref={warningRef}>
              <DuplicateWarningBanner
                matches={duplicateMatches}
                entityLabel="loan"
                awaitingConfirm={awaitingDuplicateConfirm}
                onCancel={() => {
                  triggerHaptic('selection');
                  setAwaitingDuplicateConfirm(false);
                }}
                onSaveAnyway={() => void executeSave(true)}
                isSaving={isSaving}
              />
            </div>
          )}

          {/* Debt Type First — dynamically tailors every field below */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-m3-on-surface-variant">Debt Type</label>
            <div className="grid grid-cols-2 gap-2">
              {DEBT_TYPES.map((type) => {
                const active = debtType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleSelectDebtType(type)}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-display font-bold text-left transition-all cursor-pointer border ${
                      active
                        ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container'
                        : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface'
                    }`}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Loan / Card Title */}
          <div className="space-y-1.5">
            <label htmlFor="loan-name" className="block text-xs font-bold text-m3-on-surface-variant">
              {ui.nameLabel}
            </label>
            <input
              id="loan-name"
              type="text"
              required
              value={loanName}
              onChange={(e) => setLoanName(e.target.value)}
              placeholder={ui.namePlaceholder}
              className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
            />
          </div>

          {/* Lender / Card Issuer / Person Name & Home */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="loan-lender" className="block text-xs font-bold text-m3-on-surface-variant">
                {ui.lenderLabel}
              </label>
              <input
                id="loan-lender"
                type="text"
                required
                value={lender}
                onChange={(e) => setLender(e.target.value)}
                placeholder={ui.lenderPlaceholder}
                className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="loan-home" className="block text-xs font-bold text-m3-on-surface-variant">
                Home
              </label>
              <select
                id="loan-home"
                value={home}
                onChange={(e) => setHome(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {homeNames.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Debt-Type Specific Dynamic Fields */}
          {debtType === 'Home Loan' && (
            <div className="p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-m3-on-surface-variant">Rate Type</span>
              <div className="inline-flex p-1 rounded-full bg-m3-surface-container">
                {(['Floating', 'Fixed'] as HomeRateType[]).map((rt) => (
                  <button
                    key={rt}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setRateType(rt);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
                      rateType === rt
                        ? 'bg-m3-primary text-m3-on-primary'
                        : 'text-m3-on-surface-variant'
                    }`}
                  >
                    {rt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {debtType === 'Vehicle Loan' && (
            <div className="space-y-1.5">
              <label
                htmlFor="loan-vehicle-info"
                className="block text-xs font-bold text-m3-on-surface-variant"
              >
                Vehicle Name / Reg No.
              </label>
              <input
                id="loan-vehicle-info"
                type="text"
                value={vehicleInfo}
                onChange={(e) => setVehicleInfo(e.target.value)}
                placeholder="e.g., Hyundai Creta · TN09AB1234"
                className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
            </div>
          )}

          {debtType === 'Personal Loan' && (
            <div className="space-y-1.5">
              <label
                htmlFor="loan-purpose"
                className="block text-xs font-bold text-m3-on-surface-variant"
              >
                Purpose
              </label>
              <input
                id="loan-purpose"
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g., Home Renovation, Medical, Education"
                className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
            </div>
          )}

          {isCreditCard && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50">
              <div className="space-y-1.5">
                <label
                  htmlFor="loan-merchant-item"
                  className="block text-xs font-bold text-m3-on-surface-variant"
                >
                  Merchant / Item <span className="font-normal">(optional)</span>
                </label>
                <input
                  id="loan-merchant-item"
                  type="text"
                  value={merchantItem}
                  onChange={(e) => setMerchantItem(e.target.value)}
                  placeholder="e.g., Amazon · LG 1.5T Split AC"
                  className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                />
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer pt-0.5">
                <div>
                  <span className="block text-xs font-bold text-m3-on-surface">
                    No-Cost EMI (0%)
                  </span>
                  <span className="block text-[11px] text-m3-on-surface-variant">
                    Sets interest rate to 0% instead of card APR
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={noCostEmi}
                  onClick={() => handleToggleNoCostEmi(!noCostEmi)}
                  className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                    noCostEmi ? 'bg-m3-primary' : 'bg-m3-surface-highest'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                      noCostEmi ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </label>
            </div>
          )}

          {debtType === 'Gold Loan' && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-m3-warning-container/25 border border-m3-warning/30">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="loan-jewel-weight"
                    className="block text-xs font-bold text-m3-on-surface-variant"
                  >
                    Jewel Weight (Grams)
                  </label>
                  <input
                    id="loan-jewel-weight"
                    type="number"
                    step="0.1"
                    min="0"
                    value={jewelWeightGrams}
                    onChange={(e) => setJewelWeightGrams(e.target.value)}
                    placeholder="e.g., 40"
                    className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="loan-gold-maturity"
                    className="block text-xs font-bold text-m3-on-surface-variant"
                  >
                    Maturity Date
                  </label>
                  <input
                    id="loan-gold-maturity"
                    type="date"
                    value={goldMaturityDate}
                    onChange={(e) => setGoldMaturityDate(e.target.value)}
                    className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-m3-on-surface-variant">
                  Repayment Mode
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['Monthly Interest', 'Bullet at Maturity'] as GoldRepaymentMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setGoldRepaymentMode(mode);
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-display font-bold transition-all cursor-pointer border ${
                        goldRepaymentMode === mode
                          ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                          : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {isHandLoan && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50">
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-m3-on-surface-variant">
                  Repayment Style
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 'Flexible / Random Amount', label: 'Flexible / Random' },
                      { value: 'Step-Up EMI', label: 'Step-Up EMI' },
                      { value: 'Fixed Monthly', label: 'Fixed Monthly' },
                    ] as Array<{ value: HandLoanRepaymentType; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setHandRepaymentType(opt.value);
                      }}
                      className={`min-h-[40px] px-2 py-1.5 rounded-xl text-[11px] font-display font-bold transition-all cursor-pointer border leading-tight ${
                        handRepaymentType === opt.value
                          ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                          : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {isFlexibleHandLoan && (
                  <p className="text-[11px] text-m3-on-surface-variant">
                    Pay any random amount whenever convenient — no fixed EMI required.
                  </p>
                )}
              </div>

              {isStepUpHandLoan && (
                <div className="space-y-2.5 pt-2 border-t border-m3-outline-variant/40">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="loan-stepup-val"
                        className="block text-[11px] font-bold text-m3-on-surface-variant"
                      >
                        Step-Up Increase
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          id="loan-stepup-val"
                          type="number"
                          step="any"
                          min="0"
                          value={stepUpValue}
                          onChange={(e) => setStepUpValue(e.target.value)}
                          placeholder={stepUpMode === 'PERCENT' ? '10' : '2000'}
                          className="w-full h-10 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface focus:outline-none focus:border-m3-primary"
                        />
                        <div className="inline-flex p-0.5 rounded-xl bg-m3-surface-container shrink-0">
                          {(['INR', 'PERCENT'] as StepUpMode[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                triggerHaptic('selection');
                                setStepUpMode(m);
                              }}
                              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                                stepUpMode === m
                                  ? 'bg-m3-primary text-m3-on-primary'
                                  : 'text-m3-on-surface-variant'
                              }`}
                            >
                              {m === 'INR' ? '₹' : '%'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="loan-stepup-freq"
                        className="block text-[11px] font-bold text-m3-on-surface-variant"
                      >
                        Step-Up Frequency
                      </label>
                      <select
                        id="loan-stepup-freq"
                        value={stepUpFrequency}
                        onChange={(e) => setStepUpFrequency(e.target.value as StepUpFrequency)}
                        className="w-full h-10 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                      >
                        <option value="Quarterly">Quarterly</option>
                        <option value="Every 6 Months">Every 6 Months</option>
                        <option value="Yearly">Yearly</option>
                      </select>
                    </div>
                  </div>

                  {stepUpPreview && (
                    <div className="px-3 py-2 rounded-xl bg-m3-primary-container/45 text-[11px] font-bold text-m3-on-primary-container flex items-center gap-1.5 tabular-nums">
                      <TrendingUp className="w-3.5 h-3.5 shrink-0 text-m3-primary" />
                      <span className="truncate">{stepUpPreview}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Borrower Pills */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-m3-on-surface-variant">Borrower</label>
            <div className="flex flex-wrap gap-2">
              {DEBT_BORROWERS.map((b) => {
                const active = borrower === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setBorrower(b);
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
                      active
                        ? 'bg-m3-primary text-m3-on-primary'
                        : 'bg-m3-surface border border-m3-outline-variant/70 text-m3-on-surface'
                    }`}
                  >
                    {b}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Original Principal / Total Credit Limit & Current Outstanding / Available Credit Limit */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="loan-orig" className="block text-xs font-bold text-m3-on-surface-variant">
                {ui.principalLabel}
              </label>
              <input
                id="loan-orig"
                type="number"
                step="0.01"
                min="1"
                required
                value={originalPrincipal}
                onChange={(e) => handlePrincipalChange(e.target.value)}
                placeholder={isCreditCard ? '200000' : '500000'}
                className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="loan-out" className="block text-xs font-bold text-m3-on-surface-variant">
                {ui.outstandingLabel}
              </label>
              <input
                id="loan-out"
                type="number"
                step="0.01"
                min="0"
                required
                value={currentOutstanding}
                onChange={(e) => {
                  setOutstandingTouched(true);
                  setCurrentOutstanding(e.target.value);
                }}
                placeholder={isCreditCard ? '155000' : '420000'}
                className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
            </div>
          </div>

          {/* Credit Card Auto-Calculated Terms Card (Used Balance + Auto APR) */}
          {isCreditCard && (
            <div className="p-3.5 rounded-2xl bg-m3-primary-container/35 border border-m3-primary/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-4 h-4 text-m3-primary shrink-0" />
                  <span className="text-xs font-bold text-m3-on-surface">
                    Auto Interest Rate
                  </span>
                </div>
                <span className="font-display text-sm font-extrabold text-m3-primary tabular-nums shrink-0">
                  {creditCardRateInfo.annualRate}% p.a.
                </span>
              </div>
              <p className="text-[11px] text-m3-on-surface-variant">
                {creditCardRateInfo.termsLabel}
                {!noCostEmi && ' · 0% if statement paid in full by due date'}
              </p>

              {creditCardStats && (
                <div className="pt-2 border-t border-m3-outline-variant/40 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-m3-on-surface-variant font-semibold">
                    Used / Outstanding
                  </span>
                  <span className="font-display font-extrabold text-m3-on-surface">
                    {formatINR(creditCardStats.used)}{' '}
                    <span className="text-[11px] font-bold text-m3-primary">
                      ({creditCardStats.utilization.toFixed(1)}% used)
                    </span>
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Interest Rate & Conditional Monthly EMI */}
          {(!hideInterestInput || !hideMonthlyEmi) && (
            <div
              className={`grid gap-3 ${hideMonthlyEmi || hideInterestInput ? 'grid-cols-1' : 'grid-cols-2'}`}
            >
              {!hideInterestInput && (
                <div className="space-y-1.5">
                  <label htmlFor="loan-rate" className="block text-xs font-bold text-m3-on-surface-variant">
                    Interest Rate (% p.a.)
                  </label>
                  <input
                    id="loan-rate"
                    type="number"
                    step="0.05"
                    min="0"
                    max="100"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    placeholder={
                      isHandLoan
                        ? '0 (interest-free)'
                        : debtType === 'Home Loan'
                          ? 'e.g., 8.50'
                          : 'e.g., 10.5'
                    }
                    className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                  />
                </div>
              )}

              {!hideMonthlyEmi && (
                <div className="space-y-1.5">
                  <label htmlFor="loan-emi" className="block text-xs font-bold text-m3-on-surface-variant">
                    {isStepUpHandLoan ? 'Starting Monthly EMI (₹)' : ui.emiLabel}
                  </label>
                  <input
                    id="loan-emi"
                    type="number"
                    step="0.01"
                    min="0"
                    value={monthlyEmi}
                    onChange={(e) => setMonthlyEmi(e.target.value)}
                    placeholder={isStepUpHandLoan ? '5000' : '12500'}
                    className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                  />
                </div>
              )}
            </div>
          )}

          {/* Conditional EMI Day, Tenure, Status */}
          <div
            className={`grid gap-2.5 ${
              !hideEmiDay && !hideTenure ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {!hideEmiDay && (
              <div className="space-y-1.5">
                <label htmlFor="loan-emi-day" className="block text-xs font-bold text-m3-on-surface-variant">
                  {ui.emiDayLabel}
                </label>
                <select
                  id="loan-emi-day"
                  value={emiDay}
                  onChange={(e) => setEmiDay(Number(e.target.value))}
                  className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      Day {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!hideTenure && (
              <div className="space-y-1.5">
                <label htmlFor="loan-tenure" className="block text-xs font-bold text-m3-on-surface-variant truncate">
                  {ui.tenureLabel}
                </label>
                <input
                  id="loan-tenure"
                  type="number"
                  min="0"
                  max="600"
                  value={tenureMonths}
                  onChange={(e) => setTenureMonths(e.target.value)}
                  placeholder="24"
                  className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface focus:outline-none focus:border-m3-primary"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="loan-status" className="block text-xs font-bold text-m3-on-surface-variant">
                Status
              </label>
              <select
                id="loan-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as DebtStatus)}
                className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                <option value="Active">Active</option>
                <option value="Closed">Closed</option>
              </select>
            </div>

            {hideEmiDay && hideTenure && (
              <div className="space-y-1.5">
                <label htmlFor="loan-start-date" className="block text-xs font-bold text-m3-on-surface-variant">
                  {ui.startDateLabel} ({formatDateDDMMYYYY(startDate)})
                </label>
                <input
                  id="loan-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                />
              </div>
            )}
          </div>

          {!(hideEmiDay && hideTenure) && (
            <div className="space-y-1.5">
              <label htmlFor="loan-start-date" className="block text-xs font-bold text-m3-on-surface-variant">
                {ui.startDateLabel} ({formatDateDDMMYYYY(startDate)})
              </label>
              <input
                id="loan-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              />
            </div>
          )}

          {/* Note */}
          <div className="space-y-1.5">
            <label htmlFor="loan-note" className="block text-xs font-bold text-m3-on-surface-variant">
              Note <span className="font-normal">(optional)</span>
            </label>
            <input
              id="loan-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={ui.notePlaceholder}
              className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
            />
          </div>
        </div>

        <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg flex items-center gap-3">
          <button
            type="button"
            onClick={handleExplicitClose}
            className="h-[50px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="flex-1 h-[50px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Check className="w-4 h-4" strokeWidth={2.5} />
            <span>
              {isSaving
                ? 'Saving...'
                : awaitingDuplicateConfirm
                  ? 'Save Anyway'
                  : isEdit
                    ? 'Save Loan Changes'
                    : 'Save Loan'}
            </span>
          </button>
        </footer>
      </form>
    </div>
  );
}
