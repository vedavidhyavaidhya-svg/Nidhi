import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  Check,
  Clock,
  Coins,
  Delete,
  Edit3,
  Landmark,
  LineChart,
  PieChart,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  INVESTMENT_ACTIONS,
  INVESTMENT_ASSET_CLASSES,
  INVESTMENT_INVESTORS,
  type HomeConfig,
  type InvestmentAction,
  type InvestmentAssetClass,
  type InvestmentRecord,
} from '../types/expense';
import { useBackHandler } from '../utils/backNavigation';
import {
  claimSaveSubmission,
  completeSaveSubmission,
  findDuplicateInvestments,
  normalizeText,
} from '../utils/duplicateGuard';
import { formatDateDDMMYYYY, formatINR, formatRawINRDisplay, getLocalDateString } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import {
  combineDateAndTimeToISO,
  createUuid,
  getCurrentTime12Hour,
  html24ToTime12Hour,
  time12HourToHtml24,
  type InvestmentHoldingSummary,
} from '../utils/portfolioMath';
import {
  clearInvestmentWizardDraft,
  loadInvestmentWizardDraft,
  saveInvestmentWizardDraft,
} from '../utils/sessionDrafts';
import { DuplicateWarningBanner } from './DuplicateWarningBanner';

export interface InvestmentWizardPrefill {
  action?: InvestmentAction;
  assetClass?: InvestmentAssetClass;
  schemeName?: string;
  folioPlatform?: string;
  home?: string;
  investor?: string;
  amount?: number;
  sipDay?: number;
  maturityDate?: string;
  interestRate?: number;
  startStep?: 1 | 2 | 3 | 4;
}

interface InvestmentWizardProps {
  homes: HomeConfig[];
  existingHoldings: InvestmentHoldingSummary[];
  existingInvestments?: InvestmentRecord[];
  loggedBy: string;
  prefill?: InvestmentWizardPrefill | null;
  onClose: () => void;
  onSave: (record: InvestmentRecord) => Promise<void> | void;
}

type MutualFundPlan = 'Direct Growth' | 'Regular';
type FdPayoutType = 'Cumulative' | 'Monthly' | 'Quarterly';
type RetirementSubType = 'PPF' | 'EPF' | 'NPS';
type GoldSubType = 'SGB' | 'Digital Gold' | 'Physical Gold';

const KEYPAD_KEYS = [
  '1', '2', '3',
  '4', '5', '6',
  '7', '8', '9',
  '.', '0', 'BACKSPACE',
];

const QUICK_INVEST_AMOUNTS = [2000, 5000, 10000, 25000];

const ASSET_CLASS_META: Record<
  InvestmentAssetClass,
  { short: string; icon: typeof PieChart; tint: string }
> = {
  'Mutual Fund (Index/Equity)': {
    short: 'Mutual Fund',
    icon: PieChart,
    tint: 'bg-m3-primary-container text-m3-on-primary-container',
  },
  'Indian Stocks': {
    short: 'Indian Stocks',
    icon: LineChart,
    tint: 'bg-m3-secondary-container text-m3-on-secondary-container',
  },
  'Fixed Deposit (FD)': {
    short: 'Fixed Deposit',
    icon: Landmark,
    tint: 'bg-m3-warning-container text-m3-warning',
  },
  'Recurring Deposit (RD)': {
    short: 'Recurring Deposit',
    icon: Repeat,
    tint: 'bg-m3-primary-container/80 text-m3-primary',
  },
  'PPF / EPF / NPS': {
    short: 'PPF / EPF / NPS',
    icon: ShieldCheck,
    tint: 'bg-m3-secondary-container/80 text-m3-on-secondary-container',
  },
  'Gold / SGB': {
    short: 'Gold / SGB',
    icon: Coins,
    tint: 'bg-m3-warning-container text-m3-warning',
  },
  Other: {
    short: 'Other Asset',
    icon: Briefcase,
    tint: 'bg-m3-surface-high text-m3-on-surface-variant',
  },
};

function computeDaysBetween(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)));
}

function estimateFdMaturity(
  principal: number,
  ratePercent: number,
  startIso: string,
  maturityIso: string,
  payoutType: FdPayoutType
): { maturityValue: number; interestEarned: number; tenureLabel: string } | null {
  if (principal <= 0 || ratePercent <= 0 || !maturityIso) return null;
  const days = computeDaysBetween(startIso, maturityIso);
  if (days <= 0) return null;

  const years = days / 365.25;
  const months = Math.max(1, Math.round(days / 30.4375));
  const tenureLabel =
    months >= 12
      ? `${(months / 12).toFixed(months % 12 === 0 ? 0 : 1)} yr${months >= 24 ? 's' : ''}`
      : `${months} mo`;

  if (payoutType === 'Cumulative') {
    const maturityValue = Math.round(principal * Math.pow(1 + ratePercent / 400, 4 * years));
    return {
      maturityValue,
      interestEarned: Math.max(0, maturityValue - principal),
      tenureLabel,
    };
  }

  const interestEarned = Math.round(principal * (ratePercent / 100) * years);
  return {
    maturityValue: Math.round(principal + interestEarned),
    interestEarned,
    tenureLabel,
  };
}

function estimateRdMaturity(
  monthlyInstallment: number,
  ratePercent: number,
  startIso: string,
  maturityIso: string
): { maturityValue: number; totalDeposited: number; interestEarned: number; months: number } | null {
  if (monthlyInstallment <= 0 || ratePercent <= 0 || !maturityIso) return null;
  const days = computeDaysBetween(startIso, maturityIso);
  if (days <= 0) return null;

  const months = Math.max(1, Math.round(days / 30.4375));
  const quarterlyRate = ratePercent / 400;
  let maturityExact = 0;
  for (let m = 1; m <= months; m++) {
    maturityExact += monthlyInstallment * Math.pow(1 + quarterlyRate, m / 3);
  }
  const maturityValue = Math.round(maturityExact);
  const totalDeposited = Math.round(monthlyInstallment * months);
  return {
    maturityValue,
    totalDeposited,
    interestEarned: Math.max(0, maturityValue - totalDeposited),
    months,
  };
}

