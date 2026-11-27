import { ArrowLeft, ArrowRight, Building2, Check, HeartHandshake, Home } from 'lucide-react';
import type { HomeConfig, Household } from '../types/expense';
import { formatINR, type HomeAllowanceSummary } from '../utils/finance';

interface StepHouseholdProps {
  homes: HomeConfig[];
  selectedHome: Household;
  homeSummaries: Record<string, HomeAllowanceSummary>;
  onSelectHome: (home: Household) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepHousehold({
  homes,
  selectedHome,
  homeSummaries,
  onSelectHome,
  onBack,
  onNext,
}: StepHouseholdProps) {
  const getHomeIcon = (home: HomeConfig, index: number) => {
    if (home.id === 'own-home' || index === 0) return Home;
    if (home.id === 'parents-home' || home.name.toLowerCase().includes('parent')) {
      return HeartHandshake;
    }
    return Building2;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-3 pb-4">
      <div className="flex-1 min-h-0 overflow-y-auto pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-m3-on-surface mb-1">
          Which household?
        </h1>
        <p className="text-sm text-m3-on-surface-variant mb-4">
          Previewing live daily allowance after this expense.
        </p>

        <div className="space-y-3">
          {homes.map((home, idx) => {
            const summary = homeSummaries[home.name];
            if (!summary) return null;

            const isSelected = selectedHome === home.name;
            const Icon = getHomeIcon(home, idx);
            const isOverDaily = summary.dailyAllowance < 0;
            const isOverMonthly = summary.remainingBudget < 0;

            return (
              <button
                key={home.id}
                type="button"
                onClick={() => onSelectHome(home.name)}
                className={`w-full text-left p-5 rounded-[26px] border transition-all duration-150 active:scale-[0.98] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isSelected
                    ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-sm'
                    : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface hover:bg-m3-surface-low'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-m3-primary text-m3-on-primary'
                          : 'bg-m3-surface-container text-m3-primary'
                      }`}
                    >
                      <Icon className="w-5 h-5" strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-lg font-bold leading-tight truncate">
                        {home.name}
                      </div>
                      <div
                        className={`text-xs mt-0.5 tabular-nums ${
                          isSelected
                            ? 'text-m3-on-primary-container/80'
                            : 'text-m3-on-surface-variant'
                        }`}
                      >
                        Monthly budget: {formatINR(summary.monthlyBudget)}
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full bg-m3-primary text-m3-on-primary flex items-center justify-center shrink-0"
                    >
                      <Check className="w-4 h-4" strokeWidth={3} />
                    </span>
                  )}
                </div>

                {/* Budget utilization track */}
                <div className="mt-4">
                  <div className="w-full h-2 rounded-full bg-black/8 dark:bg-white/15 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isOverMonthly ? 'bg-m3-error' : 'bg-m3-primary'
                      }`}
                      style={{ width: `${Math.min(100, summary.percentUsed)}%` }}
                    />
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-xs tabular-nums">
                    <span
                      className={
                        isOverDaily
                          ? 'font-bold text-m3-error'
                          : isSelected
                            ? 'font-bold text-m3-on-primary-container'
                            : 'font-semibold text-m3-primary'
                      }
                    >
                      {isOverDaily
                        ? `${formatINR(Math.abs(summary.dailyAllowance))} over today`
                        : `${formatINR(summary.dailyAllowance)} left today`}
                    </span>

                    <span
                      className={
                        isOverMonthly
                          ? 'font-semibold text-m3-error'
                          : isSelected
                            ? 'text-m3-on-primary-container/80'
                            : 'text-m3-on-surface-variant'
                      }
                    >
                      {isOverMonthly
                        ? `${formatINR(Math.abs(summary.remainingBudget))} over cycle`
                        : `${formatINR(summary.remainingBudget)} left in cycle`}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Navigation */}
      <div className="pt-2.5 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="h-[50px] px-5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          className="flex-1 h-[50px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <span>Next</span>
          <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
