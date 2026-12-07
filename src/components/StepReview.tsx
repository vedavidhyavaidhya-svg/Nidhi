import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  Check,
  CheckCircle2,
  Plus,
  Repeat,
  StickyNote,
  X,
} from 'lucide-react';
import type { ExpenseRecord, LoggerName, WizardDraft, WizardStep } from '../types/expense';
import { findDuplicateExpenses } from '../utils/duplicateGuard';
import {
  formatDateDDMMYYYY,
  formatEntryDateTime12Hour,
  formatINR,
  type HomeSpendSummary,
} from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import { formatOrdinalDay } from '../utils/recurring';
import { DuplicateWarningBanner } from './DuplicateWarningBanner';

const QUICK_NOTE_SUGGESTIONS = ['Weekly stock-up', 'Monthly bill', 'Guest visit', 'Urgent'];

interface StepReviewProps {
  draft: WizardDraft;
  activeLogger: LoggerName;
  numericAmount: number;
  baseSpend: HomeSpendSummary;
  liveSpend: HomeSpendSummary;
  existingExpenses: ExpenseRecord[];
  savedRecord: ExpenseRecord | null;
  onChangeNote: (note: string) => void;
  onEditStep: (step: WizardStep) => void;
  onBack: () => void;
  onSave: () => void;
  onLogAnother: () => void;
  onOpenLedger: () => void;
}

