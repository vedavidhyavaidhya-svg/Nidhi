import {
  ArrowLeft,
  ArrowRight,
  Check,
  Fuel,
  Package,
  Plus,
  ShoppingBasket,
  Stethoscope,
  Tag,
  UtensilsCrossed,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useState, type ComponentType, type FormEvent } from 'react';
import type { ExpenseCategory } from '../types/expense';
import { resolveSubCategoriesForCategory } from '../utils/categories';
import { triggerHaptic } from '../utils/haptics';
import type { CustomSubCategoryMap } from '../utils/storage';

interface StepCategoryProps {
  selectedCategory: ExpenseCategory | null;
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  onSelectCategory: (category: ExpenseCategory) => void;
  onAddCustomCategory: (label: string) => void;
  onBack: () => void;
  onNext: () => void;
}

interface CategoryVisualMeta {
  icon: ComponentType<{ className?: string; strokeWidth?: number }>;
  subtitle: string;
  tintBg: string;
  tintText: string;
}

const CATEGORY_META: Record<string, CategoryVisualMeta> = {
  Groceries: {
    icon: ShoppingBasket,
    subtitle: 'Veggies, milk, staples',
    tintBg: 'bg-[#DFF2E7] dark:bg-[#143D28]',
    tintText: 'text-[#14532D] dark:text-[#98E6B8]',
  },
  'Tiffin/Dining': {
    icon: UtensilsCrossed,
    subtitle: 'Coffee, tiffin, meals',
    tintBg: 'bg-[#FDECD8] dark:bg-[#4A2B12]',
    tintText: 'text-[#7C2D12] dark:text-[#FCD19C]',
  },
  Utilities: {
    icon: Zap,
    subtitle: 'EB, gas, Wi-Fi, water',
    tintBg: 'bg-[#E1EFFA] dark:bg-[#173257]',
    tintText: 'text-[#1E3A8A] dark:text-[#A9D1FF]',
  },
  'Fuel/Commute': {
    icon: Fuel,
    subtitle: 'Petrol, auto, cab, toll',
    tintBg: 'bg-[#ECE7FA] dark:bg-[#312159]',
    tintText: 'text-[#4C1D95] dark:text-[#D1C0FF]',
  },
  Medical: {
    icon: Stethoscope,
    subtitle: 'Pharmacy, doctor, labs',
    tintBg: 'bg-[#FCE4E6] dark:bg-[#4D1723]',
    tintText: 'text-[#881337] dark:text-[#FFB3C1]',
  },
  'Household/Maintenance': {
    icon: Wrench,
    subtitle: 'Help, repairs, rent',
    tintBg: 'bg-[#DFEFEF] dark:bg-[#113D3D]',
    tintText: 'text-[#004F4F] dark:text-[#92EAE7]',
  },
  Other: {
    icon: Package,
    subtitle: 'Gifts, temple, personal',
    tintBg: 'bg-[#E7ECEB] dark:bg-[#2A3737]',
    tintText: 'text-[#2D3A3A] dark:text-[#CFDCDC]',
  },
};

const CUSTOM_CATEGORY_META: CategoryVisualMeta = {
  icon: Tag,
  subtitle: 'Custom category',
  tintBg: 'bg-m3-primary-container/80',
  tintText: 'text-m3-on-primary-container',
};

