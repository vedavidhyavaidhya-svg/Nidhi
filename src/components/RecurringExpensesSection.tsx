import { Pencil, Plus, Repeat, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PAYMENT_MODES,
  type ExpenseCategory,
  type Household,
  type PaymentMode,
  type RecurringExpenseRule,
} from '../types/expense';
import { resolveSubCategoriesForCategory } from '../utils/categories';
import { formatINR, getLocalDateString } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';
import {
  formatOrdinalDay,
  formatScheduledDateShort,
  getMonthKey,
  getNextScheduledDateLabel,
  getScheduledDateForMonth,
} from '../utils/recurring';
import { createRecurringRuleId, type CustomSubCategoryMap } from '../utils/storage';

interface RecurringExpensesSectionProps {
  rules: RecurringExpenseRule[];
  homeNames: string[];
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
  onChangeRules: (nextRules: RecurringExpenseRule[]) => void;
}

interface RuleTemplate {
  label: string;
  title: string;
  category: ExpenseCategory;
  subCategory: string;
  paymentMode: PaymentMode;
  dayOfMonth: number;
}

const QUICK_TEMPLATES: RuleTemplate[] = [
  {
    label: 'House Rent',
    title: 'House Rent',
    category: 'Household/Maintenance',
    subCategory: 'House Rent',
    paymentMode: 'Debit / Bank',
    dayOfMonth: 1,
  },
  {
    label: 'Internet / Wi-Fi',
    title: 'Internet Bill',
    category: 'Utilities',
    subCategory: 'Broadband / Wi-Fi',
    paymentMode: 'UPI',
    dayOfMonth: 5,
  },
  {
    label: 'Maid / Cook',
    title: 'Maid / Cook Salary',
    category: 'Household/Maintenance',
    subCategory: 'Maid / Cook Salary',
    paymentMode: 'Cash',
    dayOfMonth: 1,
  },
  {
    label: 'Society Maint.',
    title: 'Society Maintenance',
    category: 'Household/Maintenance',
    subCategory: 'Society Maintenance',
    paymentMode: 'UPI',
    dayOfMonth: 5,
  },
];

const DAYS_OF_MONTH = Array.from({ length: 31 }, (_, i) => i + 1);

interface RuleDraft {
  id: string | null; // null = adding new
  title: string;
  amountStr: string;
  category: ExpenseCategory;
  subCategory: string;
  home: Household;
  paymentMode: PaymentMode;
  dayOfMonth: number;
  note: string;
  enabled: boolean;
  includeCurrentMonth: boolean;
  existingLastGeneratedMonth?: string;
  existingCreatedAt?: string;
}

