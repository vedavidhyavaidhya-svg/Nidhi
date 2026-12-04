import { RefreshCw, ShieldCheck } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface MandatoryUpdateModalProps {
  isOpen: boolean;
  isApplying: boolean;
  onUpdateNow: () => void;
}

export function MandatoryUpdateModal({
  isOpen,
  isApplying,
  onUpdateNow,
}: MandatoryUpdateModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="mandatory-update-title"
      aria-describedby="mandatory-update-desc"
      className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-sm flex items-center justify-center p-5"
    >
      <div className="w-full max-w-[360px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/60 shadow-2xl p-6 text-center space-y-5">
        <div className="flex flex-col items-center">
          <div className="relative mb-4">
            <img
              src="/assets/aistudio/image_b4b9a794.png"
              alt="Nidhi logo"
              className="w-16 h-16 rounded-[20px] object-cover shadow-md ring-1 ring-m3-primary/25"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-m3-secondary text-white dark:text-[#042929] flex items-center justify-center shadow-sm ring-2 ring-m3-surface"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isApplying ? 'animate-spin' : ''}`}
                strokeWidth={2.5}
              />
            </span>
          </div>

          <h2
            id="mandatory-update-title"
            className="font-display text-xl font-extrabold tracking-tight text-m3-on-surface"
          >
            Update Available
          </h2>

          <p
            id="mandatory-update-desc"
            className="text-xs text-m3-on-surface-variant mt-2 leading-relaxed max-w-[280px]"
          >
            A newer version of Nidhi is ready with the latest features and improvements. Please update now to continue using the app.
          </p>
        </div>

        <button
          type="button"
          disabled={isApplying}
          onClick={() => {
            triggerHaptic('saveSuccess');
            onUpdateNow();
          }}
          className="w-full h-[50px] rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all disabled:opacity-75 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isApplying ? 'animate-spin' : ''}`} strokeWidth={2.4} />
          <span>{isApplying ? 'Updating Nidhi...' : 'Update Now'}</span>
        </button>

        <div className="inline-flex items-center justify-center gap-1.5 text-[11px] text-m3-on-surface-variant">
          <ShieldCheck className="w-3.5 h-3.5 text-m3-secondary shrink-0" strokeWidth={2.2} />
          <span>Your cloud ledger data stays safely synced</span>
        </div>
      </div>
    </div>
  );
}