export function StepCategory({
  selectedCategory,
  categories,
  customSubs,
  onSelectCategory,
  onAddCustomCategory,
  onBack,
  onNext,
}: StepCategoryProps) {
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customValue, setCustomValue] = useState('');

  const mergedCategories = Array.from(new Set(categories.filter(Boolean)));

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customValue.trim();
    if (!cleaned) return;

    // Match existing category case-insensitively to prevent duplicates
    const existingMatch = mergedCategories.find(
      (cat) => cat.toLowerCase() === cleaned.toLowerCase()
    );
    if (existingMatch) {
      onSelectCategory(existingMatch);
    } else {
      onAddCustomCategory(cleaned);
      onSelectCategory(cleaned);
    }
    setCustomValue('');
    setShowCustomInput(false);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between px-4 pt-2.5 pb-4">
      <div className="flex-1 min-h-0 overflow-y-auto pb-3">
        <div className="flex items-baseline justify-between gap-2 mb-0.5">
          <h1 className="font-display text-xl font-bold tracking-tight text-m3-on-surface">
            Select category
          </h1>
          <span className="text-[11px] font-semibold text-m3-on-surface-variant tabular-nums">
            {mergedCategories.length} categories
          </span>
        </div>
        <p className="text-xs text-m3-on-surface-variant mb-3.5">
          Tap a category to continue, or add your own.
        </p>

        {/* Compact 2-Column Category Grid */}
        <div className="grid grid-cols-2 gap-2">
          {mergedCategories.map((category) => {
            const meta = CATEGORY_META[category] ?? CUSTOM_CATEGORY_META;
            const Icon = meta.icon;
            const isSelected = selectedCategory === category;
            const liveSubs = resolveSubCategoriesForCategory(category, customSubs);
            const dynamicSubtitle =
              liveSubs.length > 0 ? liveSubs.slice(0, 3).join(', ') : meta.subtitle;

            return (
              <button
                key={category}
                type="button"
                onClick={() => onSelectCategory(category)}
                className={`relative text-left px-3 py-2.5 rounded-[18px] border min-h-[56px] flex items-center gap-2.5 transition-all duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary ${
                  isSelected
                    ? 'bg-m3-primary-container border-m3-primary text-m3-on-primary-container shadow-sm'
                    : 'bg-m3-surface border-m3-outline-variant/55 text-m3-on-surface hover:bg-m3-surface-low'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isSelected
                      ? 'bg-m3-primary text-m3-on-primary'
                      : `${meta.tintBg} ${meta.tintText}`
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2.2} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="font-display text-[13px] font-bold leading-tight truncate">
                    {category}
                  </div>
                  <div
                    className={`text-[10px] mt-0.5 truncate leading-tight ${
                      isSelected ? 'text-m3-on-primary-container/80' : 'text-m3-on-surface-variant'
                    }`}
                  >
                    {dynamicSubtitle}
                  </div>
                </div>

                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="w-5 h-5 rounded-full bg-m3-primary text-m3-on-primary flex items-center justify-center shrink-0"
                  >
                    <Check className="w-3 h-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}

          {/* + New Category Trigger Tile (matches StepSubCategory's + Custom UX) */}
          {!showCustomInput && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowCustomInput(true);
              }}
              className="px-3 py-2.5 rounded-[18px] border border-dashed border-m3-primary bg-m3-primary-container/45 hover:bg-m3-primary-container text-m3-on-primary-container min-h-[56px] flex items-center justify-center gap-1.5 text-[13px] font-display font-bold active:scale-[0.97] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
            >
              <Plus className="w-4 h-4 shrink-0" strokeWidth={2.5} />
              <span>New category</span>
            </button>
          )}
        </div>

        {/* Inline Custom Category Input */}
        {showCustomInput && (
          <form
            onSubmit={handleCustomSubmit}
            className="mt-3 p-3.5 rounded-[22px] bg-m3-surface border border-m3-primary/45 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <label
                htmlFor="custom-category-input"
                className="font-display text-sm font-bold text-m3-on-surface"
              >
                New category
              </label>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setShowCustomInput(false);
                  setCustomValue('');
                }}
                aria-label="Close new category input"
                className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              id="custom-category-input"
              type="text"
              autoFocus
              maxLength={32}
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              placeholder="e.g. Education, Travel, Pets, Fitness..."
              className="w-full h-11 px-3.5 rounded-2xl bg-m3-surface-low border border-m3-outline-variant text-m3-on-surface placeholder:text-m3-outline text-sm focus:outline-none focus:border-m3-primary"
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
              Add &amp; Continue
            </button>
          </form>
        )}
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

        {selectedCategory && (
          <button
            type="button"
            onClick={onNext}
            className="flex-1 h-[50px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
          >
            <span>Next</span>
            <ArrowRight className="w-4 h-4" strokeWidth={2.4} />
          </button>
        )}
      </div>
    </div>
  );
}