export function RecurringExpensesSection({
  rules,
  homeNames,
  categories,
  customSubs,
  onChangeRules,
}: RecurringExpensesSectionProps) {
  const [editorDraft, setEditorDraft] = useState<RuleDraft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  const defaultHome = homeNames[0] || 'Own Home';
  const today = new Date();
  const todayStr = getLocalDateString(today);
  const currentMonthKey = getMonthKey(today);

  const activeMonthlyTotal = useMemo(
    () => rules.filter((r) => r.enabled).reduce((sum, r) => sum + r.amount, 0),
    [rules]
  );

  const activeCount = useMemo(() => rules.filter((r) => r.enabled).length, [rules]);

  const availableCategories = useMemo(
    () =>
      Array.from(
        new Set([...categories, ...(editorDraft ? [editorDraft.category] : [])].filter(Boolean))
      ),
    [categories, editorDraft]
  );

  const subOptions = useMemo(() => {
    if (!editorDraft) return [];
    const resolved = resolveSubCategoriesForCategory(editorDraft.category, customSubs);
    const merged = Array.from(new Set([...resolved, editorDraft.subCategory].filter(Boolean)));
    return merged.length > 0 ? merged : ['General'];
  }, [editorDraft, customSubs]);

  const openNewEditor = (template?: RuleTemplate) => {
    triggerHaptic('selection');
    setDraftError(null);
    const fallbackCat = categories[0] || 'Household/Maintenance';
    const cat: ExpenseCategory =
      template?.category && categories.includes(template.category)
        ? template.category
        : template?.category ?? fallbackCat;
    const catSubs = resolveSubCategoriesForCategory(cat, customSubs);
    setEditorDraft({
      id: null,
      title: template?.title ?? '',
      amountStr: '',
      category: cat,
      subCategory: template?.subCategory ?? catSubs[0] ?? 'General',
      home: defaultHome,
      paymentMode: template?.paymentMode ?? 'UPI',
      dayOfMonth: template?.dayOfMonth ?? 1,
      note: '',
      enabled: true,
      includeCurrentMonth: true,
    });
  };

  const openEditEditor = (rule: RecurringExpenseRule) => {
    triggerHaptic('selection');
    setDraftError(null);
    setEditorDraft({
      id: rule.id,
      title: rule.title,
      amountStr: String(rule.amount),
      category: rule.category,
      subCategory: rule.subCategory,
      home: homeNames.includes(rule.home) ? rule.home : defaultHome,
      paymentMode: rule.paymentMode,
      dayOfMonth: rule.dayOfMonth,
      note: rule.note,
      enabled: rule.enabled,
      includeCurrentMonth: rule.lastGeneratedMonth !== currentMonthKey,
      existingLastGeneratedMonth: rule.lastGeneratedMonth,
      existingCreatedAt: rule.createdAt,
    });
  };

  const handleSaveRuleDraft = () => {
    if (!editorDraft) return;
    const trimmedTitle = editorDraft.title.trim();
    const parsedAmount = Math.round((parseFloat(editorDraft.amountStr) || 0) * 100) / 100;

    if (!trimmedTitle) {
      triggerHaptic('error');
      setDraftError('Enter a name for this recurring expense (e.g. House Rent).');
      return;
    }
    if (parsedAmount <= 0) {
      triggerHaptic('error');
      setDraftError('Enter an amount greater than ₹0.');
      return;
    }

    const thisMonthScheduledDate = getScheduledDateForMonth(
      today.getFullYear(),
      today.getMonth() + 1,
      editorDraft.dayOfMonth
    );
    const isDueThisMonth = thisMonthScheduledDate <= todayStr;

    let lastGeneratedMonth = editorDraft.existingLastGeneratedMonth;
    if (!editorDraft.id) {
      // New rule: if due date already passed / is today and user opts out of this month, start next month
      lastGeneratedMonth =
        isDueThisMonth && !editorDraft.includeCurrentMonth ? currentMonthKey : undefined;
    }

    const savedRule: RecurringExpenseRule = {
      id: editorDraft.id ?? createRecurringRuleId(trimmedTitle),
      title: trimmedTitle,
      amount: parsedAmount,
      category: editorDraft.category,
      subCategory:
        editorDraft.subCategory.trim() ||
        resolveSubCategoriesForCategory(editorDraft.category, customSubs)[0] ||
        'General',
      home: homeNames.includes(editorDraft.home) ? editorDraft.home : defaultHome,
      paymentMode: editorDraft.paymentMode,
      dayOfMonth: Math.min(31, Math.max(1, Math.round(editorDraft.dayOfMonth))),
      note: editorDraft.note.trim(),
      enabled: editorDraft.enabled,
      lastGeneratedMonth,
      createdAt: editorDraft.existingCreatedAt ?? new Date().toISOString(),
    };

    if (editorDraft.id) {
      onChangeRules(rules.map((r) => (r.id === editorDraft.id ? savedRule : r)));
    } else {
      onChangeRules([...rules, savedRule]);
    }

    triggerHaptic('stepAdvance');
    setDraftError(null);
    setEditorDraft(null);
  };

  const handleToggleRule = (id: string) => {
    triggerHaptic('selection');
    onChangeRules(
      rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleDeleteRule = (id: string) => {
    triggerHaptic('backspace');
    onChangeRules(rules.filter((r) => r.id !== id));
    if (editorDraft?.id === id) {
      setEditorDraft(null);
    }
  };

  const draftScheduledThisMonth = editorDraft
    ? getScheduledDateForMonth(today.getFullYear(), today.getMonth() + 1, editorDraft.dayOfMonth)
    : '';
  const draftDueAlreadyThisMonth = Boolean(editorDraft && draftScheduledThisMonth <= todayStr);

  return (
    <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-m3-on-surface-variant">
            <Repeat className="w-3.5 h-3.5 text-m3-primary shrink-0" />
            <span>Recurring expenses</span>
          </span>
          {rules.length > 0 && (
            <p className="text-[11px] text-m3-on-surface-variant tabular-nums mt-0.5">
              {activeCount} active · {formatINR(activeMonthlyTotal)}/mo
            </p>
          )}
        </div>

        {!editorDraft && (
          <button
            type="button"
            onClick={() => openNewEditor()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-m3-primary-container/80 hover:bg-m3-primary-container text-m3-on-primary-container text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>Add recurring</span>
          </button>
        )}
      </div>

      {/* Inline Add / Edit Form */}
      {editorDraft && (
        <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-primary/45 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold text-m3-on-surface">
              {editorDraft.id ? 'Edit recurring expense' : 'New recurring expense'}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setEditorDraft(null);
                setDraftError(null);
              }}
              aria-label="Cancel recurring expense editor"
              className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Quick-fill templates when creating */}
          {!editorDraft.id && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setDraftError(null);
                    setEditorDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            title: tpl.title,
                            category: tpl.category,
                            subCategory: tpl.subCategory,
                            paymentMode: tpl.paymentMode,
                            dayOfMonth: tpl.dayOfMonth,
                          }
                        : prev
                    );
                  }}
                  className="px-2.5 py-1 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-[11px] font-semibold text-m3-on-surface whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}

          <div>
            <label
              htmlFor="rec-title"
              className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
            >
              Expense name
            </label>
            <input
              id="rec-title"
              type="text"
              maxLength={40}
              value={editorDraft.title}
              onChange={(e) => {
                setDraftError(null);
                setEditorDraft({ ...editorDraft, title: e.target.value });
              }}
              placeholder="e.g. House Rent, ACT Fibernet"
              className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-sm font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="rec-amount"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Amount (₹)
              </label>
              <input
                id="rec-amount"
                type="number"
                inputMode="decimal"
                min="1"
                step="any"
                value={editorDraft.amountStr}
                onChange={(e) => {
                  setDraftError(null);
                  setEditorDraft({ ...editorDraft, amountStr: e.target.value });
                }}
                placeholder="15000"
                className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 font-display font-bold tabular-nums text-sm text-m3-on-surface focus:outline-none focus:border-m3-primary"
              />
            </div>

            <div>
              <label
                htmlFor="rec-day"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Day of month
              </label>
              <select
                id="rec-day"
                value={editorDraft.dayOfMonth}
                onChange={(e) =>
                  setEditorDraft({ ...editorDraft, dayOfMonth: Number(e.target.value) })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface tabular-nums focus:outline-none focus:border-m3-primary"
              >
                {DAYS_OF_MONTH.map((day) => (
                  <option key={day} value={day}>
                    Every {formatOrdinalDay(day)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="rec-home"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Household
              </label>
              <select
                id="rec-home"
                value={editorDraft.home}
                onChange={(e) => setEditorDraft({ ...editorDraft, home: e.target.value })}
                className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {homeNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="rec-payment"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Payment mode
              </label>
              <select
                id="rec-payment"
                value={editorDraft.paymentMode}
                onChange={(e) =>
                  setEditorDraft({ ...editorDraft, paymentMode: e.target.value as PaymentMode })
                }
                className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="rec-category"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Category
              </label>
              <select
                id="rec-category"
                value={editorDraft.category}
                onChange={(e) => {
                  const nextCat = e.target.value as ExpenseCategory;
                  setEditorDraft({
                    ...editorDraft,
                    category: nextCat,
                    subCategory:
                      resolveSubCategoriesForCategory(nextCat, customSubs)[0] || 'General',
                  });
                }}
                className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {availableCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="rec-sub"
                className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
              >
                Sub-category
              </label>
              <select
                id="rec-sub"
                value={editorDraft.subCategory}
                onChange={(e) => setEditorDraft({ ...editorDraft, subCategory: e.target.value })}
                className="w-full h-10 px-2.5 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface focus:outline-none focus:border-m3-primary"
              >
                {subOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="rec-note"
              className="block text-[11px] font-medium text-m3-on-surface-variant mb-1"
            >
              Quick note (optional)
            </label>
            <input
              id="rec-note"
              type="text"
              maxLength={100}
              value={editorDraft.note}
              onChange={(e) => setEditorDraft({ ...editorDraft, note: e.target.value })}
              placeholder="e.g. Monthly auto-pay or landlord transfer"
              className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
            />
          </div>

          {/* Schedule timing hint / current-month toggle */}
          {!editorDraft.id && draftDueAlreadyThisMonth ? (
            <label className="flex items-start gap-2.5 rounded-xl bg-m3-surface-container/75 px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={editorDraft.includeCurrentMonth}
                onChange={(e) =>
                  setEditorDraft({ ...editorDraft, includeCurrentMonth: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-m3-primary cursor-pointer"
              />
              <span className="text-[11px] text-m3-on-surface leading-snug">
                Auto-log for this month ({formatScheduledDateShort(draftScheduledThisMonth)}) right after saving Settings
              </span>
            </label>
          ) : (
            <p className="text-[11px] text-m3-on-surface-variant">
              {editorDraft.dayOfMonth >= 29
                ? `Auto-logs on the ${formatOrdinalDay(editorDraft.dayOfMonth)} (or last day in shorter months).`
                : `Auto-logs on the ${formatOrdinalDay(editorDraft.dayOfMonth)} of every month.`}
            </p>
          )}

          {draftError && <p className="text-xs font-semibold text-m3-error">{draftError}</p>}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setEditorDraft(null);
                setDraftError(null);
              }}
              className="flex-1 h-10 rounded-full bg-m3-surface-container text-m3-on-surface font-display text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveRuleDraft}
              className="flex-1 h-10 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold cursor-pointer"
            >
              {editorDraft.id ? 'Update rule' : 'Add to schedule'}
            </button>
          </div>
        </div>
      )}

      {/* Existing Recurring Rules List or Empty State */}
      {rules.length === 0 && !editorDraft ? (
        <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/55 space-y-2.5">
          <p className="text-xs text-m3-on-surface-variant leading-relaxed">
            Define monthly bills like house rent or broadband to automatically generate ledger entries on their due date.
          </p>
          <div className="flex items-center gap-1.5 flex-wrap">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => openNewEditor(tpl)}
                className="px-2.5 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-[11px] font-semibold text-m3-on-surface inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-m3-primary" strokeWidth={2.5} />
                <span>{tpl.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        rules.length > 0 && (
          <div className="space-y-2">
            {rules.map((rule) => {
              const loggedThisMonth = rule.lastGeneratedMonth === currentMonthKey;
              const nextLabel = getNextScheduledDateLabel(rule, today);

              return (
                <div
                  key={rule.id}
                  className={`p-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-1.5 transition-opacity ${
                    rule.enabled ? '' : 'opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                        {rule.title}
                      </div>
                      <div className="text-[11px] text-m3-on-surface-variant mt-0.5">
                        {rule.home} · Every {formatOrdinalDay(rule.dayOfMonth)} · {rule.subCategory} · {rule.paymentMode}
                      </div>
                    </div>
                    <span className="font-display text-sm font-extrabold text-m3-on-surface tabular-nums shrink-0">
                      {formatINR(rule.amount)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-m3-outline-variant/30">
                    <span className="text-[11px] text-m3-on-surface-variant">
                      {loggedThisMonth && rule.enabled ? `Logged this month · ${nextLabel}` : nextLabel}
                    </span>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.enabled}
                        aria-label={`Toggle ${rule.title}`}
                        onClick={() => handleToggleRule(rule.id)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-m3-on-surface-variant cursor-pointer"
                      >
                        <span>{rule.enabled ? 'On' : 'Off'}</span>
                        <span
                          aria-hidden="true"
                          className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                            rule.enabled
                              ? 'bg-m3-primary justify-end'
                              : 'bg-m3-surface-highest justify-start'
                          }`}
                        >
                          <span className="w-3.5 h-3.5 rounded-full bg-white dark:bg-m3-on-primary block shadow-sm" />
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditEditor(rule)}
                        aria-label={`Edit ${rule.title}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-primary hover:underline cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        aria-label={`Delete ${rule.title}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-m3-on-surface-variant hover:text-m3-error cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