export function InvestmentWizard({
  homes,
  existingHoldings,
  existingInvestments = [],
  loggedBy,
  prefill,
  onClose,
  onSave,
}: InvestmentWizardProps) {
  const homeNames = useMemo(() => {
    const names = homes.map((h) => h.name).filter(Boolean);
    return names.length > 0 ? names : ['JKB', 'Shyams', 'MDPKM'];
  }, [homes]);

  const restoredDraft = useMemo(
    () => (prefill ? null : loadInvestmentWizardDraft()),
    [prefill]
  );

  // Step 1: Asset Class & Details -> Step 2: Home, Investor & Terms -> Step 3: Amount & Action -> Step 4: Summary & Save
  const [step, setStep] = useState<1 | 2 | 3 | 4>(
    prefill?.startStep || restoredDraft?.step || 1
  );
  const [assetClass, setAssetClass] = useState<InvestmentAssetClass>(
    prefill?.assetClass || restoredDraft?.assetClass || 'Mutual Fund (Index/Equity)'
  );
  const [schemeName, setSchemeName] = useState<string>(
    prefill?.schemeName ?? restoredDraft?.schemeName ?? ''
  );
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false);
  const [folioPlatform, setFolioPlatform] = useState<string>(
    prefill?.folioPlatform ?? restoredDraft?.folioPlatform ?? ''
  );

  const [home, setHome] = useState<string>(
    prefill?.home || restoredDraft?.home || homeNames[0]
  );
  const [investor, setInvestor] = useState<string>(
    prefill?.investor || restoredDraft?.investor || INVESTMENT_INVESTORS[0]
  );
  const [scheduleMode, setScheduleMode] = useState<'one-time' | 'sip'>(
    prefill?.action === 'SIP Installment' ||
      prefill?.assetClass === 'Recurring Deposit (RD)' ||
      prefill?.sipDay
      ? 'sip'
      : restoredDraft?.scheduleMode || 'one-time'
  );
  const [sipDay, setSipDay] = useState<number>(
    prefill?.sipDay || restoredDraft?.sipDay || Math.min(28, new Date().getDate())
  );
  const [maturityDate, setMaturityDate] = useState<string>(
    prefill?.maturityDate ?? restoredDraft?.maturityDate ?? ''
  );
  const [interestRate, setInterestRate] = useState<string>(
    prefill?.interestRate
      ? String(prefill.interestRate)
      : restoredDraft?.interestRate ?? ''
  );

  const [rawAmount, setRawAmount] = useState<string>(
    prefill?.amount && prefill.amount > 0
      ? String(prefill.amount)
      : restoredDraft?.rawAmount ?? ''
  );
  const [action, setAction] = useState<InvestmentAction>(
    prefill?.action || restoredDraft?.action || 'Buy / Lump Sum'
  );

  // Asset-class specific dynamic fields (mapped cleanly into Note or existing columns)
  const [mfPlan, setMfPlan] = useState<MutualFundPlan>(
    restoredDraft?.mfPlan || 'Direct Growth'
  );
  const [stockQuantity, setStockQuantity] = useState<string>(
    restoredDraft?.stockQuantity ?? ''
  );
  const [stockPricePerShare, setStockPricePerShare] = useState<string>(
    restoredDraft?.stockPricePerShare ?? ''
  );
  const [fdPayoutType, setFdPayoutType] = useState<FdPayoutType>(
    restoredDraft?.fdPayoutType || 'Cumulative'
  );
  const [retirementSubType, setRetirementSubType] = useState<RetirementSubType>(
    restoredDraft?.retirementSubType || 'PPF'
  );
  const [lockInMaturityYear, setLockInMaturityYear] = useState<string>(
    restoredDraft?.lockInMaturityYear ?? ''
  );
  const [goldSubType, setGoldSubType] = useState<GoldSubType>(
    restoredDraft?.goldSubType || 'SGB'
  );
  const [goldWeightGrams, setGoldWeightGrams] = useState<string>(
    restoredDraft?.goldWeightGrams ?? ''
  );

  const [date, setDate] = useState<string>(restoredDraft?.date || getLocalDateString());
  const [time12h, setTime12h] = useState<string>(
    restoredDraft?.time12h || getCurrentTime12Hour()
  );
  const [note, setNote] = useState<string>(restoredDraft?.note ?? '');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [awaitingDuplicateConfirm, setAwaitingDuplicateConfirm] = useState<boolean>(false);
  const warningRef = useRef<HTMLDivElement | null>(null);

  // Persist wizard draft continuously so switching apps never loses progress
  useEffect(() => {
    saveInvestmentWizardDraft({
      step,
      assetClass,
      schemeName,
      folioPlatform,
      home,
      investor,
      scheduleMode,
      sipDay,
      maturityDate,
      interestRate,
      rawAmount,
      action,
      mfPlan,
      stockQuantity,
      stockPricePerShare,
      fdPayoutType,
      retirementSubType,
      lockInMaturityYear,
      goldSubType,
      goldWeightGrams,
      date,
      time12h,
      note,
    });
  }, [
    step,
    assetClass,
    schemeName,
    folioPlatform,
    home,
    investor,
    scheduleMode,
    sipDay,
    maturityDate,
    interestRate,
    rawAmount,
    action,
    mfPlan,
    stockQuantity,
    stockPricePerShare,
    fdPayoutType,
    retirementSubType,
    lockInMaturityYear,
    goldSubType,
    goldWeightGrams,
    date,
    time12h,
    note,
  ]);

  const handleExplicitClose = () => {
    clearInvestmentWizardDraft();
    onClose();
  };

  useBackHandler(true, () => {
    triggerHaptic('stepBack');
    if (step > 1) {
      setStep((prev) => (prev - 1) as 1 | 2 | 3 | 4);
    } else {
      handleExplicitClose();
    }
  });

  // Sync schedule & default action when user selects Asset Class
  useEffect(() => {
    if (assetClass === 'Recurring Deposit (RD)') {
      setScheduleMode('sip');
      if (!prefill?.action && action === 'Buy / Lump Sum') {
        setAction('SIP Installment');
      }
    } else if (
      assetClass === 'Indian Stocks' ||
      assetClass === 'Fixed Deposit (FD)' ||
      assetClass === 'Gold / SGB'
    ) {
      setScheduleMode('one-time');
      if (!prefill?.action && action === 'SIP Installment') {
        setAction('Buy / Lump Sum');
      }
    }
  }, [assetClass, prefill?.action]);

  // Keep scheduleMode & action aligned when user toggles schedule in Step 2 or action in Step 3
  useEffect(() => {
    if (action === 'SIP Installment') {
      setScheduleMode('sip');
    }
  }, [action]);

  // Auto-default 2.5% SGB interest when SGB is selected
  useEffect(() => {
    if (assetClass === 'Gold / SGB' && goldSubType === 'SGB' && !interestRate) {
      setInterestRate('2.5');
    }
  }, [assetClass, goldSubType, interestRate]);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(rawAmount);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
  }, [rawAmount]);

  const formattedAmount = formatRawINRDisplay(rawAmount);
  const amountSizeClass =
    formattedAmount.length > 10
      ? 'text-3xl'
      : formattedAmount.length > 8
        ? 'text-4xl'
        : 'text-[2.9rem]';

  const handleStockQtyOrPriceChange = (nextQty: string, nextPrice: string) => {
    setStockQuantity(nextQty);
    setStockPricePerShare(nextPrice);
    const q = parseFloat(nextQty);
    const p = parseFloat(nextPrice);
    if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
      const calc = Math.round(q * p * 100) / 100;
      setRawAmount(String(calc));
    }
  };

  // Dynamic Step 1 labels, placeholders, and platform quick-chips per Asset Class
  const assetDetailsUi = useMemo(() => {
    switch (assetClass) {
      case 'Mutual Fund (Index/Equity)':
        return {
          nameLabel: 'Mutual Fund Scheme Name',
          namePlaceholder: 'e.g., UTI Nifty 50 Index, Parag Parikh Flexi Cap',
          platformLabel: 'Folio / Platform',
          platformPlaceholder: 'e.g., Zerodha Coin, Groww, Kuvera, MFCentral',
          chips: ['Zerodha Coin', 'Groww', 'Kuvera', 'MFCentral', 'Paytm Money'],
        };
      case 'Indian Stocks':
        return {
          nameLabel: 'Stock Symbol',
          namePlaceholder: 'e.g., TCS, RELIANCE, HDFCBANK, INFY',
          platformLabel: 'Broker / Demat',
          platformPlaceholder: 'e.g., Zerodha Kite, Groww, Upstox, Angel One',
          chips: ['Zerodha Kite', 'Groww', 'Upstox', 'Angel One', 'ICICI Direct'],
        };
      case 'Fixed Deposit (FD)':
        return {
          nameLabel: 'FD Name / Bank & Tenure',
          namePlaceholder: 'e.g., SBI 2-Year FD, HDFC Senior FD',
          platformLabel: 'Bank / Receipt No.',
          platformPlaceholder: 'e.g., SBI, HDFC Bank, ICICI Bank, Post Office',
          chips: ['SBI', 'HDFC Bank', 'ICICI Bank', 'Indian Bank', 'Post Office'],
        };
      case 'Recurring Deposit (RD)':
        return {
          nameLabel: 'RD Account Name',
          namePlaceholder: 'e.g., SBI Monthly RD, Post Office 5-Yr RD',
          platformLabel: 'Bank / Post Office',
          platformPlaceholder: 'e.g., SBI, Indian Bank, HDFC Bank, Post Office',
          chips: ['SBI', 'Indian Bank', 'HDFC Bank', 'ICICI Bank', 'Post Office'],
        };
      case 'PPF / EPF / NPS':
        return {
          nameLabel: `${retirementSubType} Account Name`,
          namePlaceholder:
            retirementSubType === 'PPF'
              ? 'e.g., SBI PPF Account, Post Office PPF'
              : retirementSubType === 'EPF'
                ? 'e.g., Employer EPF / VPF Account'
                : 'e.g., NPS Tier 1 Auto Choice, HDFC Pension',
          platformLabel:
            retirementSubType === 'NPS'
              ? 'CRA / PRAN Portal'
              : retirementSubType === 'EPF'
                ? 'Employer / EPFO UAN'
                : 'Bank / Post Office',
          platformPlaceholder:
            retirementSubType === 'NPS'
              ? 'e.g., NSDL CRA, KFintech, Zerodha'
              : retirementSubType === 'EPF'
                ? 'e.g., EPFO Portal'
                : 'e.g., SBI, Post Office, HDFC Bank',
          chips:
            retirementSubType === 'NPS'
              ? ['NSDL CRA', 'KFintech', 'HDFC Pension', 'SBI Pension']
              : retirementSubType === 'EPF'
                ? ['EPFO', 'VPF']
                : ['SBI', 'Post Office', 'HDFC Bank', 'ICICI Bank'],
        };
      case 'Gold / SGB':
        return {
          nameLabel:
            goldSubType === 'SGB'
              ? 'SGB Tranche / Series'
              : goldSubType === 'Digital Gold'
                ? 'Digital Gold Plan'
                : 'Physical Gold Item',
          namePlaceholder:
            goldSubType === 'SGB'
              ? 'e.g., SGB 2023-24 Series IV'
              : goldSubType === 'Digital Gold'
                ? 'e.g., MMTC-PAMP 24K, SafeGold'
                : 'e.g., 24K 10g Gold Coin, 22K Bangles',
          platformLabel:
            goldSubType === 'SGB'
              ? 'Bank / Demat'
              : goldSubType === 'Digital Gold'
                ? 'App / Vault'
                : 'Jeweller / Store',
          platformPlaceholder:
            goldSubType === 'SGB'
              ? 'e.g., Zerodha, SBI, RBI Retail Direct'
              : goldSubType === 'Digital Gold'
                ? 'e.g., PhonePe, Paytm, Tanishq Digital'
                : 'e.g., Tanishq, GRT, Lalithaa, Kalyan',
          chips:
            goldSubType === 'SGB'
              ? ['Zerodha', 'SBI', 'HDFC Bank', 'RBI Retail Direct']
              : goldSubType === 'Digital Gold'
                ? ['PhonePe', 'Paytm', 'GPay', 'Tanishq Digital']
                : ['Tanishq', 'GRT', 'Lalithaa', 'Kalyan', 'Malabar'],
        };
      default:
        return {
          nameLabel: 'Investment / Asset Name',
          namePlaceholder: 'e.g., Corporate Bond, Chit Fund, Real Estate',
          platformLabel: 'Platform / Reference',
          platformPlaceholder: 'e.g., Bank, Broker, Reference ID',
          chips: ['Bank', 'Bond Portal', 'Chit Fund', 'Direct'],
        };
    }
  }, [assetClass, retirementSubType, goldSubType]);

  const matchingHoldings = useMemo(() => {
    const q = schemeName.trim().toLowerCase();
    const sameClassFirst = [...existingHoldings].sort((a, b) => {
      const aMatch = a.assetClass === assetClass ? 0 : 1;
      const bMatch = b.assetClass === assetClass ? 0 : 1;
      return aMatch - bMatch;
    });
    if (!q) return sameClassFirst.filter((h) => h.assetClass === assetClass).slice(0, 6);
    return sameClassFirst
      .filter((h) => h.schemeName.toLowerCase().includes(q))
      .slice(0, 6);
  }, [existingHoldings, schemeName, assetClass]);

  const handleKeyPress = (key: string) => {
    triggerHaptic('selection');
    if (key.startsWith('SET:')) {
      const val = key.slice(4);
      setRawAmount(val);
      return;
    }
    if (key === 'BACKSPACE') {
      setRawAmount((prev) => prev.slice(0, -1));
      return;
    }
    setRawAmount((prev) => {
      if (key === '.') {
        if (prev.includes('.')) return prev;
        return prev ? `${prev}.` : '0.';
      }
      if (prev === '0' && key === '0') return '0';
      if (prev === '0' && key !== '.') return key;
      const parts = prev.split('.');
      if (parts[1] && parts[1].length >= 2) return prev;
      if (parts[0].length >= 9 && !prev.includes('.')) return prev;
      return prev + key;
    });
  };

  const handleSelectExistingHolding = (holding: InvestmentHoldingSummary) => {
    triggerHaptic('selection');
    setSchemeName(holding.schemeName);
    setAssetClass(holding.assetClass);
    if (holding.folioPlatform) setFolioPlatform(holding.folioPlatform);
    if (holding.home && homeNames.includes(holding.home)) setHome(holding.home);
    if (holding.investor) setInvestor(holding.investor);
    if (holding.sipDay) setSipDay(holding.sipDay);
    if (holding.maturityDate) setMaturityDate(holding.maturityDate);
    if (holding.interestRate) setInterestRate(String(holding.interestRate));
    setShowSuggestions(false);
  };

  const isPassiveAction = action === 'Update Value' || action === 'Redeem / Withdraw';

  const showMfSchedule =
    !isPassiveAction &&
    (assetClass === 'Mutual Fund (Index/Equity)' ||
      assetClass === 'PPF / EPF / NPS' ||
      assetClass === 'Other');

  const isFd = assetClass === 'Fixed Deposit (FD)';
  const isRd = assetClass === 'Recurring Deposit (RD)';
  const isSgb = assetClass === 'Gold / SGB' && goldSubType === 'SGB';
  const isRetirement = assetClass === 'PPF / EPF / NPS';

  const requiresFdTerms = isFd && !isPassiveAction;
  const requiresRdTerms = isRd && !isPassiveAction;

  const parsedRate = parseFloat(interestRate);
  const hasValidRate = Number.isFinite(parsedRate) && parsedRate > 0;

  const fdEstimate = useMemo(() => {
    if (!isFd || !hasValidRate || !maturityDate) return null;
    return estimateFdMaturity(numericAmount, parsedRate, date, maturityDate, fdPayoutType);
  }, [isFd, hasValidRate, maturityDate, numericAmount, parsedRate, date, fdPayoutType]);

  const rdEstimate = useMemo(() => {
    if (!isRd || !hasValidRate || !maturityDate) return null;
    return estimateRdMaturity(numericAmount, parsedRate, date, maturityDate);
  }, [isRd, hasValidRate, maturityDate, numericAmount, parsedRate, date]);

  // Step 1: Asset Class & Details validation
  const canAdvanceStep1 = schemeName.trim().length > 0;

  // Step 2: Home, Investor & Terms validation
  const canAdvanceStep2 = useMemo(() => {
    if (!home.trim() || !investor.trim()) return false;
    if (requiresFdTerms && (!hasValidRate || !maturityDate)) return false;
    if (requiresRdTerms && (!hasValidRate || !maturityDate || sipDay < 1 || sipDay > 31)) {
      return false;
    }
    return true;
  }, [home, investor, requiresFdTerms, requiresRdTerms, hasValidRate, maturityDate, sipDay]);

  // Step 3: Amount & Action validation
  const canAdvanceStep3 = numericAmount > 0;

  // Contextual action choices for Step 3 based on Asset Class
  const availableActions = useMemo<InvestmentAction[]>(() => {
    if (isFd || assetClass === 'Indian Stocks' || assetClass === 'Gold / SGB') {
      return ['Buy / Lump Sum', 'Redeem / Withdraw', 'Update Value'];
    }
    if (isRd) {
      return ['SIP Installment', 'Buy / Lump Sum', 'Redeem / Withdraw', 'Update Value'];
    }
    return INVESTMENT_ACTIONS;
  }, [isFd, isRd, assetClass]);

  const getActionDisplayLabel = (act: InvestmentAction): string => {
    if (isRd && act === 'SIP Installment') return 'Monthly RD Installment';
    if (isFd && act === 'Buy / Lump Sum') return 'Open / Deposit FD';
    if (assetClass === 'Indian Stocks' && act === 'Buy / Lump Sum') return 'Buy Shares';
    if (assetClass === 'Indian Stocks' && act === 'Redeem / Withdraw') return 'Sell Shares';
    return act;
  };

  const dynamicMetaSummary = useMemo(() => {
    const parts: string[] = [];

    if (assetClass === 'Mutual Fund (Index/Equity)') {
      parts.push(`Plan: ${mfPlan}`);
    } else if (assetClass === 'Indian Stocks') {
      const q = parseFloat(stockQuantity);
      const p = parseFloat(stockPricePerShare);
      if (Number.isFinite(q) && q > 0 && Number.isFinite(p) && p > 0) {
        parts.push(`Qty: ${q} shares @ ${formatINR(p)}`);
      } else if (Number.isFinite(q) && q > 0) {
        parts.push(`Qty: ${q} shares`);
      } else if (Number.isFinite(p) && p > 0) {
        parts.push(`Price: ${formatINR(p)}/share`);
      }
    } else if (assetClass === 'Fixed Deposit (FD)') {
      parts.push(`Payout: ${fdPayoutType}`);
      if (fdEstimate) {
        parts.push(`Est. Maturity: ${formatINR(fdEstimate.maturityValue)}`);
      }
    } else if (assetClass === 'Recurring Deposit (RD)') {
      if (rdEstimate) {
        parts.push(`Est. Maturity: ${formatINR(rdEstimate.maturityValue)} (${rdEstimate.months} mo)`);
      }
    } else if (assetClass === 'PPF / EPF / NPS') {
      parts.push(`Sub-type: ${retirementSubType}`);
      if (lockInMaturityYear.trim()) {
        parts.push(`Lock-in/Maturity Year: ${lockInMaturityYear.trim()}`);
      }
    } else if (assetClass === 'Gold / SGB') {
      parts.push(`Type: ${goldSubType}`);
      if (goldWeightGrams.trim()) {
        parts.push(`Weight: ${goldWeightGrams.trim()}g`);
      }
    }

    return parts;
  }, [
    assetClass,
    mfPlan,
    stockQuantity,
    stockPricePerShare,
    fdPayoutType,
    fdEstimate,
    rdEstimate,
    retirementSubType,
    lockInMaturityYear,
    goldSubType,
    goldWeightGrams,
  ]);

  const duplicateMatches = useMemo(
    () =>
      findDuplicateInvestments(existingInvestments, {
        date,
        home,
        assetClass,
        schemeName,
        action,
        amount: numericAmount,
      }),
    [existingInvestments, date, home, assetClass, schemeName, action, numericAmount]
  );

  useEffect(() => {
    setAwaitingDuplicateConfirm(false);
  }, [date, home, assetClass, schemeName, action, numericAmount]);

  const handleSave = async (bypassDuplicateCheck = false) => {
    if (!canAdvanceStep1 || !canAdvanceStep2 || !canAdvanceStep3 || isSaving) return;

    if (!bypassDuplicateCheck && duplicateMatches.length > 0 && !awaitingDuplicateConfirm) {
      triggerHaptic('error');
      setAwaitingDuplicateConfirm(true);
      warningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    const submissionKey = [
      'investment',
      date,
      normalizeText(home),
      normalizeText(schemeName),
      action,
      numericAmount.toFixed(2),
      normalizeText(note),
    ].join('|');
    if (!claimSaveSubmission(submissionKey)) return;

    setIsSaving(true);
    setAwaitingDuplicateConfirm(false);
    triggerHaptic('saveSuccess');

    const includeSipDay =
      !isPassiveAction &&
      (isRd || (showMfSchedule && scheduleMode === 'sip'));

    const includeMaturityAndRate = isFd || isRd || isSgb;

    const noteParts = [...dynamicMetaSummary];
    if (note.trim()) noteParts.push(note.trim());

    const record: InvestmentRecord = {
      id: createUuid(),
      date,
      time: time12h,
      home,
      investor,
      action,
      assetClass,
      schemeName: schemeName.trim(),
      folioPlatform: folioPlatform.trim(),
      amount: numericAmount,
      ...(includeSipDay ? { sipDay } : {}),
      ...(includeMaturityAndRate && maturityDate ? { maturityDate } : {}),
      ...(includeMaturityAndRate && hasValidRate
        ? { interestRate: Math.round(parsedRate * 100) / 100 }
        : {}),
      loggedBy,
      note: noteParts.join(' | '),
      source: 'Manual',
      createdAt: combineDateAndTimeToISO(date, time12h),
    };

    let succeeded = false;
    try {
      await onSave(record);
      succeeded = true;
      clearInvestmentWizardDraft();
      onClose();
    } finally {
      completeSaveSubmission(submissionKey, succeeded);
      setIsSaving(false);
    }
  };

  const stepTitles: Record<1 | 2 | 3 | 4, string> = {
    1: 'Asset Class & Details',
    2: isFd
      ? 'Home, Investor & FD Terms'
      : isRd
        ? 'Home, Investor & RD Terms'
        : isSgb
          ? 'Home, Investor & SGB Terms'
          : assetClass === 'Indian Stocks'
            ? 'Home & Investor'
            : 'Home, Investor & Schedule',
    3: 'Amount & Action',
    4: 'Summary & Save',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log Investment"
      className="fixed inset-0 z-50 bg-m3-bg flex flex-col max-w-md mx-auto w-full h-[100dvh]"
    >
      {/* Top Wizard Header — Single close button on right; Back arrow on left only for Steps 2–4 */}
      <header className="shrink-0 px-4 pt-3 pb-2.5 border-b border-m3-outline-variant/45 bg-m3-bg">
        <div className="flex items-center justify-between gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setStep((s) => (s - 1) as 1 | 2 | 3 | 4);
              }}
              aria-label="Previous step"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-[44px] -ml-2 shrink-0" aria-hidden="true" />
          )}

          <div className="text-center min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-primary">
              Step {step} of 4
            </p>
            <h2 className="font-display text-sm font-extrabold text-m3-on-surface truncate">
              {stepTitles[step]}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              handleExplicitClose();
            }}
            aria-label="Close wizard"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-m3-primary' : 'bg-m3-surface-highest'
              }`}
            />
          ))}
        </div>
      </header>

      {/* STEP 1: Asset Class & Details (Choose category & details FIRST) */}
      {step === 1 && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            {/* 2-Column Icon Grid for Asset Class */}
            <section className="space-y-2">
              <label className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Asset Class
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {INVESTMENT_ASSET_CLASSES.map((cls) => {
                  const meta = ASSET_CLASS_META[cls];
                  const Icon = meta.icon;
                  const selected = assetClass === cls;
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setAssetClass(cls);
                      }}
                      className={`p-3 rounded-2xl border text-left flex items-center gap-2.5 transition-all active:scale-[0.98] cursor-pointer min-h-[58px] ${
                        selected
                          ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-xs'
                          : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface hover:bg-m3-surface-low'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          selected ? 'bg-m3-primary text-m3-on-primary' : meta.tint
                        }`}
                      >
                        <Icon className="w-4 h-4" strokeWidth={2.2} />
                      </div>
                      <span className="font-display text-xs font-bold leading-snug line-clamp-2">
                        {meta.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Sub-Type / Plan / Payout Pills per Asset Class */}
            {assetClass === 'Mutual Fund (Index/Equity)' && (
              <section className="p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50 flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                  Plan
                </span>
                <div className="inline-flex p-1 rounded-full bg-m3-surface-container">
                  {(['Direct Growth', 'Regular'] as MutualFundPlan[]).map((plan) => (
                    <button
                      key={plan}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setMfPlan(plan);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-display font-bold transition-colors cursor-pointer ${
                        mfPlan === plan
                          ? 'bg-m3-primary text-m3-on-primary'
                          : 'text-m3-on-surface-variant'
                      }`}
                    >
                      {plan}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {assetClass === 'Fixed Deposit (FD)' && (
              <section className="space-y-2 p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50">
                <span className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                  Payout Type
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Cumulative', 'Monthly', 'Quarterly'] as FdPayoutType[]).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setFdPayoutType(pt);
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-display font-bold transition-colors cursor-pointer border ${
                        fdPayoutType === pt
                          ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                          : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface'
                      }`}
                    >
                      {pt}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {assetClass === 'PPF / EPF / NPS' && (
              <section className="space-y-2 p-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant/50">
                <span className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                  Scheme Type
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['PPF', 'EPF', 'NPS'] as RetirementSubType[]).map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setRetirementSubType(sub);
                      }}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-display font-bold transition-colors cursor-pointer border ${
                        retirementSubType === sub
                          ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                          : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {assetClass === 'Gold / SGB' && (
              <section className="space-y-3 p-3.5 rounded-2xl bg-m3-warning-container/25 border border-m3-warning/30">
                <div className="space-y-1.5">
                  <span className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                    Gold Type
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['SGB', 'Digital Gold', 'Physical Gold'] as GoldSubType[]).map((gt) => (
                      <button
                        key={gt}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setGoldSubType(gt);
                          if (gt === 'SGB' && !interestRate) {
                            setInterestRate('2.5');
                          }
                        }}
                        className={`min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-display font-bold transition-colors cursor-pointer border ${
                          goldSubType === gt
                            ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                            : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface'
                        }`}
                      >
                        {gt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="inv-gold-weight"
                    className="block text-xs font-bold text-m3-on-surface-variant"
                  >
                    Weight (Grams)
                  </label>
                  <input
                    id="inv-gold-weight"
                    type="number"
                    step="0.01"
                    min="0"
                    value={goldWeightGrams}
                    onChange={(e) => setGoldWeightGrams(e.target.value)}
                    placeholder="e.g., 8"
                    className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                  />
                </div>
              </section>
            )}

            {/* Dynamic Primary Identifier / Name Field with Autocomplete */}
            <section className="space-y-2 relative">
              <label
                htmlFor="inv-scheme-name"
                className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant"
              >
                {assetDetailsUi.nameLabel}
              </label>
              <input
                id="inv-scheme-name"
                type="text"
                value={schemeName}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                onChange={(e) => {
                  const val =
                    assetClass === 'Indian Stocks'
                      ? e.target.value.toUpperCase()
                      : e.target.value;
                  setSchemeName(val);
                  setShowSuggestions(true);
                }}
                placeholder={assetDetailsUi.namePlaceholder}
                className="w-full h-12 px-4 rounded-2xl bg-m3-surface border border-m3-outline-variant text-sm font-medium text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />

              {showSuggestions && matchingHoldings.length > 0 && (
                <div className="rounded-2xl bg-m3-surface border border-m3-outline-variant/70 shadow-lg overflow-hidden divide-y divide-m3-outline-variant/30">
                  <div className="px-3.5 py-1.5 bg-m3-surface-low text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                    Existing holdings
                  </div>
                  {matchingHoldings.map((h) => (
                    <button
                      key={h.key}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectExistingHolding(h);
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-m3-surface-high flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-m3-on-surface truncate">
                          {h.schemeName}
                        </p>
                        <p className="text-[11px] text-m3-on-surface-variant truncate">
                          {h.assetClass} · {h.home} · {h.investor}
                        </p>
                      </div>
                      <span className="text-xs font-bold text-m3-primary tabular-nums shrink-0">
                        {formatINR(h.currentValue)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Indian Stocks Quantity & Price per Share (auto-populates Amount in Step 3) */}
            {assetClass === 'Indian Stocks' && (
              <section className="space-y-2.5 p-3.5 rounded-2xl bg-m3-secondary-container/35 border border-m3-outline-variant/50">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="inv-stock-qty"
                      className="block text-xs font-bold text-m3-on-surface-variant"
                    >
                      Quantity (Shares)
                    </label>
                    <input
                      id="inv-stock-qty"
                      type="number"
                      step="1"
                      min="0"
                      value={stockQuantity}
                      onChange={(e) =>
                        handleStockQtyOrPriceChange(e.target.value, stockPricePerShare)
                      }
                      placeholder="e.g., 10"
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="inv-stock-price"
                      className="block text-xs font-bold text-m3-on-surface-variant"
                    >
                      Price per Share (₹)
                    </label>
                    <input
                      id="inv-stock-price"
                      type="number"
                      step="0.05"
                      min="0"
                      value={stockPricePerShare}
                      onChange={(e) =>
                        handleStockQtyOrPriceChange(stockQuantity, e.target.value)
                      }
                      placeholder="e.g., 3850"
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                    />
                  </div>
                </div>

                {parseFloat(stockQuantity) > 0 && parseFloat(stockPricePerShare) > 0 && (
                  <p className="text-xs font-semibold text-m3-primary tabular-nums">
                    Total pre-filled to {formatINR(numericAmount)} ({stockQuantity} ×{' '}
                    {formatINR(parseFloat(stockPricePerShare))})
                  </p>
                )}
              </section>
            )}

            {/* Dynamic Platform / Bank / Broker Field */}
            <section className="space-y-2">
              <label
                htmlFor="inv-folio-platform"
                className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant"
              >
                {assetDetailsUi.platformLabel}{' '}
                <span className="font-normal normal-case">(optional)</span>
              </label>
              <input
                id="inv-folio-platform"
                type="text"
                value={folioPlatform}
                onChange={(e) => setFolioPlatform(e.target.value)}
                placeholder={assetDetailsUi.platformPlaceholder}
                className="w-full h-12 px-4 rounded-2xl bg-m3-surface border border-m3-outline-variant text-sm font-medium text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {assetDetailsUi.chips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setFolioPlatform(chip);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      folioPlatform.toLowerCase() === chip.toLowerCase()
                        ? 'bg-m3-primary text-m3-on-primary'
                        : 'bg-m3-surface-container text-m3-on-surface-variant hover:bg-m3-surface-high'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </section>
          </div>

          <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg">
            <button
              type="button"
              disabled={!canAdvanceStep1}
              onClick={() => {
                triggerHaptic('selection');
                setStep(2);
              }}
              className={`w-full h-[52px] rounded-full font-display text-base font-bold inline-flex items-center justify-center gap-2 ${
                canAdvanceStep1
                  ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover cursor-pointer shadow-sm active:scale-[0.98] transition-all'
                  : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
              }`}
            >
              <span>Next: Home &amp; Terms</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </footer>
        </div>
      )}

      {/* STEP 2: Dynamic Home, Investor & Asset-Specific Terms */}
      {step === 2 && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            {/* Home Selector */}
            <section className="space-y-2">
              <label
                htmlFor="inv-home-select"
                className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant"
              >
                Home
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-m3-primary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="inv-home-select"
                  value={home}
                  onChange={(e) => {
                    triggerHaptic('selection');
                    setHome(e.target.value);
                  }}
                  className="w-full h-12 pl-10 pr-4 rounded-2xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                >
                  {homeNames.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </section>

            {/* Investor Pill Selector */}
            <section className="space-y-2">
              <label className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Investor
              </label>
              <div className="flex flex-wrap gap-2">
                {INVESTMENT_INVESTORS.map((inv) => {
                  const selected = investor === inv;
                  return (
                    <button
                      key={inv}
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setInvestor(inv);
                      }}
                      className={`min-h-[42px] px-3.5 py-2 rounded-full text-xs font-display font-bold transition-all cursor-pointer ${
                        selected
                          ? 'bg-m3-primary text-m3-on-primary shadow-xs'
                          : 'bg-m3-surface border border-m3-outline-variant/70 text-m3-on-surface hover:bg-m3-surface-high'
                      }`}
                    >
                      {inv}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Mutual Fund / PPF-EPF-NPS / Other: One-Time vs Monthly SIP */}
            {showMfSchedule && (
              <section className="space-y-3 p-4 rounded-2xl bg-m3-surface border border-m3-outline-variant/55">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                    Schedule
                  </span>
                  <div className="inline-flex p-1 rounded-full bg-m3-surface-container">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setScheduleMode('one-time');
                        if (action === 'SIP Installment') setAction('Buy / Lump Sum');
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        scheduleMode === 'one-time'
                          ? 'bg-m3-primary text-m3-on-primary'
                          : 'text-m3-on-surface-variant'
                      }`}
                    >
                      One-Time
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setScheduleMode('sip');
                        if (action === 'Buy / Lump Sum') setAction('SIP Installment');
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                        scheduleMode === 'sip'
                          ? 'bg-m3-primary text-m3-on-primary'
                          : 'text-m3-on-surface-variant'
                      }`}
                    >
                      Monthly SIP
                    </button>
                  </div>
                </div>

                {scheduleMode === 'sip' && (
                  <div className="space-y-1.5 pt-1">
                    <label
                      htmlFor="inv-sip-day"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      SIP Day of Month (1–31)
                    </label>
                    <select
                      id="inv-sip-day"
                      value={sipDay}
                      onChange={(e) => setSipDay(Number(e.target.value))}
                      className="w-full h-11 px-3.5 rounded-xl bg-m3-bg border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          Day {d} of every month
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </section>
            )}

            {/* PPF / EPF / NPS: Optional Lock-in / Maturity Year */}
            {isRetirement && (
              <section className="space-y-2 p-4 rounded-2xl bg-m3-secondary-container/35 border border-m3-outline-variant/45">
                <label
                  htmlFor="inv-lockin-year"
                  className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant"
                >
                  Lock-in / Maturity Year{' '}
                  <span className="font-normal normal-case">(optional)</span>
                </label>
                <input
                  id="inv-lockin-year"
                  type="number"
                  min="2025"
                  max="2090"
                  value={lockInMaturityYear}
                  onChange={(e) => setLockInMaturityYear(e.target.value)}
                  placeholder={retirementSubType === 'PPF' ? 'e.g., 2040' : 'e.g., 2048'}
                  className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold tabular-nums text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                />
              </section>
            )}

            {/* Fixed Deposit (FD): Required Interest Rate & Maturity Date */}
            {isFd && (
              <section className="space-y-3 p-4 rounded-2xl bg-m3-warning-container/35 border border-m3-warning/30">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-m3-warning">
                    FD Terms ({fdPayoutType})
                  </p>
                  {requiresFdTerms && (
                    <span className="text-[10px] font-bold uppercase text-m3-warning">
                      Required
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="inv-interest-rate"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      Interest Rate (% p.a.)
                    </label>
                    <input
                      id="inv-interest-rate"
                      type="number"
                      step="0.05"
                      min="0"
                      max="100"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      placeholder="e.g., 7.25"
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="inv-maturity-date"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      Maturity Date
                    </label>
                    <input
                      id="inv-maturity-date"
                      type="date"
                      value={maturityDate}
                      onChange={(e) => setMaturityDate(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                    />
                    {maturityDate && (
                      <p className="text-[11px] text-m3-on-surface-variant">
                        {formatDateDDMMYYYY(maturityDate)}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Recurring Deposit (RD): Required Monthly Debit Day, Interest Rate, Maturity Date */}
            {isRd && (
              <section className="space-y-3 p-4 rounded-2xl bg-m3-primary-container/35 border border-m3-primary/30">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-m3-primary">
                    Recurring Deposit Terms
                  </p>
                  {requiresRdTerms && (
                    <span className="text-[10px] font-bold uppercase text-m3-primary">
                      Required
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="inv-rd-debit-day"
                    className="block text-xs font-semibold text-m3-on-surface"
                  >
                    Monthly Debit Day (1–31)
                  </label>
                  <select
                    id="inv-rd-debit-day"
                    value={sipDay}
                    onChange={(e) => setSipDay(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        Day {d} of every month
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="inv-rd-rate"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      Interest Rate (% p.a.)
                    </label>
                    <input
                      id="inv-rd-rate"
                      type="number"
                      step="0.05"
                      min="0"
                      max="100"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      placeholder="e.g., 6.80"
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="inv-rd-maturity"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      Maturity Date
                    </label>
                    <input
                      id="inv-rd-maturity"
                      type="date"
                      value={maturityDate}
                      onChange={(e) => setMaturityDate(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                    />
                    {maturityDate && (
                      <p className="text-[11px] text-m3-on-surface-variant">
                        {formatDateDDMMYYYY(maturityDate)}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* SGB ONLY: 2.5% Fixed Interest & Maturity Date (Hidden for Digital / Physical Gold) */}
            {isSgb && (
              <section className="space-y-3 p-4 rounded-2xl bg-m3-warning-container/35 border border-m3-warning/30">
                <p className="font-display text-xs font-bold uppercase tracking-wider text-m3-warning">
                  Sovereign Gold Bond Terms
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="inv-sgb-rate"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      SGB Interest (% p.a.)
                    </label>
                    <input
                      id="inv-sgb-rate"
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={interestRate}
                      onChange={(e) => setInterestRate(e.target.value)}
                      placeholder="2.5"
                      className="w-full h-11 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant text-sm font-bold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="inv-sgb-maturity"
                      className="block text-xs font-semibold text-m3-on-surface"
                    >
                      Maturity Date
                    </label>
                    <input
                      id="inv-sgb-maturity"
                      type="date"
                      value={maturityDate}
                      onChange={(e) => setMaturityDate(e.target.value)}
                      className="w-full h-11 px-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                    />
                    {maturityDate && (
                      <p className="text-[11px] text-m3-on-surface-variant">
                        {formatDateDDMMYYYY(maturityDate)}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>

          <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg space-y-2">
            {!canAdvanceStep2 && (requiresFdTerms || requiresRdTerms) && (
              <p className="text-[11px] font-semibold text-m3-warning text-center">
                Enter Interest Rate (% p.a.) and Maturity Date to continue
              </p>
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setStep(1);
                }}
                className="h-[52px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!canAdvanceStep2}
                onClick={() => {
                  triggerHaptic('selection');
                  setStep(3);
                }}
                className={`flex-1 h-[52px] rounded-full font-display text-base font-bold inline-flex items-center justify-center gap-2 ${
                  canAdvanceStep2
                    ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover cursor-pointer shadow-sm'
                    : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
                }`}
              >
                <span>Next: Amount</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </footer>
        </div>
      )}

      {/* STEP 3: Amount & Action (After category & details are chosen) */}
      {step === 3 && (
        <div className="flex-1 flex flex-col justify-between px-4 pt-3 pb-4 select-none min-h-0">
          {/* Context summary chip + Contextual Action Pills */}
          <div className="space-y-2 shrink-0">
            <div className="px-3 py-1.5 rounded-full bg-m3-surface-low border border-m3-outline-variant/45 flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-m3-on-surface truncate">{schemeName}</span>
              <span className="text-m3-on-surface-variant shrink-0">
                {ASSET_CLASS_META[assetClass].short} · {home}
              </span>
            </div>

            <div
              className={`grid gap-1.5 p-1.5 rounded-2xl bg-m3-surface-container ${
                availableActions.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {availableActions.map((act) => {
                const active = action === act;
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setAction(act);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-xl text-[11px] font-display font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-m3-primary text-m3-on-primary shadow-xs'
                        : 'text-m3-on-surface-variant hover:text-m3-on-surface'
                    }`}
                  >
                    {getActionDisplayLabel(act)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Oversized INR Display + Live Maturity Estimate for FD / RD */}
          <div className="flex-1 flex flex-col items-center justify-center py-2 min-h-[104px]">
            <p className="text-xs font-medium text-m3-on-surface-variant mb-1">
              {action === 'Update Value'
                ? 'Enter latest total market value'
                : action === 'Redeem / Withdraw'
                  ? 'Amount redeemed / withdrawn'
                  : isRd
                    ? 'Monthly RD installment amount'
                    : isFd
                      ? 'Fixed deposit principal amount'
                      : 'Investment amount'}
            </p>
            <div className="flex items-baseline justify-center gap-2 max-w-full px-2">
              <span className="font-display text-3xl font-bold text-m3-primary">₹</span>
              <span
                className={`font-display font-extrabold tracking-tight tabular-nums leading-none ${amountSizeClass} ${
                  canAdvanceStep3 ? 'text-m3-on-surface' : 'text-m3-outline/60'
                }`}
              >
                {formattedAmount}
              </span>
            </div>

            {/* Live Maturity Estimate Banner for FD / RD */}
            {fdEstimate && !isPassiveAction && (
              <div className="mt-2 px-3 py-1.5 rounded-full bg-m3-warning-container/45 border border-m3-warning/30 inline-flex items-center gap-1.5 text-[11px] font-bold text-m3-on-surface tabular-nums">
                <Sparkles className="w-3.5 h-3.5 text-m3-warning shrink-0" />
                <span>
                  Est. Maturity: {formatINR(fdEstimate.maturityValue)} (+
                  {formatINR(fdEstimate.interestEarned)})
                </span>
              </div>
            )}

            {rdEstimate && !isPassiveAction && (
              <div className="mt-2 px-3 py-1.5 rounded-full bg-m3-primary-container/55 border border-m3-primary/30 inline-flex items-center gap-1.5 text-[11px] font-bold text-m3-on-primary-container tabular-nums">
                <Sparkles className="w-3.5 h-3.5 text-m3-primary shrink-0" />
                <span>
                  Est. Maturity ({rdEstimate.months}m): {formatINR(rdEstimate.maturityValue)}
                </span>
              </div>
            )}

            <div className="mt-2 min-h-[30px] flex items-center justify-center gap-2 flex-wrap">
              {canAdvanceStep3 ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setRawAmount('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-m3-primary hover:underline px-2.5 py-1 rounded-full cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Clear
                </button>
              ) : (
                QUICK_INVEST_AMOUNTS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => handleKeyPress(`SET:${amt}`)}
                    className="px-2.5 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-secondary-container text-xs font-semibold tabular-nums active:scale-95 transition-all cursor-pointer"
                  >
                    ₹{amt.toLocaleString('en-IN')}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* 3x4 Custom Keypad */}
          <div className="w-full space-y-2.5 shrink-0">
            <div className="grid grid-cols-3 gap-2">
              {KEYPAD_KEYS.map((key) => {
                const isBackspace = key === 'BACKSPACE';
                const isDot = key === '.';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleKeyPress(key)}
                    aria-label={
                      isBackspace ? 'Delete last digit' : isDot ? 'Decimal point' : `Digit ${key}`
                    }
                    className={`h-[52px] sm:h-[56px] rounded-[20px] flex items-center justify-center font-display text-2xl font-bold tabular-nums transition-all active:scale-[0.94] cursor-pointer ${
                      isBackspace
                        ? 'bg-m3-surface-high text-m3-on-surface'
                        : isDot
                          ? 'bg-m3-surface-container text-m3-on-surface'
                          : 'bg-m3-surface text-m3-on-surface shadow-[0_1px_2px_rgba(0,40,40,0.06)]'
                    }`}
                  >
                    {isBackspace ? <Delete className="w-6 h-6" strokeWidth={2.2} /> : key}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setStep(2);
                }}
                className="h-[52px] px-4 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={!canAdvanceStep3}
                onClick={() => {
                  triggerHaptic('selection');
                  setStep(4);
                }}
                className={`flex-1 h-[52px] rounded-full font-display text-base font-bold flex items-center justify-center gap-2 transition-all ${
                  canAdvanceStep3
                    ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover active:scale-[0.98] shadow-sm cursor-pointer'
                    : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
                }`}
              >
                <span>Review &amp; Save</span>
                <ArrowRight className="w-5 h-5" strokeWidth={2.4} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: Summary & Save */}
      {step === 4 && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {duplicateMatches.length > 0 && (
              <div ref={warningRef}>
                <DuplicateWarningBanner
                  matches={duplicateMatches}
                  entityLabel="investment"
                  awaitingConfirm={awaitingDuplicateConfirm}
                  onCancel={() => {
                    triggerHaptic('selection');
                    setAwaitingDuplicateConfirm(false);
                  }}
                  onSaveAnyway={() => void handleSave(true)}
                  isSaving={isSaving}
                />
              </div>
            )}

            {/* Receipt Card */}
            <section className="rounded-[26px] bg-m3-surface border border-m3-outline-variant/60 overflow-hidden">
              <div className="p-4 bg-m3-primary-container/45 flex items-center justify-between gap-3">
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-m3-primary text-m3-on-primary text-[11px] font-bold">
                    {getActionDisplayLabel(action)}
                  </span>
                  <div className="font-display text-3xl font-extrabold text-m3-on-surface tabular-nums mt-1">
                    {formatINR(numericAmount)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setStep(3);
                  }}
                  className="px-3 py-1.5 rounded-full bg-m3-surface text-m3-primary text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </button>
              </div>

              <div className="p-4 divide-y divide-m3-outline-variant/35 text-sm">
                <div className="py-2.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                      {assetDetailsUi.nameLabel}
                    </p>
                    <p className="font-display font-bold text-m3-on-surface mt-0.5">
                      {schemeName}
                    </p>
                    <p className="text-xs text-m3-on-surface-variant">
                      {assetClass}
                      {folioPlatform ? ` · ${folioPlatform}` : ''}
                    </p>
                    {dynamicMetaSummary.length > 0 && (
                      <p className="text-xs text-m3-primary font-semibold mt-0.5">
                        {dynamicMetaSummary.join(' · ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-xs font-bold text-m3-primary hover:underline shrink-0 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>

                <div className="py-2.5 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                      Home &amp; Investor
                    </p>
                    <p className="font-semibold text-m3-on-surface mt-0.5">
                      {home} · {investor}
                    </p>
                    {!isPassiveAction && isRd && (
                      <p className="text-xs text-m3-primary font-semibold mt-0.5">
                        Monthly Debit Day · Day {sipDay}
                      </p>
                    )}
                    {showMfSchedule && scheduleMode === 'sip' && (
                      <p className="text-xs text-m3-primary font-semibold mt-0.5">
                        Monthly SIP · Day {sipDay}
                      </p>
                    )}
                    {(isFd || isRd || isSgb) && (maturityDate || interestRate) && (
                      <p className="text-xs text-m3-on-surface-variant mt-0.5">
                        {maturityDate ? `Matures ${formatDateDDMMYYYY(maturityDate)}` : ''}
                        {maturityDate && interestRate ? ' · ' : ''}
                        {interestRate ? `${interestRate}% p.a.` : ''}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="text-xs font-bold text-m3-primary hover:underline shrink-0 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            </section>

            {/* Editable Split Date & Time */}
            <section className="p-4 rounded-2xl bg-m3-surface border border-m3-outline-variant/55 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="inv-date"
                    className="flex items-center gap-1.5 text-xs font-bold text-m3-on-surface-variant"
                  >
                    <Calendar className="w-3.5 h-3.5 text-m3-primary" />
                    Date
                  </label>
                  <input
                    id="inv-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                  />
                  <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
                    {formatDateDDMMYYYY(date)}
                  </p>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="inv-time"
                    className="flex items-center gap-1.5 text-xs font-bold text-m3-on-surface-variant"
                  >
                    <Clock className="w-3.5 h-3.5 text-m3-primary" />
                    Time
                  </label>
                  <input
                    id="inv-time"
                    type="time"
                    step="1"
                    value={time12HourToHtml24(time12h)}
                    onChange={(e) => setTime12h(html24ToTime12Hour(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold text-m3-on-surface focus:outline-none focus:border-m3-primary"
                  />
                  <p className="text-[11px] text-m3-on-surface-variant tabular-nums">{time12h}</p>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="inv-note"
                  className="block text-xs font-bold text-m3-on-surface-variant"
                >
                  Additional Note <span className="font-normal">(optional)</span>
                </label>
                <input
                  id="inv-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add goal, certificate ref, or remarks..."
                  className="w-full h-11 px-3.5 rounded-xl bg-m3-bg border border-m3-outline-variant text-sm text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                />
              </div>
            </section>
          </div>

          <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg flex items-center gap-3">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="h-[52px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave(false)}
              className="flex-1 h-[52px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-base font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <Banknote className="w-5 h-5 animate-pulse" />
              ) : (
                <Check className="w-5 h-5" strokeWidth={2.5} />
              )}
              <span>
                {isSaving
                  ? 'Saving...'
                  : awaitingDuplicateConfirm
                    ? 'Save Anyway'
                    : 'Save Investment'}
              </span>
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
