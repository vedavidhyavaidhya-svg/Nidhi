import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  Repeat,
  Smartphone,
} from 'lucide-react';
import { useMemo, useState, type ComponentType } from 'react';
import { PAYMENT_MODES, type PaymentMode } from '../types/expense';
import { formatDateDDMMYYYY, formatFriendlyDate, getLocalDateString } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import { formatOrdinalDay } from '../utils/recurring';

interface StepPaymentProps {
  selectedMode: PaymentMode;
  selectedDate: string;
  isRecurring: boolean;
  recurringDayOfMonth: number;
  recurringTitle: string;
  defaultRecurringTitle: string;
  onSelectMode: (mode: PaymentMode) => void;
  onSelectDate: (date: string) => void;
  onChangeRecurring: (updates: {
    isRecurring?: boolean;
    recurringDayOfMonth?: number;
    recurringTitle?: string;
  }) => void;
  onBack: () => void;
  onNext: () => void;
}

const MODE_ICONS: Record<PaymentMode, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  UPI: Smartphone,
  Cash: Banknote,
  'Credit Card': CreditCard,
  'Debit / Bank': Landmark,
};

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function parseYMD(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const now = new Date();
  return {
    year: y || now.getFullYear(),
    month: (m || now.getMonth() + 1) - 1,
    day: d || now.getDate(),
  };
}

