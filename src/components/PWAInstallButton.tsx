import { Download, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { triggerHaptic } from '../utils/haptics';

interface PWAInstallButtonProps {
  variant?: 'card' | 'compact' | 'pill';
  onInstalled?: () => void;
}

export function PWAInstallButton({ variant = 'card', onInstalled }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Automatically hide once running in standalone installed PWA mode
  if (isInstalled) {
    return null;
  }

  // On non-iOS browsers where beforeinstallprompt hasn't fired yet:
  // - In compact/pill locations, stay hidden until installable (or iOS)
  // - In Settings card, show helpful manual "Install / Add to Home Screen" guide button
  const canPromptNative = isInstallable;
  const showCardFallback = variant === 'card';

  if (!canPromptNative && !isIOS && !showCardFallback) {
    return null;
  }

  const handlePress = async () => {
    triggerHaptic('selection');
    if (canPromptNative) {
      const accepted = await install();
      if (accepted) {
        triggerHaptic('saveSuccess');
        onInstalled?.();
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handlePress()}
          aria-label="Install Nidhi app"
          title="Install Nidhi app"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-m3-primary hover:bg-m3-primary-container/60 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-m3-primary shrink-0"
        >
          <Download className="w-5 h-5" strokeWidth={2.2} />
        </button>
      ) : variant === 'pill' ? (
        <button
          type="button"
          onClick={() => void handlePress()}
          className="w-full h-11 px-4 rounded-full bg-m3-primary-container hover:bg-m3-primary-container/80 text-m3-on-primary-container font-display text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" strokeWidth={2.2} />
          <span>{isIOS ? 'Install Nidhi on iPhone / iPad' : 'Install Nidhi App'}</span>
        </button>
      ) : (
        <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-m3-on-surface">
                Install Nidhi app
              </div>
              <div className="text-xs text-m3-on-surface-variant">
                {canPromptNative
                  ? 'Add to home screen for full-screen & offline access'
                  : isIOS
                    ? 'Add to your iPhone or iPad home screen'
                    : 'Install from your browser for app-like access'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handlePress()}
            className="h-9 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={2.3} />
            <span>Install</span>
          </button>
        </div>
      )}

      {/* Guided Install Modal (iOS Safari or manual browser menu fallback) */}
      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-[360px] rounded-[28px] bg-m3-surface border border-m3-outline-variant/65 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                  {isIOS ? <Share className="w-5 h-5" /> : <Smartphone className="w-5 h-5" />}
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-display text-base font-extrabold text-m3-on-surface"
                  >
                    {isIOS ? 'Install on iPhone / iPad' : 'Install Nidhi'}
                  </h3>
                  <p className="text-[11px] text-m3-on-surface-variant">
                    Full-screen home screen app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-m3-on-surface-variant leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap the <strong className="text-m3-on-surface">Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap <strong className="text-m3-on-surface">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-m3-on-surface">Add</strong> to launch Nidhi like a native app.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-m3-on-surface-variant leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open Nidhi directly in <strong className="text-m3-on-surface">Chrome</strong> or <strong className="text-m3-on-surface">Edge</strong> (outside embedded previews).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-m3-primary-container text-m3-on-primary-container font-display font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Tap the browser menu (<strong className="text-m3-on-surface">⋮</strong>) and choose <strong className="text-m3-on-surface">Install app</strong> or <strong className="text-m3-on-surface">Add to Home screen</strong>.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setShowGuideModal(false);
              }}
              className="w-full h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
