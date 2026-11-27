import { AlertTriangle, ArrowLeftRight, Bell, BellRing, Settings } from 'lucide-react';
import type { Household, UserRole, WizardStep } from '../types/expense';
import { formatINR, type HomeAllowanceSummary } from '../utils/finance';
import { PWAInstallButton } from './PWAInstallButton';

interface TopHeaderProps {
  step: WizardStep;
  activeHome: Household;
  activeRole: UserRole;
  pendingDeleteCount: number;
  allowance: HomeAllowanceSummary;
  budgetAlertThreshold: number;
  onToggleHome: () => void;
  onOpenDeleteRequests: () => void;
  onOpenSettings: () => void;
  isComplete?: boolean;
}

export function TopHeader({
  step,
  activeHome,
  activeRole,
  pendingDeleteCount,
  allowance,
  budgetAlertThreshold,
  onToggleHome,
  onOpenDeleteRequests,
  onOpenSettings,
  isComplete = false,
}: TopHeaderProps) {
  const progressPercent = isComplete ? 100 : (step / 6) * 100;
  const isDailyExceeded = allowance.dailyAllowance < 0;

  const dailyUsagePercent =
    allowance.startOfDayQuota > 0
      ? Math.round((allowance.todaysSpend / allowance.startOfDayQuota) * 100)
      : allowance.todaysSpend > 0
        ? 100
        : 0;
  const cycleUsagePercent = Math.round(allowance.percentUsed);

  const isDailyAlert = !isDailyExceeded && dailyUsagePercent >= budgetAlertThreshold;
  const isCycleAlert = !isDailyExceeded && !isDailyAlert && cycleUsagePercent >= budgetAlertThreshold;
  const isWarning = isDailyAlert || isCycleAlert;

  const pillClasses = isDailyExceeded
    ? 'bg-m3-error-container text-m3-on-error-container border-m3-error/35'
    : isWarning
      ? 'bg-m3-warning-container text-m3-warning border-m3-warning/35'
      : 'bg-m3-primary-container text-m3-on-primary-container border-m3-primary/20';

  const allowanceLabel = isDailyExceeded
    ? `${formatINR(Math.abs(allowance.dailyAllowance))} over today`
    : `${formatINR(allowance.dailyAllowance)} left today`;

  return (
    <header className="shrink-0 bg-m3-bg pt-3 pb-2.5 px-4 border-b border-m3-outline-variant/45">
      {/* Row 1: Nidhi brand + Step indicator + Admin Bell + Settings gear */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-display text-sm font-extrabold tracking-tight text-m3-primary whitespace-nowrap shrink-0">
            Nidhi
          </span>
          <span className="text-m3-on-surface-variant/60 text-xs" aria-hidden="true">·</span>
          <span className="font-display text-xs font-bold tracking-tight text-m3-on-surface whitespace-nowrap">
            {isComplete ? 'Saved' : `Step ${step} of 6`}
          </span>
          <span className="text-xs text-m3-on-surface-variant whitespace-nowrap truncate">
            · {activeRole === 'admin' ? 'Admin' : 'Contributor'}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <PWAInstallButton variant="compact" />
          {activeRole === 'admin' && (
            <button
              type="button"
              onClick={onOpenDeleteRequests}
              aria-label={
                pendingDeleteCount > 0
                  ? `${pendingDeleteCount} pending delete requests`
                  : 'Admin delete requests'
              }
              title="Delete request notifications"
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary shrink-0"
            >
              <Bell className="w-5 h-5" strokeWidth={2} />
              {pendingDeleteCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-[10px] font-bold leading-4 text-center tabular-nums">
                  {pendingDeleteCount > 9 ? '9+' : pendingDeleteCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary shrink-0"
          >
            <Settings className="w-5 h-5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Linear Progress Bar (Material 3 track) */}
      <div
        role="progressbar"
        aria-valuenow={isComplete ? 6 : step}
        aria-valuemin={1}
        aria-valuemax={6}
        aria-label={`Wizard progress: step ${step} of 6`}
        className="w-full h-1.5 rounded-full bg-m3-surface-highest overflow-hidden mb-3"
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ease-out ${
            isDailyExceeded ? 'bg-m3-error' : 'bg-m3-primary'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Live Safe-to-Spend Daily Allowance Pill (tappable to switch homes live) */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={onToggleHome}
          title="Tap to switch household"
          className={`w-full min-h-[44px] px-4 py-2 rounded-full border flex items-center justify-between gap-2 text-sm font-medium transition-all active:scale-[0.99] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${pillClasses}`}
        >
          <span className="truncate font-display font-semibold tabular-nums">
            {activeHome}: {allowanceLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-xs opacity-85 whitespace-nowrap shrink-0">
            <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={2.2} />
            Switch
          </span>
        </button>
      </div>

      {/* Visual Warning / Budget Alert Notification Banner */}
      {isDailyExceeded && (
        <div
          role="alert"
          className="mt-2 px-3.5 py-2 rounded-2xl bg-m3-error-container border border-m3-error/30 text-m3-on-error-container flex items-center gap-2 text-xs font-semibold leading-snug"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-m3-error" strokeWidth={2.4} />
          <span className="tabular-nums">
            Daily limit exceeded: {activeHome} is {formatINR(Math.abs(allowance.dailyAllowance))} over today's {formatINR(allowance.startOfDayQuota)} allowance.
          </span>
        </div>
      )}

      {isWarning && (
        <div
          role="status"
          className="mt-2 px-3.5 py-2 rounded-2xl bg-m3-warning-container border border-m3-warning/30 text-m3-warning flex items-center gap-2 text-xs font-semibold leading-snug"
        >
          <BellRing className="w-4 h-4 shrink-0" strokeWidth={2.3} />
          <span className="tabular-nums">
            {isDailyAlert
              ? `Budget alert (${budgetAlertThreshold}% limit): ${activeHome} used ${dailyUsagePercent}% of today's safe-to-spend.`
              : `Budget alert (${budgetAlertThreshold}% limit): ${activeHome} used ${cycleUsagePercent}% of monthly cycle budget.`}
          </span>
        </div>
      )}
    </header>
  );
}
