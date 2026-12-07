import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Delete,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DEBT_PAYMENT_TYPES,
  type DebtPaymentRecord,
  type DebtPaymentType,
  type DebtRecord,
} from '../types/expense';
import { useBackHandler } from '../utils/backNavigation';
import {
  claimSaveSubmission,
  completeSaveSubmission,
  findDuplicateDebtPayments,
  normalizeText,
} from '../utils/duplicateGuard';
import { formatDateDDMMYYYY, formatINR, formatRawINRDisplay, getLocalDateString } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import {
  combineDateAndTimeToISO,
  createUuid,
  estimatePaymentSplit,
  getCurrentTime12Hour,
  html24ToTime12Hour,
  time12HourToHtml24,
} from '../utils/portfolioMath';
import {
  clearDebtPaymentDraft,
  loadDebtPaymentDraft,
  saveDebtPaymentDraft,
} from '../utils/sessionDrafts';
import { DuplicateWarningBanner } from './DuplicateWarningBanner';

interface DebtPaymentWizardProps {
  activeLoans: DebtRecord[];
  existingPayments?: DebtPaymentRecord[];
  initialLoanId?: string;
  initialPaymentType?: DebtPaymentType;
  loggedBy: string;
  onClose: () => void;
  onSave: (payment: DebtPaymentRecord, updatedLoan: DebtRecord) => Promise<void> | void;
}

const KEYPAD_KEYS = [
  '1', '2', '3',
  '4', '5', '6',
  '7', '8', '9',
  '.', '0', 'BACKSPACE',
];

