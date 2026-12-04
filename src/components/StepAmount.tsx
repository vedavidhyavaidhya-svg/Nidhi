import { ArrowLeft, ArrowRight, Delete, RotateCcw } from 'lucide-react';
import { formatINR, formatRawINRDisplay, type HomeSpendSummary } from '../utils/finance';

interface StepAmountProps {
  rawAmount: string;
  numericAmount: number;
  baseSpend: HomeSpendSummary;
  liveSpend: HomeSpendSummary;
  onKeyPress: (key: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onBack: () => void;
  onNext: () => void;
}

const KEYPAD_ROWS: Array<Array<{ label: string; value: string; kind: 'digit' | 'dot' | 'backspace' }>> = [
  [
    { label: '1', value: '1', kind: 'digit' },
    { label: '2', value: '2', kind: 'digit' },
    { label: '3', value: '3', kind: 'digit' },
  ],
  [
    { label: '4', value: '4', kind: 'digit' },
    { label: '5', value: '5', kind: 'digit' },
    { label: '6', value: '6', kind: 'digit' },
  ],
  [
    { label: '7', value: '7', kind: 'digit' },
    { label: '8', value: '8', kind: 'digit' },
    { label: '9', value: '9', kind: 'digit' },
  ],
  [
    { label: '.', value: '.', kind: 'dot' },
    { label: '0', value: '0', kind: 'digit' },
    { label: '⌫', value: 'BACKSPACE', kind: 'backspace' },
  ],
];

const QUICK_AMOUNTS = [50, 100, 200, 500];

export function StepAmount({
  rawAmount,
  numericAmount,
  baseSpend,
  liveSpend,
  onKeyPress,
  onBackspace,
  onClear,
  onBack,
  onNext,
}: StepAmountProps) {
  const formattedDisplay = formatRawINRDisplay(rawAmount);
  const canProceed = numericAmount > 0;
  const digitLength = formattedDisplay.length;

  const amountSizeClass =
    digitLength > 10
      ? 'text-4xl'
      : digitLength > 8
        ? 'text-[2.75rem]'
        : 'text-[3.5rem]';

  return (
    <div className="flex-1 flex flex-col justify-between px-4 pt-3 pb-4 select-none min-h-0">
      {/* Upper Display Zone */}
      <div className="flex-1 flex flex-col items-center justify-center py-1 min-h-[112px]">
        <p className="text-sm font-medium text-m3-on-surface-variant mb-1.5">
          How much did you spend?
        </p>

        {/* High-contrast INR currency readout */}
        <div
          aria-live="polite"
          aria-label={`Amount ${formattedDisplay} Indian Rupees`}
          className="flex items-baseline justify-center gap-2 max-w-full px-2"
        >
          <span className="font-display text-3xl font-bold text-m3-primary">₹</span>
          <span
            className={`font-display font-extrabold tracking-tight tabular-nums leading-none transition-all duration-150 ${amountSizeClass} ${
              canProceed ? 'text-m3-on-surface' : 'text-m3-outline/60'
            }`}
          >
            {formattedDisplay}
          </span>
        </div>

        {/* Neutral contextual line: live today's spend preview + clear */}
        <div className="mt-2.5 min-h-[28px] flex items-center justify-center gap-3">
          {canProceed ? (
            <>
              <span className="text-xs font-medium text-m3-on-surface-variant tabular-nums">
                {baseSpend.home} today: {formatINR(baseSpend.todaysSpend)} → {formatINR(liveSpend.todaysSpend)}
              </span>
              <button
                type="button"
                onClick={onClear}
                aria-label="Clear amount"
                className="inline-flex items-center gap-1 text-xs font-semibold text-m3-primary hover:underline px-2 py-1 rounded-full cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              {QUICK_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => onKeyPress(`SET:${amt}`)}
                  className="px-3 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-secondary-container text-xs font-semibold tabular-nums active:scale-95 transition-all cursor-pointer"
                >
                  +₹{amt}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Custom Oversized 3x4 Numeric Keypad */}
      <div className="w-full space-y-2.5 shrink-0">
        <div
          role="group"
          aria-label="Numeric keypad"
          className="grid grid-cols-3 gap-2"
        >
          {KEYPAD_ROWS.flat().map((key) => {
            const isBackspace = key.kind === 'backspace';
            const isDot = key.kind === 'dot';

            return (
              <button
                key={key.value}
                type="button"
                onClick={() => {
                  if (isBackspace) {
                    onBackspace();
                  } else {
                    onKeyPress(key.value);
                  }
                }}
                aria-label={isBackspace ? 'Delete last digit' : isDot ? 'Decimal point' : `Digit ${key.label}`}
                className={`h-[56px] sm:h-[62px] rounded-[22px] flex items-center justify-center font-display text-2xl font-bold tabular-nums transition-all duration-100 active:scale-[0.94] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isBackspace
                    ? 'bg-m3-surface-high text-m3-on-surface hover:bg-m3-surface-highest active:bg-m3-primary-container'
                    : isDot
                      ? 'bg-m3-surface-container text-m3-on-surface hover:bg-m3-surface-high active:bg-m3-primary-container'
                      : 'bg-m3-surface text-m3-on-surface shadow-[0_1px_2px_rgba(0,40,40,0.06)] hover:bg-m3-surface-low active:bg-m3-primary-container active:text-m3-on-primary-container'
                }`}
              >
                {isBackspace ? <Delete className="w-6 h-6" strokeWidth={2.2} /> : key.label}
              </button>
            );
          })}
        </div>

        {/* Bottom Back & Next Bar */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-[52px] px-5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!canProceed}
            className={`flex-1 h-[52px] rounded-full font-display text-base font-bold flex items-center justify-center gap-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-m3-primary ${
              canProceed
                ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover active:scale-[0.98] shadow-sm cursor-pointer'
                : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
            }`}
          >
            <span>Next</span>
            <ArrowRight className="w-5 h-5" strokeWidth={2.4} />
          </button>
        </div>
      </div>
    </div>
  );
}
