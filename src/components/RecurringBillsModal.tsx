import { X } from 'lucide-react';
import type { ExpenseCategory, RecurringExpenseRule } from '../types/expense';
import type { CustomSubCategoryMap } from '../utils/storage';
import { RecurringExpensesSection } from './RecurringExpensesSection';

interface RecurringBillsModalProps {
  isOpen: boolean;
  rules: RecurringExpenseRule[];
  homeNames: string[];
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  onChangeRules: (next: RecurringExpenseRule[]) => void;
  onClose: () => void;
}

export function RecurringBillsModal({
  isOpen,
  rules,
  homeNames,
  categories,
  customSubs,
  onChangeRules,
  onClose,
}: RecurringBillsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recurring monthly expenses"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[88dvh] bg-m3-bg rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden shadow-2xl border border-m3-outline-variant/45"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-3 px-5 border-b border-m3-outline-variant/45 shrink-0">
          <div className="w-9 h-1 rounded-full bg-m3-outline-variant mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-m3-on-surface">
                Recurring bills
              </h2>
              <p className="text-[11px] text-m3-on-surface-variant">
                Manage schedules created while logging expenses
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recurring bills"
              className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <RecurringExpensesSection
            rules={rules}
            homeNames={homeNames}
            categories={categories}
            customSubs={customSubs}
            onChangeRules={onChangeRules}
          />
        </div>
      </div>
    </div>
  );
}