export function DebtPaymentWizard({
  activeLoans,
  existingPayments = [],
  initialLoanId,
  initialPaymentType = 'Regular EMI',
  loggedBy,
  onClose,
  onSave,
}: DebtPaymentWizardProps) {
  const [awaitingDuplicateConfirm, setAwaitingDuplicateConfirm] = useState(false);
  const warningRef = useRef<HTMLDivElement | null>(null);
  const restoredDraft = useMemo(() => {
    const saved = loadDebtPaymentDraft();
    if (!saved) return null;
    if (initialLoanId && saved.selectedLoanId && saved.selectedLoanId !== initialLoanId) {
      return null;
    }
    return saved;
  }, [initialLoanId]);

  const [step, setStep] = useState<1 | 2 | 3>(restoredDraft?.step || 1);
  const [selectedLoanId, setSelectedLoanId] = useState<string>(
    restoredDraft?.selectedLoanId || initialLoanId || activeLoans[0]?.id || ''
  );
  const [paymentType, setPaymentType] = useState<DebtPaymentType>(
    restoredDraft?.paymentType || initialPaymentType
  );

  const selectedLoan = useMemo(
    () => activeLoans.find((l) => l.id === selectedLoanId) || activeLoans[0] || null,
    [activeLoans, selectedLoanId]
  );

  const [rawAmount, setRawAmount] = useState<string>(() => {
    if (restoredDraft) return restoredDraft.rawAmount;
    const loan = activeLoans.find((l) => l.id === initialLoanId) || activeLoans[0];
    if (!loan) return '';
    if (initialPaymentType === 'Full Closure') return String(loan.currentOutstanding);
    if (initialPaymentType === 'Regular EMI' && loan.monthlyEmi > 0) return String(loan.monthlyEmi);
    return '';
  });

  const [splitOpen, setSplitOpen] = useState<boolean>(restoredDraft?.splitOpen ?? false);
  const [manualSplit, setManualSplit] = useState<boolean>(restoredDraft?.manualSplit ?? false);
  const [principalInput, setPrincipalInput] = useState<string>(
    restoredDraft?.principalInput ?? '0'
  );
  const [interestInput, setInterestInput] = useState<string>(
    restoredDraft?.interestInput ?? '0'
  );

  // Count as Expense toggle is OFF by default per spec
  const [countAsExpense, setCountAsExpense] = useState<boolean>(
    restoredDraft?.countAsExpense ?? false
  );
  const [date, setDate] = useState<string>(restoredDraft?.date || getLocalDateString());
  const [time12h, setTime12h] = useState<string>(
    restoredDraft?.time12h || getCurrentTime12Hour()
  );
  const [note, setNote] = useState<string>(restoredDraft?.note ?? '');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    saveDebtPaymentDraft({
      step,
      selectedLoanId,
      paymentType,
      rawAmount,
      splitOpen,
      manualSplit,
      principalInput,
      interestInput,
      countAsExpense,
      date,
      time12h,
      note,
    });
  }, [
    step,
    selectedLoanId,
    paymentType,
    rawAmount,
    splitOpen,
    manualSplit,
    principalInput,
    interestInput,
    countAsExpense,
    date,
    time12h,
    note,
  ]);

  const handleExplicitClose = () => {
    clearDebtPaymentDraft();
    onClose();
  };

  useBackHandler(true, () => {
    triggerHaptic('stepBack');
    if (step > 1) {
      setStep((prev) => (prev - 1) as 1 | 2 | 3);
    } else {
      handleExplicitClose();
    }
  });

  const numericTotal = useMemo(() => {
    const parsed = parseFloat(rawAmount);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
  }, [rawAmount]);

  // Auto-update estimated split whenever total/loan/paymentType changes unless manually overridden
  useEffect(() => {
    if (!selectedLoan || manualSplit) return;
    const est = estimatePaymentSplit(selectedLoan, numericTotal, paymentType);
    setPrincipalInput(String(est.principal));
    setInterestInput(String(est.interest));
  }, [selectedLoan, numericTotal, paymentType, manualSplit]);

  const handleSelectLoan = (loanId: string) => {
    triggerHaptic('selection');
    setSelectedLoanId(loanId);
    setManualSplit(false);
    const loan = activeLoans.find((l) => l.id === loanId);
    if (!loan) return;
    if (paymentType === 'Full Closure') {
      setRawAmount(String(loan.currentOutstanding));
    } else if (paymentType === 'Regular EMI' && loan.monthlyEmi > 0) {
      setRawAmount(String(loan.monthlyEmi));
    }
  };

  const handleSelectPaymentType = (type: DebtPaymentType) => {
    triggerHaptic('selection');
    setPaymentType(type);
    setManualSplit(false);
    if (!selectedLoan) return;
    if (type === 'Full Closure') {
      setRawAmount(String(selectedLoan.currentOutstanding));
    } else if (type === 'Regular EMI' && selectedLoan.monthlyEmi > 0) {
      setRawAmount(String(selectedLoan.monthlyEmi));
    }
  };

  const handleKeyPress = (key: string) => {
    triggerHaptic('selection');
    setManualSplit(false);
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

  const principalValue = useMemo(() => {
    const p = parseFloat(principalInput);
    return Number.isFinite(p) && p >= 0 ? Math.round(p * 100) / 100 : 0;
  }, [principalInput]);

  const interestValue = useMemo(() => {
    const i = parseFloat(interestInput);
    return Number.isFinite(i) && i >= 0 ? Math.round(i * 100) / 100 : 0;
  }, [interestInput]);

  const projectedOutstanding = useMemo(() => {
    if (!selectedLoan) return 0;
    if (paymentType === 'Full Closure') return 0;
    return Math.max(
      0,
      Math.round((selectedLoan.currentOutstanding - principalValue) * 100) / 100
    );
  }, [selectedLoan, paymentType, principalValue]);

  const formattedDisplay = formatRawINRDisplay(rawAmount);
  const amountSizeClass =
    formattedDisplay.length > 10
      ? 'text-3xl'
      : formattedDisplay.length > 8
        ? 'text-4xl'
        : 'text-[2.9rem]';

  const duplicateMatches = useMemo(
    () =>
      findDuplicateDebtPayments(existingPayments, {
        loanId: selectedLoan?.id || '',
        date,
        totalPaid: numericTotal,
        paymentType,
      }),
    [existingPayments, selectedLoan?.id, date, numericTotal, paymentType]
  );

  useEffect(() => {
    setAwaitingDuplicateConfirm(false);
  }, [selectedLoan?.id, date, numericTotal, paymentType]);

  const handleSave = async (bypassDuplicateCheck = false) => {
    if (!selectedLoan || numericTotal <= 0 || isSaving) return;

    if (!bypassDuplicateCheck && duplicateMatches.length > 0 && !awaitingDuplicateConfirm) {
      triggerHaptic('error');
      setAwaitingDuplicateConfirm(true);
      warningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    const submissionKey = [
      'debt_payment',
      selectedLoan.id,
      date,
      paymentType,
      numericTotal.toFixed(2),
      normalizeText(note),
    ].join('|');
    if (!claimSaveSubmission(submissionKey)) return;

    setIsSaving(true);
    setAwaitingDuplicateConfirm(false);
    triggerHaptic('saveSuccess');

    const effectivePrincipal =
      paymentType === 'Full Closure'
        ? selectedLoan.currentOutstanding
        : Math.min(selectedLoan.currentOutstanding, principalValue);
    const nextOutstanding = Math.max(
      0,
      Math.round((selectedLoan.currentOutstanding - effectivePrincipal) * 100) / 100
    );

    const updatedLoan: DebtRecord = {
      ...selectedLoan,
      currentOutstanding: nextOutstanding,
      status: nextOutstanding <= 0 ? 'Closed' : 'Active',
    };

    const paymentId = createUuid();
    const payment: DebtPaymentRecord = {
      id: paymentId,
      date,
      time: time12h,
      loanId: selectedLoan.id,
      loanName: selectedLoan.loanName,
      home: selectedLoan.home,
      paymentType,
      totalPaid: numericTotal,
      principalComponent: effectivePrincipal,
      interestComponent: interestValue,
      countAsExpense,
      ...(countAsExpense ? { linkedExpenseId: createUuid() } : {}),
      loggedBy,
      note: note.trim(),
      source: 'Manual',
      createdAt: combineDateAndTimeToISO(date, time12h),
    };

    let succeeded = false;
    try {
      await onSave(payment, updatedLoan);
      succeeded = true;
      clearDebtPaymentDraft();
      onClose();
    } finally {
      completeSaveSubmission(submissionKey, succeeded);
      setIsSaving(false);
    }
  };

  const stepTitles: Record<1 | 2 | 3, string> = {
    1: 'Loan & Payment Type',
    2: 'Amount & Principal Split',
    3: 'Expense Link & Save',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Log Debt Payment"
      className="fixed inset-0 z-50 bg-m3-bg flex flex-col max-w-md mx-auto w-full h-[100dvh]"
    >
      <header className="shrink-0 px-4 pt-3 pb-2.5 border-b border-m3-outline-variant/45 bg-m3-bg">
        <div className="flex items-center justify-between gap-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setStep((s) => (s - 1) as 1 | 2 | 3);
              }}
              aria-label="Previous step"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-high cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-[44px] -ml-2 shrink-0" aria-hidden="true" />
          )}

          <div className="text-center min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-primary">
              Step {step} of 3
            </p>
            <h2 className="font-display text-sm font-extrabold text-m3-on-surface truncate">
              {stepTitles[step]}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleExplicitClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-colors ${
                s <= step ? 'bg-m3-primary' : 'bg-m3-surface-highest'
              }`}
            />
          ))}
        </div>
      </header>

      {/* STEP 1: Loan & Payment Type */}
      {step === 1 && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            <section className="space-y-2">
              <label className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Select Active Loan
              </label>
              <div className="space-y-2">
                {activeLoans.map((loan) => {
                  const selected = selectedLoan?.id === loan.id;
                  return (
                    <button
                      key={loan.id}
                      type="button"
                      onClick={() => handleSelectLoan(loan.id)}
                      className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        selected
                          ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-xs'
                          : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-sm font-extrabold truncate">
                            {loan.loanName}
                          </p>
                          <p className="text-[11px] opacity-80">
                            {loan.lender} · {loan.home} · {loan.interestRate}% p.a.
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-display text-sm font-extrabold tabular-nums">
                            {formatINR(loan.currentOutstanding)}
                          </p>
                          <p className="text-[11px] opacity-80 tabular-nums">
                            EMI {formatINR(loan.monthlyEmi)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2">
              <label className="block font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Payment Type
              </label>
              <div className="grid grid-cols-1 gap-2">
                {DEBT_PAYMENT_TYPES.map((type) => {
                  const active = paymentType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => handleSelectPaymentType(type)}
                      className={`min-h-[46px] px-4 py-2.5 rounded-2xl border text-left font-display text-xs font-bold flex items-center justify-between cursor-pointer transition-all ${
                        active
                          ? 'bg-m3-primary text-m3-on-primary border-m3-primary'
                          : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface'
                      }`}
                    >
                      <span>{type}</span>
                      {active && <Check className="w-4 h-4" strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg">
            <button
              type="button"
              disabled={!selectedLoan}
              onClick={() => {
                triggerHaptic('selection');
                setStep(2);
              }}
              className={`w-full h-[52px] rounded-full font-display text-base font-bold inline-flex items-center justify-center gap-2 ${
                selectedLoan
                  ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover cursor-pointer shadow-sm'
                  : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
              }`}
            >
              <span>Next: Enter Amount</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </footer>
        </div>
      )}

      {/* STEP 2: Amount & Collapsible Principal/Interest Split */}
      {step === 2 && selectedLoan && (
        <div className="flex-1 flex flex-col justify-between px-4 pt-3 pb-4 select-none min-h-0 overflow-y-auto">
          {/* Amount Display */}
          <div className="flex flex-col items-center justify-center py-2">
            <p className="text-xs font-semibold text-m3-on-surface-variant">
              {selectedLoan.loanName} · {paymentType}
            </p>
            <div className="flex items-baseline justify-center gap-2 mt-1">
              <span className="font-display text-3xl font-bold text-m3-primary">₹</span>
              <span
                className={`font-display font-extrabold tracking-tight tabular-nums leading-none ${amountSizeClass} ${
                  numericTotal > 0 ? 'text-m3-on-surface' : 'text-m3-outline/60'
                }`}
              >
                {formattedDisplay}
              </span>
            </div>

            <div className="mt-2 flex items-center gap-2">
              {selectedLoan.monthlyEmi > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setManualSplit(false);
                    setRawAmount(String(selectedLoan.monthlyEmi));
                  }}
                  className="px-2.5 py-1 rounded-full bg-m3-surface-container text-[11px] font-bold text-m3-on-surface cursor-pointer"
                >
                  EMI {formatINR(selectedLoan.monthlyEmi)}
                </button>
              )}
              {numericTotal > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setManualSplit(false);
                    setRawAmount('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-m3-primary hover:underline px-2 py-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Principal / Interest Split */}
          <div className="my-2 rounded-2xl bg-m3-surface border border-m3-outline-variant/55 overflow-hidden shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setSplitOpen((o) => !o);
              }}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-m3-on-surface cursor-pointer"
            >
              <span className="tabular-nums">
                Principal: {formatINR(principalValue)} · Interest: {formatINR(interestValue)}
              </span>
              {splitOpen ? (
                <ChevronUp className="w-4 h-4 text-m3-on-surface-variant shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-m3-on-surface-variant shrink-0" />
              )}
            </button>

            {splitOpen && (
              <div className="px-3.5 pb-3 pt-1 grid grid-cols-2 gap-2.5 border-t border-m3-outline-variant/35">
                <div className="space-y-1">
                  <label
                    htmlFor="debt-principal-split"
                    className="block text-[11px] font-bold text-m3-on-surface-variant"
                  >
                    Principal (₹)
                  </label>
                  <input
                    id="debt-principal-split"
                    type="number"
                    step="0.01"
                    min="0"
                    value={principalInput}
                    onChange={(e) => {
                      setManualSplit(true);
                      setPrincipalInput(e.target.value);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold tabular-nums text-m3-on-surface"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="debt-interest-split"
                    className="block text-[11px] font-bold text-m3-on-surface-variant"
                  >
                    Interest (₹)
                  </label>
                  <input
                    id="debt-interest-split"
                    type="number"
                    step="0.01"
                    min="0"
                    value={interestInput}
                    onChange={(e) => {
                      setManualSplit(true);
                      setInterestInput(e.target.value);
                    }}
                    className="w-full h-10 px-2.5 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold tabular-nums text-m3-on-surface"
                  />
                </div>
              </div>
            )}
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
                    aria-label={isBackspace ? 'Delete last digit' : isDot ? 'Decimal point' : `Digit ${key}`}
                    className={`h-[52px] rounded-[20px] flex items-center justify-center font-display text-2xl font-bold tabular-nums transition-all active:scale-[0.94] cursor-pointer ${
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

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="h-[50px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="button"
                disabled={numericTotal <= 0}
                onClick={() => {
                  triggerHaptic('selection');
                  setStep(3);
                }}
                className={`flex-1 h-[50px] rounded-full font-display text-base font-bold inline-flex items-center justify-center gap-2 ${
                  numericTotal > 0
                    ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover cursor-pointer shadow-sm'
                    : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
                }`}
              >
                <span>Next: Summary</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Expense Integration & Summary */}
      {step === 3 && selectedLoan && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {duplicateMatches.length > 0 && (
              <div ref={warningRef}>
                <DuplicateWarningBanner
                  matches={duplicateMatches}
                  entityLabel="payment"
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

            {/* Payment Summary Card */}
            <section className="rounded-[24px] bg-m3-surface border border-m3-outline-variant/60 overflow-hidden">
              <div className="p-4 bg-m3-primary-container/45">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-m3-primary text-m3-on-primary text-[11px] font-bold">
                  {paymentType}
                </span>
                <p className="font-display text-3xl font-extrabold text-m3-on-surface tabular-nums mt-1">
                  {formatINR(numericTotal)}
                </p>
                <p className="text-xs font-semibold text-m3-on-surface-variant mt-0.5">
                  {selectedLoan.loanName} · {selectedLoan.home}
                </p>
              </div>

              <div className="p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-m3-on-surface-variant">Principal Deducted</span>
                  <strong className="text-m3-on-surface tabular-nums">
                    {formatINR(
                      paymentType === 'Full Closure'
                        ? selectedLoan.currentOutstanding
                        : Math.min(selectedLoan.currentOutstanding, principalValue)
                    )}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-m3-on-surface-variant">Interest Component</span>
                  <strong className="text-m3-on-surface tabular-nums">
                    {formatINR(interestValue)}
                  </strong>
                </div>
                <div className="pt-2 border-t border-m3-outline-variant/40 flex justify-between">
                  <span className="font-bold text-m3-on-surface">New Outstanding Balance</span>
                  <strong className="font-display text-sm text-m3-primary tabular-nums">
                    {formatINR(projectedOutstanding)}
                    {projectedOutstanding <= 0 ? ' (Closed)' : ''}
                  </strong>
                </div>
              </div>
            </section>

            {/* Count as Expense in Ledger Toggle (OFF by default) */}
            <section className="p-4 rounded-2xl bg-m3-surface border border-m3-outline-variant/55">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-m3-on-surface">
                    Count as Expense in Ledger?
                  </p>
                  <p className="text-xs text-m3-on-surface-variant mt-0.5 leading-relaxed">
                    {countAsExpense
                      ? 'Will also create a linked Debt / EMI row in Ledger.'
                      : 'Off by default so EMIs do not distort daily safe-to-spend budgets.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={countAsExpense}
                  onClick={() => {
                    triggerHaptic('selection');
                    setCountAsExpense((v) => !v);
                  }}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    countAsExpense ? 'bg-m3-primary' : 'bg-m3-surface-highest'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      countAsExpense ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Editable Date, Time & Note */}
            <section className="p-4 rounded-2xl bg-m3-surface border border-m3-outline-variant/55 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="debt-pay-date"
                    className="flex items-center gap-1.5 text-xs font-bold text-m3-on-surface-variant"
                  >
                    <Calendar className="w-3.5 h-3.5 text-m3-primary" />
                    Date
                  </label>
                  <input
                    id="debt-pay-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold text-m3-on-surface"
                  />
                  <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
                    {formatDateDDMMYYYY(date)}
                  </p>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="debt-pay-time"
                    className="flex items-center gap-1.5 text-xs font-bold text-m3-on-surface-variant"
                  >
                    <Clock className="w-3.5 h-3.5 text-m3-primary" />
                    Time
                  </label>
                  <input
                    id="debt-pay-time"
                    type="time"
                    step="1"
                    value={time12HourToHtml24(time12h)}
                    onChange={(e) => setTime12h(html24ToTime12Hour(e.target.value))}
                    className="w-full h-11 px-3 rounded-xl bg-m3-bg border border-m3-outline-variant text-xs font-bold text-m3-on-surface"
                  />
                  <p className="text-[11px] text-m3-on-surface-variant tabular-nums">{time12h}</p>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="debt-pay-note"
                  className="block text-xs font-bold text-m3-on-surface-variant"
                >
                  Note <span className="font-normal">(optional)</span>
                </label>
                <input
                  id="debt-pay-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="UTR reference, bonus prepayment note..."
                  className="w-full h-11 px-3.5 rounded-xl bg-m3-bg border border-m3-outline-variant text-sm text-m3-on-surface"
                />
              </div>
            </section>
          </div>

          <footer className="shrink-0 p-4 border-t border-m3-outline-variant/45 bg-m3-bg flex items-center gap-3">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="h-[52px] px-5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave(false)}
              className="flex-1 h-[52px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-base font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              <Check className="w-5 h-5" strokeWidth={2.5} />
              <span>
                {isSaving
                  ? 'Saving...'
                  : awaitingDuplicateConfirm
                    ? 'Save Anyway'
                    : 'Save Payment'}
              </span>
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
