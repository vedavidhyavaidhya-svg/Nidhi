import { AlertTriangle, Check, StickyNote } from 'lucide-react';
import type { DuplicateMatchItem } from '../utils/duplicateGuard';

interface DuplicateWarningBannerProps {
  matches: DuplicateMatchItem[];
  entityLabel: string;
  awaitingConfirm?: boolean;
  onCancel?: () => void;
  onSaveAnyway?: () => void;
  isSaving?: boolean;
}

export function DuplicateWarningBanner({
  matches,
  entityLabel,
  awaitingConfirm = false,
  onCancel,
  onSaveAnyway,
  isSaving = false,
}: DuplicateWarningBannerProps) {
  if (matches.length === 0) return null;

  const hasExact = matches.some((m) => m.confidence === 'exact');

  return (
    <div
      role="alert"
      className={`rounded-[22px] p-3.5 border space-y-2.5 transition-all ${
        awaitingConfirm
          ? 'bg-m3-warning-container border-m3-warning shadow-sm'
          : 'bg-m3-warning-container/75 border-m3-warning/45'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-m3-warning/15 text-m3-warning flex items-center justify-center shrink-0 mt-0.5">
          <AlertTriangle className="w-4 h-4" strokeWidth={2.4} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-xs font-extrabold text-m3-on-surface">
            {hasExact
              ? `Possible duplicate ${entityLabel} found`
              : `Similar ${entityLabel} already logged`}
          </p>
          <p className="text-[11px] text-m3-on-surface-variant leading-snug mt-0.5">
            {awaitingConfirm
              ? `Confirm if you still want to save this ${entityLabel}, or cancel to avoid a duplicate.`
              : `Review ${matches.length === 1 ? 'this existing entry' : 'these existing entries'} before saving.`}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        {matches.map((item) => (
          <div
            key={item.id}
            className="rounded-xl bg-m3-bg/85 border border-m3-outline-variant/45 px-3 py-2 text-xs space-y-0.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-display font-bold text-m3-on-surface truncate">
                {item.headline}
              </p>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                  item.confidence === 'exact'
                    ? 'bg-m3-warning/20 text-m3-warning'
                    : 'bg-m3-surface-container text-m3-on-surface-variant'
                }`}
              >
                {item.confidence === 'exact' ? 'Exact match' : 'Similar'}
              </span>
            </div>
            <p className="text-[11px] text-m3-on-surface-variant tabular-nums">
              {item.subline}
            </p>
            {item.note && (
              <p className="text-[11px] text-m3-on-surface-variant inline-flex items-center gap-1 pt-0.5 max-w-full">
                <StickyNote className="w-3 h-3 shrink-0 opacity-75" />
                <span className="truncate">{item.note}</span>
              </p>
            )}
          </div>
        ))}
      </div>

      {awaitingConfirm && onSaveAnyway && (
        <div className="flex items-center gap-2 pt-1">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-3.5 rounded-full bg-m3-bg border border-m3-outline-variant text-m3-on-surface font-display text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={isSaving}
            onClick={onSaveAnyway}
            className="flex-1 h-9 px-3.5 rounded-full bg-m3-warning text-white font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>{isSaving ? 'Saving...' : 'Save Anyway'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
