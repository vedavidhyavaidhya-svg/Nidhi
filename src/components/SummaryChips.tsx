import { Pencil } from 'lucide-react';
import type { WizardDraft, WizardStep } from '../types/expense';
import { formatFriendlyDate, formatINR } from '../utils/finance';

interface SummaryChipsProps {
  currentStep: WizardStep;
  draft: WizardDraft;
  numericAmount: number;
  onJumpToStep: (step: WizardStep) => void;
}

interface ChipItem {
  step: WizardStep;
  label: string;
}

export function SummaryChips({
  currentStep,
  draft,
  numericAmount,
  onJumpToStep,
}: SummaryChipsProps) {
  if (currentStep <= 1) return null;

  const chips: ChipItem[] = [];

  if (currentStep > 1 && draft.home) {
    chips.push({ step: 1, label: draft.home });
  }
  if (currentStep > 2 && numericAmount > 0) {
    chips.push({ step: 2, label: formatINR(numericAmount) });
  }
  if (currentStep > 3 && draft.category) {
    chips.push({ step: 3, label: draft.category });
  }
  if (currentStep > 4 && draft.subCategory) {
    chips.push({ step: 4, label: draft.subCategory });
  }
  if (currentStep > 5) {
    chips.push({
      step: 5,
      label: `${draft.paymentMode} · ${formatFriendlyDate(draft.date)}`,
    });
  }

  if (chips.length === 0) return null;

  return (
    <nav
      aria-label="Completed steps summary"
      className="shrink-0 px-4 pt-3 pb-1 flex items-center gap-2 overflow-x-auto no-scrollbar"
    >
      {chips.map((chip) => (
        <button
          key={chip.step}
          type="button"
          onClick={() => onJumpToStep(chip.step)}
          title={`Edit step ${chip.step}`}
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3.5 py-1.5 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-secondary-container border border-m3-outline-variant/60 text-xs font-medium whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary"
        >
          <span className="tabular-nums font-semibold">{chip.label}</span>
          <Pencil className="w-3 h-3 opacity-60" strokeWidth={2.2} />
        </button>
      ))}
    </nav>
  );
}