export function StepReview({
  draft,
  activeLogger,
  numericAmount,
  baseSpend,
  liveSpend,
  existingExpenses,
  savedRecord,
  onChangeNote,
  onEditStep,
  onBack,
  onSave,
  onLogAnother,
  onOpenLedger,
}: StepReviewProps) {
  const [awaitingDuplicateConfirm, setAwaitingDuplicateConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const warningRef = useRef<HTMLDivElement | null>(null);

  const duplicateMatches = useMemo(
    () =>
      savedRecord
        ? []
        : findDuplicateExpenses(existingExpenses, {
            date: draft.date,
            home: draft.home,
            amount: numericAmount,
            category: draft.category || '',
            subCategory: draft.subCategory,
          }),
    [savedRecord, existingExpenses, draft.date, draft.home, numericAmount, draft.category, draft.subCategory]
  );

  useEffect(() => {
    setAwaitingDuplicateConfirm(false);
    setIsSubmitting(false);
  }, [draft.date, draft.home, numericAmount, draft.category, draft.subCategory, savedRecord?.id]);

  const handleTriggerSave = (bypassDuplicateCheck = false) => {
    if (isSubmitting || savedRecord) return;
    if (!bypassDuplicateCheck && duplicateMatches.length > 0 && !awaitingDuplicateConfirm) {
      triggerHaptic('error');
      setAwaitingDuplicateConfirm(true);
      warningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    setIsSubmitting(true);
    setAwaitingDuplicateConfirm(false);
    onSave();
  };
  // Post-Save Confirmation View
  if (savedRecord) {
    return (
      <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-5 pb-4 overflow-y-auto">
        <div className="flex-1 flex flex-col items-center justify-center text-center px-2">
          <div className="w-16 h-16 rounded-full bg-m3-primary-container text-m3-primary flex items-center justify-center mb-4">
            <CheckCircle2 className="w-9 h-9" strokeWidth={2.2} />
          </div>

          <h1 className="font-display text-2xl font-extrabold tracking-tight text-m3-on-surface">
            {formatINR(savedRecord.amount)} saved
          </h1>

          <p className="text-sm text-m3-on-surface-variant mt-1.5">
            {savedRecord.category} · {savedRecord.subCategory} · {savedRecord.home}
          </p>

          <p className="text-xs text-m3-on-surface-variant mt-1 tabular-nums">
            Paid via {savedRecord.paymentMode} · {formatEntryDateTime12Hour(savedRecord)} · {savedRecord.logger}
          </p>

          {savedRecord.recurringRuleId && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-m3-secondary">
              <Repeat className="w-3.5 h-3.5 shrink-0" />
              <span>Saved as monthly recurring expense</span>
            </p>
          )}

          {savedRecord.note && (
            <p className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-m3-on-surface max-w-[300px]">
              <StickyNote className="w-3.5 h-3.5 text-m3-primary shrink-0" />
              <span className="truncate">{savedRecord.note}</span>
            </p>
          )}

          {/* Clean Household Spend Snapshot */}
          <div className="w-full mt-6 p-4 rounded-[24px] bg-m3-surface border border-m3-outline-variant/50 text-left space-y-2">
            <div className="flex items-center justify-between text-xs text-m3-on-surface-variant">
              <span>{savedRecord.home} today</span>
              <span className="font-display text-sm font-extrabold text-m3-primary tabular-nums">
                {formatINR(baseSpend.todaysSpend)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-m3-on-surface-variant pt-2 border-t border-m3-outline-variant/35">
              <span>{savedRecord.home} this month</span>
              <span className="font-display text-sm font-bold text-m3-on-surface tabular-nums">
                {formatINR(baseSpend.thisMonthSpend)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 shrink-0 pt-4">
          <button
            type="button"
            onClick={onLogAnother}
            className="w-full h-[54px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-base font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="w-5 h-5" strokeWidth={2.5} />
            <span>Log another expense</span>
          </button>

          <button
            type="button"
            onClick={onOpenLedger}
            className="w-full h-[48px] rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <BookOpenText className="w-4 h-4" />
            <span>Open Ledger</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-3 pb-4">
      <div className="flex-1 min-h-0 overflow-y-auto pb-4 space-y-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-m3-on-surface mb-1">
            Review &amp; save
          </h1>
          <p className="text-sm text-m3-on-surface-variant">
            Check details or add an optional note before saving to the ledger.
          </p>
        </div>

        {/* Inline Pre-Save Duplicate Warning */}
        {duplicateMatches.length > 0 && (
          <div ref={warningRef}>
            <DuplicateWarningBanner
              matches={duplicateMatches}
              entityLabel="expense"
              awaitingConfirm={awaitingDuplicateConfirm}
              onCancel={() => {
                triggerHaptic('selection');
                setAwaitingDuplicateConfirm(false);
              }}
              onSaveAnyway={() => handleTriggerSave(true)}
              isSaving={isSubmitting}
            />
          </div>
        )}

        {/* Clean Single-Elevation Material Summary Card */}
        <div className="rounded-[28px] bg-m3-surface border border-m3-outline-variant/55 overflow-hidden">
          <div className="p-5 flex items-baseline justify-between gap-2 border-b border-m3-outline-variant/40">
            <div>
              <div className="text-xs font-medium text-m3-on-surface-variant mb-0.5">
                Total amount
              </div>
              <div className="font-display text-3xl font-extrabold tracking-tight text-m3-on-surface tabular-nums">
                {formatINR(numericAmount)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onEditStep(2)}
              className="text-xs font-semibold text-m3-primary hover:underline px-2 py-1 cursor-pointer"
            >
              Edit
            </button>
          </div>

          <div className="divide-y divide-m3-outline-variant/35 px-5">
            <button
              type="button"
              onClick={() => onEditStep(1)}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80"
            >
              <span className="text-xs text-m3-on-surface-variant">Household</span>
              <span className="text-sm font-semibold text-m3-on-surface">
                {draft.home}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onEditStep(3)}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80"
            >
              <span className="text-xs text-m3-on-surface-variant">Category</span>
              <span className="text-sm font-semibold text-m3-on-surface text-right">
                {draft.category} · {draft.subCategory}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onEditStep(5)}
              className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80"
            >
              <span className="text-xs text-m3-on-surface-variant">Payment &amp; Date</span>
              <span className="text-sm font-semibold text-m3-on-surface tabular-nums">
                {draft.paymentMode} · {formatDateDDMMYYYY(draft.date)}
              </span>
            </button>

            {draft.isRecurring && (
              <button
                type="button"
                onClick={() => onEditStep(5)}
                className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:opacity-80"
              >
                <span className="text-xs text-m3-on-surface-variant inline-flex items-center gap-1">
                  <Repeat className="w-3.5 h-3.5 text-m3-secondary" />
                  <span>Recurring</span>
                </span>
                <span className="text-sm font-semibold text-m3-secondary text-right tabular-nums">
                  Monthly · Every {formatOrdinalDay(draft.recurringDayOfMonth)}
                </span>
              </button>
            )}

            <div className="w-full py-3.5 flex items-center justify-between gap-3">
              <span className="text-xs text-m3-on-surface-variant">Logged by</span>
              <span className="text-sm font-semibold text-m3-on-surface">
                {activeLogger}
              </span>
            </div>
          </div>

          {/* Neutral Today's Spend Summary Strip */}
          <div className="px-5 py-3 text-xs font-semibold flex items-center justify-between gap-2 tabular-nums bg-m3-primary-container/65 text-m3-on-primary-container">
            <span>{draft.home} spent today</span>
            <span>
              {formatINR(baseSpend.todaysSpend)} → {formatINR(liveSpend.todaysSpend)}
            </span>
          </div>
        </div>

        {/* Quick Note Field */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="expense-note-input"
              className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-m3-on-surface"
            >
              <StickyNote className="w-3.5 h-3.5 text-m3-primary" />
              <span>Quick Note</span>
              <span className="font-normal text-m3-on-surface-variant">(optional)</span>
            </label>
            <span className="text-[11px] text-m3-on-surface-variant tabular-nums">
              {draft.note.length}/120
            </span>
          </div>

          <div className="relative">
            <input
              id="expense-note-input"
              type="text"
              maxLength={120}
              value={draft.note}
              onChange={(e) => onChangeNote(e.target.value)}
              placeholder="Add context (e.g. Anna Nagar market, 2kg tomatoes...)"
              className="w-full h-12 pl-4 pr-10 rounded-2xl bg-m3-surface border border-m3-outline-variant/75 text-m3-on-surface placeholder:text-m3-outline text-sm focus:outline-none focus:border-m3-primary"
            />
            {draft.note && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('backspace');
                  onChangeNote('');
                }}
                aria-label="Clear quick note"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {QUICK_NOTE_SUGGESTIONS.map((suggestion) => {
              const active = draft.note === suggestion;
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onChangeNote(active ? '' : suggestion);
                  }}
                  className={`min-h-[32px] px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-m3-primary-container text-m3-on-primary-container border border-m3-primary'
                      : 'bg-m3-surface-container text-m3-on-surface-variant hover:text-m3-on-surface'
                  }`}
                >
                  {suggestion}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Save Bar */}
      <div className="pt-3 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="h-[52px] px-5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleTriggerSave(false)}
          className="flex-1 h-[52px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-base font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all shadow-sm cursor-pointer disabled:opacity-60"
        >
          <Check className="w-5 h-5" strokeWidth={2.6} />
          <span>
            {isSubmitting
              ? 'Saving...'
              : awaitingDuplicateConfirm
                ? 'Save Anyway'
                : 'Save to Ledger'}
          </span>
        </button>
      </div>
    </div>
  );
}
