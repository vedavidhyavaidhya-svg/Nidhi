import { Bell, Menu } from 'lucide-react';
import type { UserRole, WizardStep } from '../types/expense';
import { triggerHaptic } from '../utils/haptics';
import { PWAInstallButton } from './PWAInstallButton';

interface TopHeaderProps {
  step: WizardStep;
  userName: string;
  activeRole: UserRole;
  pendingDeleteCount: number;
  onOpenMenu: () => void;
  onOpenDeleteRequests: () => void;
  isComplete?: boolean;
}

export function TopHeader({
  step,
  userName,
  activeRole,
  pendingDeleteCount,
  onOpenMenu,
  onOpenDeleteRequests,
  isComplete = false,
}: TopHeaderProps) {
  const progressPercent = isComplete ? 100 : (step / 6) * 100;

  return (
    <header className="shrink-0 bg-m3-bg pt-3 pb-2.5 px-4 border-b border-m3-outline-variant/45">
      {/* Row 1: Left Menu + Logo + Nidhi/UserName + Step + Admin Bell */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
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
            className="w-8 h-8 rounded-lg object-cover shadow-xs ring-1 ring-m3-primary/20 shrink-0"
          />

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-sm font-extrabold tracking-tight text-m3-on-surface leading-tight">
                Nidhi
              </span>
              <span className="text-m3-on-surface-variant/60 text-xs" aria-hidden="true">·</span>
              <span className="font-display text-xs font-bold text-m3-primary whitespace-nowrap">
                {isComplete ? 'Saved' : `Step ${step}/6`}
              </span>
            </div>
            <div className="text-[11px] font-medium text-m3-on-surface-variant truncate leading-tight">
              {userName}
            </div>
          </div>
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
              className="relative min-h-[44px] min-w-[44px] -mr-1.5 flex items-center justify-center rounded-full text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary shrink-0"
            >
              <Bell className="w-5 h-5" strokeWidth={2} />
              {pendingDeleteCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-[10px] font-bold leading-4 text-center tabular-nums">
                  {pendingDeleteCount > 9 ? '9+' : pendingDeleteCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Linear Progress Bar (Material 3 track) */}
      <div
        role="progressbar"
        aria-valuenow={isComplete ? 6 : step}
        aria-valuemin={1}
        aria-valuemax={6}
        aria-label={`Wizard progress: step ${step} of 6`}
        className="w-full h-1.5 rounded-full bg-m3-surface-highest overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-m3-primary transition-all duration-300 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </header>
  );
}
