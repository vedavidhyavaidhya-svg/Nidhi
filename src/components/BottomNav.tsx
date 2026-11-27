import { BookOpenText, PlusCircle } from 'lucide-react';
import type { AppModule } from '../types/expense';

interface BottomNavProps {
  activeModule: AppModule;
  expenseCount: number;
  onChangeModule: (module: AppModule) => void;
}

export function BottomNav({
  activeModule,
  expenseCount,
  onChangeModule,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="shrink-0 bg-m3-surface border-t border-m3-outline-variant/50 px-4 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChangeModule('entry')}
          aria-current={activeModule === 'entry' ? 'page' : undefined}
          className="min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-2xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <span
            className={`w-14 h-8 rounded-full flex items-center justify-center transition-all duration-150 ${
              activeModule === 'entry'
                ? 'bg-m3-primary-container text-m3-on-primary-container'
                : 'text-m3-on-surface-variant'
            }`}
          >
            <PlusCircle className="w-5 h-5" strokeWidth={activeModule === 'entry' ? 2.4 : 2} />
          </span>
          <span
            className={`text-[11px] font-display leading-none whitespace-nowrap ${
              activeModule === 'entry'
                ? 'font-bold text-m3-on-surface'
                : 'font-medium text-m3-on-surface-variant'
            }`}
          >
            Add Expense
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChangeModule('ledger')}
          aria-current={activeModule === 'ledger' ? 'page' : undefined}
          className="min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-2xl transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <span
            className={`relative w-14 h-8 rounded-full flex items-center justify-center transition-all duration-150 ${
              activeModule === 'ledger'
                ? 'bg-m3-primary-container text-m3-on-primary-container'
                : 'text-m3-on-surface-variant'
            }`}
          >
            <BookOpenText className="w-5 h-5" strokeWidth={activeModule === 'ledger' ? 2.4 : 2} />
            {expenseCount > 0 && (
              <span className="absolute -top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-m3-primary text-m3-on-primary text-[10px] font-bold leading-4 text-center tabular-nums">
                {expenseCount > 99 ? '99+' : expenseCount}
              </span>
            )}
          </span>
          <span
            className={`text-[11px] font-display leading-none whitespace-nowrap ${
              activeModule === 'ledger'
                ? 'font-bold text-m3-on-surface'
                : 'font-medium text-m3-on-surface-variant'
            }`}
          >
            Ledger
          </span>
        </button>
      </div>
    </nav>
  );
}
