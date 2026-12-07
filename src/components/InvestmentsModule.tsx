import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Menu,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  INVESTMENT_ASSET_CLASSES,
  type HomeConfig,
  type InvestmentAssetClass,
  type InvestmentRecord,
} from '../types/expense';
import { formatDateDDMMYYYY, formatINR } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import {
  computePortfolioSummary,
  computeUpcomingInvestmentAlerts,
  type InvestmentHoldingSummary,
} from '../utils/portfolioMath';
import {
  clearInvestmentWizardDraft,
  loadAppSessionState,
  loadInvestmentWizardDraft,
  patchAppSessionState,
} from '../utils/sessionDrafts';
import { InvestmentWizard, type InvestmentWizardPrefill } from './InvestmentWizard';

interface InvestmentsModuleProps {
  userName: string;
  homes: HomeConfig[];
  investments: InvestmentRecord[];
  onOpenMenu: () => void;
  onCreateInvestment: (record: InvestmentRecord) => Promise<void> | void;
  onDeleteInvestment: (record: InvestmentRecord) => Promise<void> | void;
}

export function InvestmentsModule({
  userName,
  homes,
  investments,
  onOpenMenu,
  onCreateInvestment,
  onDeleteInvestment,
}: InvestmentsModuleProps) {
  const [selectedHome, setSelectedHome] = useState<string>('All');
  const [selectedAssetClass, setSelectedAssetClass] = useState<'All' | InvestmentAssetClass>('All');
  const [wizardOpen, setWizardOpen] = useState<boolean>(() => {
    const savedSession = loadAppSessionState();
    return Boolean(savedSession.investmentsWizardOpen && loadInvestmentWizardDraft());
  });
  const [wizardPrefill, setWizardPrefill] = useState<InvestmentWizardPrefill | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const homeOptions = useMemo(() => {
    const names = homes.map((h) => h.name).filter(Boolean);
    return ['All', ...(names.length > 0 ? names : ['JKB', 'Shyams', 'MDPKM'])];
  }, [homes]);

  const fullPortfolio = useMemo(() => computePortfolioSummary(investments), [investments]);

  const filteredRecords = useMemo(() => {
    return investments.filter((rec) => {
      if (selectedHome !== 'All' && rec.home !== selectedHome) return false;
      if (selectedAssetClass !== 'All' && rec.assetClass !== selectedAssetClass) return false;
      return true;
    });
  }, [investments, selectedHome, selectedAssetClass]);

  const portfolio = useMemo(() => computePortfolioSummary(filteredRecords), [filteredRecords]);
  const upcomingAlerts = useMemo(
    () => computeUpcomingInvestmentAlerts(portfolio.holdings),
    [portfolio.holdings]
  );

  const openWizard = (prefill: InvestmentWizardPrefill | null = null) => {
    triggerHaptic('selection');
    if (prefill) clearInvestmentWizardDraft();
    setWizardPrefill(prefill);
    setWizardOpen(true);
    patchAppSessionState({ investmentsWizardOpen: true });
  };

  const openQuickAction = (
    holding: InvestmentHoldingSummary,
    kind: 'sip' | 'update' | 'redeem'
  ) => {
    openWizard({
      action:
        kind === 'sip'
          ? holding.sipDay
            ? 'SIP Installment'
            : 'Buy / Lump Sum'
          : kind === 'update'
            ? 'Update Value'
            : 'Redeem / Withdraw',
      assetClass: holding.assetClass,
      schemeName: holding.schemeName,
      folioPlatform: holding.folioPlatform,
      home: holding.home,
      investor: holding.investor,
      amount: kind === 'sip' && holding.activeSipAmount > 0 ? holding.activeSipAmount : undefined,
      sipDay: holding.sipDay,
      maturityDate: holding.maturityDate,
      interestRate: holding.interestRate,
      startStep: 3,
    });
  };

  const isPositiveGain = portfolio.overallGainLoss >= 0;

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
                Investments
              </h1>
              <p className="text-xs font-medium text-m3-on-surface-variant truncate">
                {userName} · Admin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openWizard(null)}
            className="h-10 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0 shadow-xs"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>Add Investment</span>
          </button>
        </div>
      </header>

      {/* Scrollable Portfolio Workspace */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
        {/* Top 4 KPI Cards */}
        <section className="grid grid-cols-2 gap-2.5" aria-label="Portfolio summary">
          <div className="p-3.5 rounded-[22px] bg-m3-surface border border-m3-outline-variant/55">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
              Total Invested
            </p>
            <p className="font-display text-lg font-extrabold text-m3-on-surface tabular-nums mt-1">
              {formatINR(portfolio.totalInvested)}
            </p>
          </div>

          <div className="p-3.5 rounded-[22px] bg-m3-surface border border-m3-outline-variant/55">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
              Current Value
            </p>
            <p className="font-display text-lg font-extrabold text-m3-primary tabular-nums mt-1">
              {formatINR(portfolio.currentValue)}
            </p>
          </div>

          <div className="p-3.5 rounded-[22px] bg-m3-surface border border-m3-outline-variant/55">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-surface-variant">
              Overall Gain/Loss
            </p>
            <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
              <span
                className={`font-display text-base font-extrabold tabular-nums inline-flex items-center gap-0.5 ${
                  isPositiveGain ? 'text-emerald-700 dark:text-emerald-400' : 'text-m3-error'
                }`}
              >
                {isPositiveGain ? (
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 shrink-0" />
                )}
                {formatINR(Math.abs(portfolio.overallGainLoss))}
              </span>
              <span
                className={`text-[11px] font-bold tabular-nums ${
                  isPositiveGain ? 'text-emerald-700 dark:text-emerald-400' : 'text-m3-error'
                }`}
              >
                ({isPositiveGain ? '+' : ''}
                {portfolio.overallGainLossPercent.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-[22px] bg-m3-secondary-container/55 border border-m3-outline-variant/40">
            <p className="text-[11px] font-bold uppercase tracking-wider text-m3-on-secondary-container/80">
              Monthly SIP
            </p>
            <p className="font-display text-lg font-extrabold text-m3-on-secondary-container tabular-nums mt-1">
              {formatINR(portfolio.monthlySipCommitment)}
              <span className="text-xs font-semibold opacity-75">/mo</span>
            </p>
          </div>
        </section>

        {/* Home Filter Bar */}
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
                      : 'bg-m3-surface border border-m3-outline-variant/60 text-m3-on-surface-variant hover:text-m3-on-surface'
                  }`}
                >
                  {h}
                </button>
              );
            })}
          </div>

          {/* Asset Class Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {(['All', ...INVESTMENT_ASSET_CLASSES] as const).map((cls) => {
              const active = selectedAssetClass === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setSelectedAssetClass(cls);
                  }}
                  className={`h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-m3-secondary-container text-m3-on-secondary-container border border-m3-primary/30'
                      : 'bg-m3-surface-container/70 text-m3-on-surface-variant hover:bg-m3-surface-high'
                  }`}
                >
                  {cls}
                </button>
              );
            })}
          </div>
        </section>

        {/* Upcoming SIPs & Maturities Banner */}
        {upcomingAlerts.length > 0 && (
          <section className="p-3.5 rounded-[22px] bg-m3-warning-container/45 border border-m3-warning/35 space-y-2.5">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-m3-warning shrink-0" />
              <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-m3-on-surface">
                Upcoming SIPs & Maturities ({upcomingAlerts.length})
              </h2>
            </div>

            <div className="space-y-2">
              {upcomingAlerts.map((alert) => {
                const matchingHolding = portfolio.holdings.find(
                  (h) => h.schemeName === alert.schemeName
                );
                return (
                  <div
                    key={alert.id}
                    className="p-2.5 rounded-2xl bg-m3-surface/90 border border-m3-outline-variant/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-m3-on-surface truncate">
                        {alert.schemeName}
                      </p>
                      <p className="text-[11px] text-m3-on-surface-variant">
                        {alert.kind === 'sip' ? 'SIP' : 'Maturity'} · {alert.dueDateLabel} ·{' '}
                        <span className="font-bold text-m3-on-surface tabular-nums">
                          {formatINR(alert.amount)}
                        </span>
                      </p>
                    </div>
                    {alert.kind === 'sip' && matchingHolding && (
                      <button
                        type="button"
                        onClick={() => openQuickAction(matchingHolding, 'sip')}
                        className="px-2.5 py-1.5 rounded-full bg-m3-primary text-m3-on-primary text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Log SIP
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Holdings List Grouped by Scheme Name */}
        <section className="space-y-2.5 pb-6">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant">
              Holdings ({portfolio.holdings.length})
            </h2>
            {selectedHome !== 'All' || selectedAssetClass !== 'All' ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedHome('All');
                  setSelectedAssetClass('All');
                }}
                className="text-xs font-bold text-m3-primary hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            ) : null}
          </div>

          {portfolio.holdings.length === 0 ? (
            <div className="p-6 rounded-[26px] bg-m3-surface border border-m3-outline-variant/55 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center mx-auto">
                <TrendingUp className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-base font-extrabold text-m3-on-surface">
                  {investments.length === 0 ? 'No investments logged yet' : 'No matching holdings'}
                </h3>
                <p className="text-xs text-m3-on-surface-variant mt-1 max-w-xs mx-auto">
                  {investments.length === 0
                    ? 'Track Mutual Funds, Indian Stocks, FDs, RDs, PPF/EPF/NPS, and Gold/SGB with Google Sheets sync.'
                    : 'Try clearing the Home or Asset Class filters to see your full portfolio.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openWizard(null)}
                className="h-10 px-4 rounded-full bg-m3-primary text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add First Investment
              </button>
            </div>
          ) : (
            portfolio.holdings.map((holding) => {
              const isExpanded = expandedKey === holding.key;
              const positive = holding.gainLoss >= 0;

              return (
                <article
                  key={holding.key}
                  className="rounded-[24px] bg-m3-surface border border-m3-outline-variant/55 overflow-hidden"
                >
                  <div className="p-4 space-y-3">
                    {/* Header Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-extrabold text-m3-on-surface leading-snug">
                          {holding.schemeName}
                        </h3>
                        <p className="text-[11px] font-medium text-m3-on-surface-variant mt-0.5">
                          {holding.assetClass}
                          {holding.folioPlatform ? ` · ${holding.folioPlatform}` : ''}
                        </p>
                        <p className="text-[11px] text-m3-on-surface-variant mt-0.5">
                          {holding.home} · {holding.investor}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-display text-base font-extrabold text-m3-on-surface tabular-nums">
                          {formatINR(holding.currentValue)}
                        </p>
                        <p
                          className={`text-[11px] font-bold tabular-nums ${
                            positive ? 'text-emerald-700 dark:text-emerald-400' : 'text-m3-error'
                          }`}
                        >
                          {positive ? '+' : '-'}
                          {formatINR(Math.abs(holding.gainLoss))} ({positive ? '+' : ''}
                          {holding.gainLossPercent.toFixed(1)}%)
                        </p>
                      </div>
                    </div>

                    {/* Metadata Row */}
                    <div className="flex items-center justify-between text-xs text-m3-on-surface-variant bg-m3-surface-low px-3 py-2 rounded-xl">
                      <span>
                        Invested:{' '}
                        <strong className="text-m3-on-surface tabular-nums">
                          {formatINR(holding.netInvested)}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock className="w-3.5 h-3.5 text-m3-primary" />
                        {holding.sipDay
                          ? `SIP Day ${holding.sipDay}`
                          : holding.maturityDate
                            ? `Mat: ${formatDateDDMMYYYY(holding.maturityDate)}`
                            : `${holding.entryCount} ${holding.entryCount === 1 ? 'entry' : 'entries'}`}
                      </span>
                    </div>

                    {/* Quick Action Buttons */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => openQuickAction(holding, 'sip')}
                        className="flex-1 min-w-[92px] h-9 px-2.5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        SIP / Top-Up
                      </button>

                      <button
                        type="button"
                        onClick={() => openQuickAction(holding, 'update')}
                        className="flex-1 min-w-[92px] h-9 px-2.5 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-[11px] font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Update Value
                      </button>

                      <button
                        type="button"
                        onClick={() => openQuickAction(holding, 'redeem')}
                        className="h-9 px-3 rounded-full bg-m3-surface-container text-m3-on-surface-variant hover:text-m3-on-surface font-display text-[11px] font-bold active:scale-95 transition-all cursor-pointer"
                      >
                        Redeem
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          setExpandedKey(isExpanded ? null : holding.key);
                        }}
                        aria-label={isExpanded ? 'Hide entries' : 'Show entries'}
                        className="h-9 w-9 rounded-full bg-m3-surface-low text-m3-on-surface-variant flex items-center justify-center cursor-pointer shrink-0"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expandable Entry History */}
                  {isExpanded && (
                    <div className="border-t border-m3-outline-variant/40 bg-m3-surface-low/60 divide-y divide-m3-outline-variant/30">
                      {holding.entries.map((entry) => {
                        const isConfirming = confirmDeleteId === entry.id;
                        return (
                          <div
                            key={entry.id}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-m3-on-surface">
                                {entry.action} ·{' '}
                                <span className="tabular-nums">{formatINR(entry.amount)}</span>
                              </p>
                              <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
                                {formatDateDDMMYYYY(entry.date)} {entry.time}
                                {entry.note ? ` · ${entry.note}` : ''}
                              </p>
                            </div>

                            {isConfirming ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-full bg-m3-surface-container text-[11px] font-bold text-m3-on-surface cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('delete');
                                    setConfirmDeleteId(null);
                                    void onDeleteInvestment(entry);
                                  }}
                                  className="px-2.5 py-1 rounded-full bg-m3-error text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  triggerHaptic('selection');
                                  setConfirmDeleteId(entry.id);
                                }}
                                aria-label="Delete investment entry"
                                className="p-2 rounded-full text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/40 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      </main>

      {wizardOpen && (
        <InvestmentWizard
          homes={homes}
          existingHoldings={fullPortfolio.holdings}
          existingInvestments={investments}
          loggedBy={userName}
          prefill={wizardPrefill}
          onClose={() => {
            setWizardOpen(false);
            setWizardPrefill(null);
            patchAppSessionState({ investmentsWizardOpen: false });
          }}
          onSave={onCreateInvestment}
        />
      )}
    </div>
  );
}
