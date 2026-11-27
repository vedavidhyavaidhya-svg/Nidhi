import { ArrowLeft, ArrowRight, Check, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { SUB_CATEGORIES, type ExpenseCategory } from '../types/expense';

interface StepSubCategoryProps {
  category: ExpenseCategory;
  selectedSubCategory: string;
  customSubCategories: string[];
  onSelectSubCategory: (subCategory: string) => void;
  onAddCustomSubCategory: (category: ExpenseCategory, label: string) => void;
  onBack: () => void;
  onNext: () => void;
}

export function StepSubCategory({
  category,
  selectedSubCategory,
  customSubCategories,
  onSelectSubCategory,
  onAddCustomSubCategory,
  onBack,
  onNext,
}: StepSubCategoryProps) {
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customValue, setCustomValue] = useState('');

  const builtIn = SUB_CATEGORIES[category] || [];
  const mergedOptions = Array.from(
    new Set([
      ...(builtIn.length > 0 ? builtIn : ['General']),
      ...customSubCategories,
    ])
  );

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customValue.trim();
    if (!cleaned) return;
    onAddCustomSubCategory(category, cleaned);
    onSelectSubCategory(cleaned);
    setCustomValue('');
    setShowCustomInput(false);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-3 pb-4">
      <div className="flex-1 min-h-0 overflow-y-auto pb-4">
        <h1 className="font-display text-2xl font-bold tracking-tight text-m3-on-surface mb-1">
          Pick a sub-category
        </h1>
        <p className="text-sm text-m3-on-surface-variant mb-5">
          Showing options for <span className="font-semibold text-m3-on-surface">{category}</span>
        </p>

        {/* Dynamic Sub-Category Pill Chips */}
        <div className="flex flex-wrap gap-2.5">
          {mergedOptions.map((sub) => {
            const isSelected = selectedSubCategory === sub;
            return (
              <button
                key={sub}
                type="button"
                onClick={() => onSelectSubCategory(sub)}
                className={`min-h-[48px] px-4 py-2.5 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isSelected
                    ? 'bg-m3-primary text-m3-on-primary border-m3-primary shadow-sm'
                    : 'bg-m3-surface text-m3-on-surface border-m3-outline-variant/70 hover:bg-m3-surface-low'
                }`}
              >
                {isSelected && <Check className="w-4 h-4 shrink-0" strokeWidth={2.8} />}
                <span>{sub}</span>
              </button>
            );
          })}

          {/* + Custom Trigger Chip */}
          {!showCustomInput && (
            <button
              type="button"
              onClick={() => setShowCustomInput(true)}
              className="min-h-[48px] px-4 py-2.5 rounded-full border border-dashed border-m3-primary bg-m3-primary-container/50 hover:bg-m3-primary-container text-m3-on-primary-container text-sm font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} />
              <span>Custom</span>
            </button>
          )}
        </div>

        {/* Inline Custom Sub-Category Input */}
        {showCustomInput && (
          <form
            onSubmit={handleCustomSubmit}
            className="mt-4 p-4 rounded-[24px] bg-m3-surface border border-m3-primary/40 space-y-3"
          >
            <div className="flex items-center justify-between">
              <label
                htmlFor="custom-sub-input"
                className="font-display text-sm font-bold text-m3-on-surface"
              >
                New {category} sub-category
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowCustomInput(false);
                  setCustomValue('');
                }}
                aria-label="Close custom sub-category input"
                className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              id="custom-sub-input"
              type="text"
              autoFocus
              maxLength={40}
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              placeholder="e.g. Organic Honey, Coconut Oil..."
              className="w-full h-12 px-4 rounded-2xl bg-m3-surface-low border border-m3-outline-variant text-m3-on-surface placeholder:text-m3-outline text-sm focus:outline-none focus:border-m3-primary"
            />

            <button
              type="submit"
              disabled={!customValue.trim()}
              className={`w-full h-11 rounded-full font-display text-sm font-bold transition-all ${
                customValue.trim()
                  ? 'bg-m3-primary text-m3-on-primary hover:bg-m3-primary-hover active:scale-[0.98] cursor-pointer'
                  : 'bg-m3-surface-highest text-m3-outline cursor-not-allowed'
              }`}
            >
              Add & Continue
            </button>
          </form>
        )}
      </div>

      {/* Bottom Navigation */}
      <div className="pt-3 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="h-[52px] px-5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={2.4} />
          <span>Back</span>
        </button>

        {selectedSubCategory && (
          <button
            type="button"
            onClick={onNext}
            className="flex-1 h-[52px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
          >
            <span>Next</span>
            <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
          </button>
        )}
      </div>
    </div>
  );
}