function toYMD(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function StepPayment({
  selectedMode,
  selectedDate,
  isRecurring,
  recurringDayOfMonth,
  recurringTitle,
  defaultRecurringTitle,
  onSelectMode,
  onSelectDate,
  onChangeRecurring,
  onBack,
  onNext,
}: StepPaymentProps) {
  const todayStr = getLocalDateString();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = getLocalDateString(yesterdayDate);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const initialParsed = parseYMD(selectedDate || todayStr);
  const [viewYear, setViewYear] = useState(initialParsed.year);
  const [viewMonth, setViewMonth] = useState(initialParsed.month);

  const isToday = selectedDate === todayStr;
  const isYesterday = selectedDate === yesterdayStr;

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null, dateStr: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, dateStr: toYMD(viewYear, viewMonth, d) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    triggerHaptic('selection');
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    triggerHaptic('selection');
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePickCalendarDay = (dateStr: string) => {
    if (dateStr > todayStr) return;
    onSelectDate(dateStr);
    setCalendarOpen(false);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-2.5 pb-4">
      <div className="flex-1 min-h-0 overflow-y-auto pb-3">
        <h1 className="font-display text-xl font-bold tracking-tight text-m3-on-surface mb-0.5">
          Payment mode & date
        </h1>
        <p className="text-xs text-m3-on-surface-variant mb-3.5">
          Select how you paid and choose the expense date.
        </p>

        {/* 2x2 Payment Mode Grid */}
        <div className="grid grid-cols-2 gap-2.5 mb-4">
          {PAYMENT_MODES.map((mode) => {
            const Icon = MODE_ICONS[mode.id];
            const isSelected = selectedMode === mode.id;

            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectMode(mode.id)}
                className={`relative text-left p-3.5 rounded-[22px] border min-h-[92px] flex flex-col justify-between transition-all duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isSelected
                    ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-sm'
                    : 'bg-m3-surface border-m3-outline-variant/60 text-m3-on-surface hover:bg-m3-surface-low'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    isSelected
                      ? 'bg-m3-primary text-m3-on-primary'
                      : 'bg-m3-surface-container text-m3-primary'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2.2} />
                </div>

                <div className="mt-2">
                  <div className="font-display text-sm font-bold leading-snug">
                    {mode.label}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 leading-tight ${
                      isSelected ? 'text-m3-on-primary-container/80' : 'text-m3-on-surface-variant'
                    }`}
                  >
                    {mode.hint}
                  </div>
                </div>

                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute top-3 right-3 w-5 h-5 rounded-full bg-m3-primary text-m3-on-primary flex items-center justify-center"
                  >
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Expense Date Picker Section: strictly Today, Yesterday, and Pick date */}
        <div className="pt-3.5 border-t border-m3-outline-variant/45">
          <div className="flex items-center justify-between mb-2.5">
            <span className="font-display text-sm font-bold text-m3-on-surface">
              Expense date
            </span>
            <span className="text-xs font-semibold text-m3-primary tabular-nums">
              {formatFriendlyDate(selectedDate)} · {formatDateDDMMYYYY(selectedDate)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-2.5">
            <button
              type="button"
              onClick={() => {
                onSelectDate(todayStr);
                setCalendarOpen(false);
              }}
              className={`min-h-[44px] px-3 rounded-full text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                isToday
                  ? 'bg-m3-primary text-m3-on-primary shadow-sm'
                  : 'bg-m3-surface border border-m3-outline-variant/70 text-m3-on-surface hover:bg-m3-surface-low'
              }`}
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectDate(yesterdayStr);
                setCalendarOpen(false);
              }}
              className={`min-h-[44px] px-3 rounded-full text-xs font-semibold transition-all active:scale-95 cursor-pointer ${
                isYesterday
                  ? 'bg-m3-primary text-m3-on-primary shadow-sm'
                  : 'bg-m3-surface border border-m3-outline-variant/70 text-m3-on-surface hover:bg-m3-surface-low'
              }`}
            >
              Yesterday
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                const parsed = parseYMD(selectedDate || todayStr);
                setViewYear(parsed.year);
                setViewMonth(parsed.month);
                setCalendarOpen((v) => !v);
              }}
              className={`min-h-[44px] px-3 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                calendarOpen || (!isToday && !isYesterday)
                  ? 'bg-m3-primary-container border border-m3-primary text-m3-on-primary-container'
                  : 'bg-m3-surface border border-m3-outline-variant/70 text-m3-on-surface hover:bg-m3-surface-low'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Pick date</span>
            </button>
          </div>

          {/* Interactive In-App Material You Calendar */}
          {calendarOpen && (
            <div className="p-3.5 rounded-[24px] bg-m3-surface border border-m3-primary/35 shadow-sm mb-2.5">
              <div className="flex items-center justify-between mb-3">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Previous month"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-container cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-display text-sm font-bold text-m3-on-surface">
                  {monthLabel}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="Next month"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-container cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <span key={wd} className="text-[11px] font-semibold text-m3-on-surface-variant">
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell, index) => {
                  if (!cell.day || !cell.dateStr) {
                    return <div key={`empty-${index}`} className="h-9" />;
                  }
                  const isFuture = cell.dateStr > todayStr;
                  const isPicked = cell.dateStr === selectedDate;
                  const isCurrentDay = cell.dateStr === todayStr;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={isFuture}
                      onClick={() => handlePickCalendarDay(cell.dateStr!)}
                      className={`h-9 rounded-full text-xs font-semibold tabular-nums flex items-center justify-center transition-all ${
                        isPicked
                          ? 'bg-m3-primary text-m3-on-primary font-bold shadow-sm cursor-pointer'
                          : isFuture
                            ? 'text-m3-outline/40 cursor-not-allowed'
                            : isCurrentDay
                              ? 'border border-m3-primary text-m3-primary hover:bg-m3-primary-container/50 cursor-pointer'
                              : 'text-m3-on-surface hover:bg-m3-surface-container cursor-pointer'
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Optional Recurring Monthly Expense Field */}
        <div className="pt-3.5 mt-3.5 border-t border-m3-outline-variant/45 space-y-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={isRecurring}
            onClick={() => {
              triggerHaptic('selection');
              const parsed = parseYMD(selectedDate || todayStr);
              onChangeRecurring({
                isRecurring: !isRecurring,
                recurringDayOfMonth: !isRecurring ? parsed.day : recurringDayOfMonth,
              });
            }}
            className={`w-full p-3.5 rounded-[22px] border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
              isRecurring
                ? 'bg-m3-secondary-container/75 border-m3-secondary/45 text-m3-on-secondary-container'
                : 'bg-m3-surface border-m3-outline-variant/65 text-m3-on-surface hover:bg-m3-surface-low'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isRecurring
                    ? 'bg-m3-secondary text-white dark:text-[#042929]'
                    : 'bg-m3-surface-container text-m3-secondary'
                }`}
              >
                <Repeat className="w-4 h-4" strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold leading-snug">
                  Recurring monthly expense
                </div>
                <div
                  className={`text-[11px] leading-snug mt-0.5 ${
                    isRecurring ? 'text-m3-on-secondary-container/85' : 'text-m3-on-surface-variant'
                  }`}
                >
                  {isRecurring
                    ? `Auto-logs on the ${formatOrdinalDay(recurringDayOfMonth)} of every month`
                    : 'Optional · Turn on to repeat this expense every month'}
                </div>
              </div>
            </div>

            <span
              aria-hidden="true"
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                isRecurring ? 'bg-m3-secondary justify-end' : 'bg-m3-surface-highest justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white dark:bg-m3-on-primary shadow-sm block" />
            </span>
          </button>

          {isRecurring && (
            <div className="p-3.5 rounded-[20px] bg-m3-surface border border-m3-outline-variant/60 space-y-2.5">
              <div className="grid grid-cols-[120px_1fr] gap-2.5">
                <div>
                  <label
                    htmlFor="recurring-day-select"
                    className="block text-[11px] font-semibold text-m3-on-surface-variant mb-1"
                  >
                    Repeat day
                  </label>
                  <select
                    id="recurring-day-select"
                    value={recurringDayOfMonth}
                    onChange={(e) =>
                      onChangeRecurring({
                        recurringDayOfMonth: Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-full h-10 px-2.5 rounded-xl bg-m3-bg border border-m3-outline-variant/75 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {formatOrdinalDay(d)} of month
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="recurring-title-input"
                    className="block text-[11px] font-semibold text-m3-on-surface-variant mb-1"
                  >
                    Bill label (optional)
                  </label>
                  <input
                    id="recurring-title-input"
                    type="text"
                    maxLength={60}
                    value={recurringTitle}
                    onChange={(e) => onChangeRecurring({ recurringTitle: e.target.value })}
                    placeholder={defaultRecurringTitle || 'e.g. House Rent, Wi-Fi'}
                    className="w-full h-10 px-3 rounded-xl bg-m3-bg border border-m3-outline-variant/75 text-xs font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                  />
                </div>
              </div>
              <p className="text-[11px] text-m3-on-surface-variant leading-snug">
                Today&apos;s entry will be saved now, and future months will auto-log on the{' '}
                <span className="font-semibold text-m3-on-surface">
                  {formatOrdinalDay(recurringDayOfMonth)}
                </span>
                .
              </p>
            </div>
          )}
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
          <span>Review</span>
          <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
        </button>
      </div>
    </div>
  );
}
