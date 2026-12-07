import { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Edit3,
  Landmark,
  Menu,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  DebtPaymentRecord,
  DebtPaymentType,
  DebtRecord,
  DebtStatus,
  HomeConfig,
} from '../types/expense';
import { formatDateDDMMYYYY, formatINR } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import { computeDebtSummary } from '../utils/portfolioMath';
import {
  clearAddLoanDraft,
  clearDebtPaymentDraft,
  loadAddLoanDraft,
  loadAppSessionState,
  loadDebtPaymentDraft,
  patchAppSessionState,
} from '../utils/sessionDrafts';
import { AddLoanModal } from './AddLoanModal';
import { DebtPaymentWizard } from './DebtPaymentWizard';

interface DebtsModuleProps {
  userName: string;
  homes: HomeConfig[];
  debts: DebtRecord[];
  debtPayments: DebtPaymentRecord[];
  onOpenMenu: () => void;
  onCreateDebt: (loan: DebtRecord) => Promise<void> | void;
  onUpdateDebt: (loan: DebtRecord) => Promise<void> | void;
  onDeleteDebt: (loan: DebtRecord) => Promise<void> | void;
  onLogDebtPayment: (payment: DebtPaymentRecord, updatedLoan: DebtRecord) => Promise<void> | void;
}

