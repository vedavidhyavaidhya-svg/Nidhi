import { ArrowLeftRight, Bell, Settings } from 'lucide-react';
import type { Household, UserRole, WizardStep } from '../types/expense';
import { formatINR, type HomeSpendSummary } from '../utils/finance';
import { PWAInstallButton } from './PWAInstallButton';

interface TopHeaderProps {
  step: WizardStep;
  activeHome: Household;
  activeRole: UserRole;
  pendingDeleteCount: number;
  spendSummary: HomeSpendSummary;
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
  spendSummary,
  onToggleHome,
  onOpenDeleteRequests,
  onOpenSettings,
  isComplete = false,
}: TopHeaderProps) {
  const progressPercent = isComplete ? 100 : (step / 6) * 100;

  return (
    <header className="shrink-0 bg-m3-bg pt-3 pb-2.5 px-4 border-b border-m3-outline-variant/45">
      {/* Row 1: Nidhi brand + Step indicator + Install + Admin Bell + Settings gear */}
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
          className="h-full rounded-full bg-m3-primary transition-all duration-300 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Active Household & Today's Spend Switcher (pure tracking, zero limits) */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={onToggleHome}
          title="Tap to switch household"
          className="w-full min-h-[44px] px-4 py-2 rounded-full border bg-m3-primary-container text-m3-on-primary-container border-m3-primary/20 flex items-center justify-between gap-2 text-sm font-medium transition-all active:scale-[0.99] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <span className="truncate font-display font-semibold tabular-nums">
            {activeHome} · Today: {formatINR(spendSummary.todaysSpend)}
          </span>
          <span className="inline-flex items-center gap-1 text-xs opacity-85 whitespace-nowrap shrink-0">
            <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={2.2} />
            Switch
          </span>
        </button>
      </div>
    </header>
  );
}
