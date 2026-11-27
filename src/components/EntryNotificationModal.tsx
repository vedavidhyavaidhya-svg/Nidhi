import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  BookOpenText,
  CheckCircle2,
  Repeat,
  StickyNote,
} from 'lucide-react';
import type { ExpenseRecord } from '../types/expense';
import {
  formatEntryDateTime12Hour,
  formatINR,
  type HomeAllowanceSummary,
} from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';

export interface EntryNotificationState {
  record: ExpenseRecord;
  allowance: HomeAllowanceSummary;
  mode: 'created' | 'updated' | 'recurring' | 'delete_requested';
}

interface EntryNotificationModalProps {
  notification: EntryNotificationState | null;
  queueRemaining?: number;
  budgetAlertThreshold: number;
  onAcknowledge: () => void;
  onViewLedger: () => void;
}

export function EntryNotificationModal({
  notification,
  queueRemaining = 0,
  budgetAlertThreshold,
  onAcknowledge,
  onViewLedger,
}: EntryNotificationModalProps) {
  if (!notification) return null;

  const { record, allowance, mode } = notification;
  const isRecurring = mode === 'recurring';
  const isDeleteRequested = mode === 'delete_requested';
  const isDailyExceeded = !isDeleteRequested && allowance.dailyAllowance < 0;
  const dailyUsagePercent =
    allowance.startOfDayQuota > 0
      ? Math.round((allowance.todaysSpend / allowance.startOfDayQuota) * 100)
      : allowance.todaysSpend > 0
        ? 100
        : 0;
  const cycleUsagePercent = Math.round(allowance.percentUsed);
  const isThresholdAlert =
    !isDeleteRequested &&
    !isDailyExceeded &&
    (dailyUsagePercent >= budgetAlertThreshold || cycleUsagePercent >= budgetAlertThreshold);

  const headerTitle = isDeleteRequested
    ? 'Delete Request Sent to Admin'
    : mode === 'updated'
      ? 'Entry Updated'
      : isRecurring
        ? isDailyExceeded
          ? 'Recurring · Over Daily Limit'
          : isThresholdAlert
            ? 'Recurring · Budget Alert'
            : 'Recurring Entry Auto-Logged'
        : isDailyExceeded
          ? 'Over Daily Allowance'
          : isThresholdAlert
            ? 'Budget Alert Triggered'
            : 'Expense Recorded';

  const headerSubtitle = isDeleteRequested
    ? 'Admin has been notified to review and approve deleting this entry'
    : isDailyExceeded
      ? `${record.home} exceeded today's safe-to-spend by ${formatINR(Math.abs(allowance.dailyAllowance))}`
      : isThresholdAlert
        ? `${record.home} crossed your ${budgetAlertThreshold}% budget alert limit`
        : isRecurring
          ? `Scheduled monthly entry added to ${record.home} in Nidhi`
          : `Saved to ${record.home} in Nidhi`;

  const badgeTone = isDeleteRequested
    ? 'bg-m3-warning-container text-m3-warning'
    : isDailyExceeded
      ? 'bg-m3-error-container text-m3-on-error-container'
      : isThresholdAlert
        ? 'bg-m3-warning-container text-m3-warning'
        : 'bg-m3-primary-container text-m3-on-primary-container';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="entry-notification-title"
      aria-describedby="entry-notification-desc"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-[380px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl overflow-hidden">
        {/* Top Status Header */}
        <div className={`px-5 pt-5 pb-4 flex items-start gap-3 ${badgeTone}`}>
          <div className="w-10 h-10 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
            {isDeleteRequested ? (
              <BellRing className="w-5 h-5" strokeWidth={2.4} />
            ) : isDailyExceeded ? (
              <AlertTriangle className="w-5 h-5" strokeWidth={2.4} />
            ) : isThresholdAlert ? (
              <AlertCircle className="w-5 h-5" strokeWidth={2.4} />
            ) : isRecurring ? (
              <Repeat className="w-5 h-5" strokeWidth={2.4} />
            ) : (
              <CheckCircle2 className="w-5 h-5" strokeWidth={2.4} />
            )}
          </div>
          <div className="min-w-0">
            <h2
              id="entry-notification-title"
              className="font-display text-base font-extrabold leading-tight"
            >
              {headerTitle}
            </h2>
            <p id="entry-notification-desc" className="text-xs mt-0.5 opacity-90 leading-snug">
              {headerSubtitle}
            </p>
          </div>
        </div>

        {/* Entry Details */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-m3-outline-variant/40">
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                {record.subCategory}
              </div>
              <div className="text-xs text-m3-on-surface-variant mt-0.5">
                {record.category} · {record.home}
              </div>
            </div>
            <div className="font-display text-2xl font-extrabold text-m3-on-surface tabular-nums shrink-0">
              {formatINR(record.amount)}
            </div>
          </div>

          <div className="text-xs text-m3-on-surface-variant flex items-center justify-between gap-2">
            <span>{record.paymentMode}{isRecurring ? ' · Auto-recurring' : ''}</span>
            <span className="tabular-nums">{formatEntryDateTime12Hour(record)}</span>
          </div>

          {record.note && (
            <div className="flex items-start gap-2 rounded-xl bg-m3-surface-low px-3 py-2 text-xs text-m3-on-surface">
              <StickyNote className="w-3.5 h-3.5 text-m3-primary shrink-0 mt-0.5" />
              <span className="leading-snug break-words">{record.note}</span>
            </div>
          )}

          {/* Live Daily & Cycle Budget Snapshot */}
          <div className="rounded-2xl bg-m3-surface-container px-3.5 py-3 space-y-1">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-m3-on-surface-variant">Today's allowance</span>
              <span
                className={`font-display font-bold ${
                  isDailyExceeded ? 'text-m3-error' : 'text-m3-primary'
                }`}
              >
                {isDailyExceeded
                  ? `${formatINR(Math.abs(allowance.dailyAllowance))} over`
                  : `${formatINR(allowance.dailyAllowance)} left`}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-m3-on-surface-variant">Cycle remaining</span>
              <span className="font-semibold text-m3-on-surface">
                {formatINR(allowance.remainingBudget)} ({cycleUsagePercent}% used)
              </span>
            </div>
          </div>
        </div>

        {/* Mandatory Confirmation Actions */}
        <div className="px-5 pb-5 pt-1 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onViewLedger();
            }}
            className="h-11 px-4 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <BookOpenText className="w-3.5 h-3.5" />
            <span>Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onAcknowledge();
            }}
            className="flex-1 h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold active:scale-[0.98] transition-all cursor-pointer"
          >
            {queueRemaining > 0 ? `Next (${queueRemaining} more)` : 'OK, Got it'}
          </button>
        </div>
      </div>
    </div>
  );
}