export function DebtsModule({
  userName,
  homes,
  debts,
  debtPayments,
  onOpenMenu,
  onCreateDebt,
  onUpdateDebt,
  onDeleteDebt,
  onLogDebtPayment,
}: DebtsModuleProps) {
  const [selectedHome, setSelectedHome] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<DebtStatus>('Active');
  const [loanModalOpen, setLoanModalOpen] = useState<boolean>(() => {
    const saved = loadAppSessionState();
    return Boolean(saved.debtsLoanModalOpen && loadAddLoanDraft());
  });
  const [editingLoanId, setEditingLoanId] = useState<string | null>(() => {
    const saved = loadAppSessionState();
    if (!saved.debtsLoanModalOpen || !loadAddLoanDraft()) return null;
    return saved.debtsEditingLoanId ?? null;
  });
  const [paymentModalState, setPaymentModalState] = useState<{
    open: boolean;
    loanId?: string;
    paymentType?: DebtPaymentType;
  }>(() => {
    const saved = loadAppSessionState();
    if (saved.debtsPaymentModal?.open && loadDebtPaymentDraft()) {
      return saved.debtsPaymentModal;
    }
    return { open: false };
  });
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [confirmDeleteLoanId, setConfirmDeleteLoanId] = useState<string | null>(null);

  const editingLoan = useMemo(
    () => (editingLoanId ? debts.find((d) => d.id === editingLoanId) || null : null),
    [debts, editingLoanId]
  );

  const homeOptions = useMemo(() => {
    const names = homes.map((h) => h.name).filter(Boolean);
    return ['All', ...(names.length > 0 ? names : ['JKB', 'Shyams', 'MDPKM'])];
  }, [homes]);

  const homeFilteredDebts = useMemo(() => {
    if (selectedHome === 'All') return debts;
    return debts.filter((d) => d.home === selectedHome);
  }, [debts, selectedHome]);

  const summary = useMemo(() => computeDebtSummary(homeFilteredDebts), [homeFilteredDebts]);

  const visibleDebts = useMemo(() => {
    return homeFilteredDebts
      .filter((d) => d.status === selectedStatus)
      .sort((a, b) => b.currentOutstanding - a.currentOutstanding);
  }, [homeFilteredDebts, selectedStatus]);

  const activeLoansForPayment = useMemo(
    () => debts.filter((d) => d.status === 'Active' && d.currentOutstanding > 0),
    [debts]
  );

  const paymentsByLoanId = useMemo(() => {
    const map = new Map<string, DebtPaymentRecord[]>();
    for (const p of debtPayments) {
      const list = map.get(p.loanId) || [];
      list.push(p);
      map.set(p.loanId, list);
    }
    return map;
  }, [debtPayments]);

  const openAddLoanModal = (loan: DebtRecord | null = null) => {
    triggerHaptic('selection');
    clearAddLoanDraft();
    const targetId = loan?.id ?? null;
    setEditingLoanId(targetId);
    setLoanModalOpen(true);
    patchAppSessionState({ debtsLoanModalOpen: true, debtsEditingLoanId: targetId });
  };

  const closeAddLoanModal = () => {
    setLoanModalOpen(false);
    setEditingLoanId(null);
    patchAppSessionState({ debtsLoanModalOpen: false, debtsEditingLoanId: null });
  };

  const openPaymentWizard = (loanId: string, paymentType: DebtPaymentType) => {
    triggerHaptic('selection');
    clearDebtPaymentDraft();
    const nextState = { open: true, loanId, paymentType };
    setPaymentModalState(nextState);
    patchAppSessionState({ debtsPaymentModal: nextState });
  };

  const closePaymentWizard = () => {
    setPaymentModalState({ open: false });
    patchAppSessionState({ debtsPaymentModal: { open: false } });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-m3-bg">
      {/* Unified Top Header */}
      <header className="shrink-0 px-4 pt-3 pb-3 border-b border-m3-outline-variant/45 bg-m3-bg">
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
                Debts
              </h1>
              <p className="text-xs font-medium text-m3-on-surface-variant truncate">
                {userName} · Admin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddLoanModal(null)}
            className="h-10 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0 shadow-xs"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>Add Loan</span>
          </button>
        </div>
      </header>

      {/* Scrollable Debts Workspace */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
        {/* Top 3 KPI Cards */}
        <section className="space-y-2.5" aria-label="Debt overview">
          <div className="p-4 rounded-[24px] bg-m3-surface border border-m3-outline-variant/55 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Total Outstanding Principal
              </p>
              <p className="font-display text-2xl font-extrabold text-m3-on-surface tabular-nums mt-1">
                {formatINR(summary.totalOutstanding)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-m3-error-container/60 text-m3-error flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3.5 rounded-[22px] bg-m3-surface border border-m3-outline-variant/55">
              <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                Total Monthly EMI
              </p>
              <p className="font-display text-lg font-extrabold text-m3-primary tabular-nums mt-1">
                {formatINR(summary.totalMonthlyEmi)}
                <span className="text-xs font-semibold opacity-75">/mo</span>
              </p>
            </div>

            <div className="p-3.5 rounded-[22px] bg-m3-secondary-container/55 border border-m3-outline-variant/40">
              <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-secondary-container/80">
                Est. Debt-Free Date
              </p>
              <p className="font-display text-lg font-extrabold text-m3-on-secondary-container mt-1">
                {summary.estimatedDebtFreeDate}
              </p>
            </div>
          </div>
        </section>

        {/* Home & Status Filters */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {homeOptions.map((h) => {
              const active = selectedHome === h;
              return (
                <button
                  key={h}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setSelectedHome(h);
                  }}
                  className={`h-9 px-3.5 rounded-full text-xs font-display font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-m3-primary text-m3-on-primary shadow-xs'
                      : 'bg-m3-surface border border-m3-outline-variant/60 text-m3-on-surface-variant'
                  }`}
                >
                  {h}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-m3-surface-container">
            {(['Active', 'Closed'] as DebtStatus[]).map((status) => {
              const active = selectedStatus === status;
              const count = homeFilteredDebts.filter((d) => d.status === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setSelectedStatus(status);
                  }}
                  className={`h-9 rounded-full text-xs font-display font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-m3-surface text-m3-on-surface shadow-xs'
                      : 'text-m3-on-surface-variant'
                  }`}
                >
                  {status} ({count})
                </button>
              );
            })}
          </div>
        </section>

        {/* Loan Cards */}
        <section className="space-y-3 pb-6">
          {visibleDebts.length === 0 ? (
            <div className="p-6 rounded-[26px] bg-m3-surface border border-m3-outline-variant/55 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center mx-auto">
                {selectedStatus === 'Closed' ? (
                  <CheckCircle2 className="w-6 h-6" />
                ) : (
                  <CreditCard className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold text-m3-on-surface">
                  {selectedStatus === 'Active' ? 'No active loans' : 'No closed loans yet'}
                </h3>
                <p className="text-xs text-m3-on-surface-variant mt-1 max-w-xs mx-auto">
                  {selectedStatus === 'Active'
                    ? 'Add home loans, vehicle loans, credit card EMIs, or interest-free hand loans to track payoff progress.'
                    : 'Loans automatically move to Closed when their outstanding principal reaches ₹0.'}
                </p>
              </div>
              {selectedStatus === 'Active' && (
                <button
                  type="button"
                  onClick={() => openAddLoanModal(null)}
                  className="h-10 px-4 rounded-full bg-m3-primary text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Loan
                </button>
              )}
            </div>
          ) : (
            visibleDebts.map((loan) => {
              const paidAmount = Math.max(0, loan.originalPrincipal - loan.currentOutstanding);
              const paidPercent =
                loan.originalPrincipal > 0
                  ? Math.min(100, Math.max(0, (paidAmount / loan.originalPrincipal) * 100))
                  : 0;
              const loanPayments = paymentsByLoanId.get(loan.id) || [];
              const isExpanded = expandedLoanId === loan.id;
              const isConfirmDelete = confirmDeleteLoanId === loan.id;
              const isStepUpLoan =
                loan.debtType === 'Informal / Hand Loan' && loan.note.includes('Step-Up EMI');
              const isFlexibleHandLoan =
                loan.debtType === 'Informal / Hand Loan' && loan.monthlyEmi <= 0;

              return (
                <article
                  key={loan.id}
                  className="rounded-[24px] bg-m3-surface border border-m3-outline-variant/55 overflow-hidden"
                >
                  <div className="p-4 space-y-3">
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="font-display text-sm font-extrabold text-m3-on-surface">
                            {loan.loanName}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-m3-surface-container text-[10px] font-bold text-m3-on-surface-variant">
                            {loan.debtType}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-m3-on-surface-variant mt-0.5">
                          {loan.lender} · {loan.home} · {loan.borrower}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-display text-base font-extrabold text-m3-on-surface tabular-nums">
                          {formatINR(loan.currentOutstanding)}
                        </p>
                        <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
                          of {formatINR(loan.originalPrincipal)}
                        </p>
                      </div>
                    </div>

                    {/* Visual Progress Bar (% Paid Off or % Credit Used for Credit Card) */}
                    {loan.debtType === 'Credit Card EMI' ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-m3-primary tabular-nums">
                            {loan.originalPrincipal > 0
                              ? `${Math.min(100, (loan.currentOutstanding / loan.originalPrincipal) * 100).toFixed(1)}% Used`
                              : '0% Used'}
                          </span>
                          <span className="text-m3-on-surface-variant tabular-nums">
                            Avail: {formatINR(Math.max(0, loan.originalPrincipal - loan.currentOutstanding))}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-m3-surface-highest overflow-hidden">
                          <div
                            className="h-full rounded-full bg-m3-primary transition-all duration-300"
                            style={{
                              width: `${
                                loan.originalPrincipal > 0
                                  ? Math.min(100, (loan.currentOutstanding / loan.originalPrincipal) * 100)
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-m3-primary tabular-nums">
                            {paidPercent.toFixed(1)}% Paid Off
                          </span>
                          <span className="text-m3-on-surface-variant tabular-nums">
                            {formatINR(paidAmount)} cleared
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-m3-surface-highest overflow-hidden">
                          <div
                            className="h-full rounded-full bg-m3-primary transition-all duration-300"
                            style={{ width: `${paidPercent}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Loan Terms Strip */}
                    {loan.debtType === 'Credit Card EMI' ? (
                      <div className="grid grid-cols-3 gap-2 bg-m3-surface-low px-3 py-2 rounded-xl text-[11px]">
                        <div>
                          <span className="text-m3-on-surface-variant block">Card APR</span>
                          <strong className="text-m3-on-surface tabular-nums">
                            {loan.interestRate === 0 ? '0% No-Cost' : `${loan.interestRate}% p.a.`}
                          </strong>
                        </div>
                        <div>
                          <span className="text-m3-on-surface-variant block">Available Limit</span>
                          <strong className="text-m3-on-surface tabular-nums">
                            {formatINR(Math.max(0, loan.originalPrincipal - loan.currentOutstanding))}
                          </strong>
                        </div>
                        <div>
                          <span className="text-m3-on-surface-variant block">Statement</span>
                          <strong className="text-m3-on-surface inline-flex items-center gap-1 tabular-nums">
                            <CalendarClock className="w-3 h-3 text-m3-primary" />
                            {formatDateDDMMYYYY(loan.startDate)}
                          </strong>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2 bg-m3-surface-low px-3 py-2 rounded-xl text-[11px]">
                        <div>
                          <span className="text-m3-on-surface-variant block">Interest</span>
                          <strong className="text-m3-on-surface tabular-nums">
                            {loan.interestRate}% p.a.
                          </strong>
                        </div>
                        <div>
                          <span className="text-m3-on-surface-variant block">
                            {isStepUpLoan
                              ? 'Step-Up EMI'
                              : loan.monthlyEmi > 0
                                ? 'Monthly EMI'
                                : 'Repayment'}
                          </span>
                          <strong className="text-m3-on-surface tabular-nums">
                            {loan.monthlyEmi > 0
                              ? formatINR(loan.monthlyEmi)
                              : loan.debtType === 'Gold Loan'
                                ? 'Bullet'
                                : 'Flexible'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-m3-on-surface-variant block">
                            {loan.monthlyEmi > 0 ? 'Next EMI' : 'Tenure'}
                          </span>
                          <strong className="text-m3-on-surface inline-flex items-center gap-1 tabular-nums">
                            {loan.monthlyEmi > 0 ? (
                              <>
                                <CalendarClock className="w-3 h-3 text-m3-primary" />
                                Day {loan.emiDay}
                              </>
                            ) : loan.tenureMonths > 0 ? (
                              `${loan.tenureMonths} mo`
                            ) : (
                              'Random / Any'
                            )}
                          </strong>
                        </div>
                      </div>
                    )}

                    {loan.note && (
                      <p className="text-[11px] text-m3-on-surface-variant leading-snug">
                        {loan.note}
                      </p>
                    )}

                    {/* Action Row: Active loans get payment shortcuts tailored to repayment mode */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {loan.status === 'Active' && (
                        isFlexibleHandLoan ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                openPaymentWizard(loan.id, 'Extra Prepayment (Principal)')
                              }
                              className="flex-1 min-w-[132px] h-9 px-3 rounded-full bg-m3-primary text-m3-on-primary font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Log Flexible Payment
                            </button>

                            <button
                              type="button"
                              onClick={() => openPaymentWizard(loan.id, 'Full Closure')}
                              className="flex-1 min-w-[100px] h-9 px-3 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              Full Closure
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openPaymentWizard(loan.id, 'Regular EMI')}
                              className="flex-1 min-w-[118px] h-9 px-3 rounded-full bg-m3-primary text-m3-on-primary font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isStepUpLoan ? 'Log Step-Up EMI' : 'Log Regular EMI'}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                openPaymentWizard(loan.id, 'Extra Prepayment (Principal)')
                              }
                              className="flex-1 min-w-[112px] h-9 px-3 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              Log Prepayment
                            </button>
                          </>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => openAddLoanModal(loan)}
                        aria-label="Edit loan"
                        className="h-9 w-9 rounded-full bg-m3-surface-container text-m3-on-surface-variant hover:text-m3-on-surface flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setExpandedLoanId(isExpanded ? null : loan.id);
                        }}
                        aria-label={isExpanded ? 'Hide payment history' : 'Show payment history'}
                        className="h-9 px-2.5 rounded-full bg-m3-surface-low text-m3-on-surface-variant text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <span>{loanPayments.length}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Payment History + Delete Loan */}
                  {isExpanded && (
                    <div className="border-t border-m3-outline-variant/40 bg-m3-surface-low/60 px-4 py-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
                          Payment History ({loanPayments.length})
                        </span>
                        {isConfirmDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteLoanId(null)}
                              className="px-2 py-1 rounded-full bg-m3-surface-container text-[11px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('delete');
                                setConfirmDeleteLoanId(null);
                                void onDeleteDebt(loan);
                              }}
                              className="px-2.5 py-1 rounded-full bg-m3-error text-white text-[11px] font-bold cursor-pointer"
                            >
                              Delete Loan
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLoanId(loan.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-m3-error hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </div>

                      {loanPayments.length === 0 ? (
                        <p className="text-xs text-m3-on-surface-variant">
                          No payments logged for this loan yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {loanPayments.map((p) => (
                            <div
                              key={p.id}
                              className="p-2.5 rounded-xl bg-m3-surface border border-m3-outline-variant/35 text-xs flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-m3-on-surface">
                                  {p.paymentType} ·{' '}
                                  <span className="tabular-nums">{formatINR(p.totalPaid)}</span>
                                </p>
                                <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
                                  P: {formatINR(p.principalComponent)} · I:{' '}
                                  {formatINR(p.interestComponent)}
                                  {p.countAsExpense ? ' · In Ledger' : ''}
                                </p>
                              </div>
                              <span className="text-[11px] text-m3-on-surface-variant tabular-nums shrink-0">
                                {formatDateDDMMYYYY(p.date)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      </main>

      {loanModalOpen && (!editingLoanId || editingLoan !== null) && (
        <AddLoanModal
          homes={homes}
          existingDebts={debts}
          editingLoan={editingLoan}
          onClose={closeAddLoanModal}
          onSave={async (loan, isEdit) => {
            if (isEdit) await onUpdateDebt(loan);
            else await onCreateDebt(loan);
          }}
        />
      )}

      {paymentModalState.open && activeLoansForPayment.length > 0 && (
        <DebtPaymentWizard
          activeLoans={activeLoansForPayment}
          existingPayments={debtPayments}
          initialLoanId={paymentModalState.loanId}
          initialPaymentType={paymentModalState.paymentType}
          loggedBy={userName}
          onClose={closePaymentWizard}
          onSave={onLogDebtPayment}
        />
      )}
    </div>
  );
}
