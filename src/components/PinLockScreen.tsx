import { ArrowLeft, Delete, Lock, LogOut, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createOrUpdateAppPin, verifyAppPin } from '../utils/appLock';
import { triggerHaptic } from '../utils/haptics';

export type PinScreenMode = 'setup' | 'unlock' | 'change' | 'verify_disable';

interface PinLockScreenProps {
  mode: PinScreenMode;
  uid: string;
  userName: string;
  userEmail: string;
  onSuccess: () => void;
  onCancel?: () => void;
  onForgotPinSignOut?: () => void;
}

type InternalStage = 'enter_current' | 'create_new' | 'confirm_new' | 'unlock';

const MAX_ATTEMPTS = 5;
const COOLDOWN_SECONDS = 30;

export function PinLockScreen({
  mode,
  uid,
  userName,
  userEmail,
  onSuccess,
  onCancel,
  onForgotPinSignOut,
}: PinLockScreenProps) {
  const initialStage: InternalStage =
    mode === 'setup'
      ? 'create_new'
      : mode === 'unlock'
        ? 'unlock'
        : 'enter_current';

  const [stage, setStage] = useState<InternalStage>(initialStage);
  const [digits, setDigits] = useState('');
  const [draftNewPin, setDraftNewPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [cooldownLeft, setCooldownLeft] = useState<number>(0);
  const [showForgotConfirm, setShowForgotConfirm] = useState(false);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!cooldownUntil) {
      setCooldownLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCooldownUntil(0);
        setCooldownLeft(0);
        setFailedAttempts(0);
        setError(null);
      } else {
        setCooldownLeft(remaining);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [cooldownUntil]);

  const handleCompletePin = useCallback(
    async (entered: string) => {
      if (isBusy || cooldownLeft > 0) return;
      setIsBusy(true);

      try {
        if (stage === 'unlock' || stage === 'enter_current') {
          const valid = await verifyAppPin(uid, entered);
          if (!valid) {
            triggerHaptic('error');
            const nextFails = failedAttempts + 1;
            setFailedAttempts(nextFails);
            setDigits('');
            if (nextFails >= MAX_ATTEMPTS) {
              setCooldownUntil(Date.now() + COOLDOWN_SECONDS * 1000);
              setError(`Too many wrong attempts. Try again in ${COOLDOWN_SECONDS}s.`);
            } else {
              const remainingTries = MAX_ATTEMPTS - nextFails;
              setError(
                `Incorrect PIN (${remainingTries} ${remainingTries === 1 ? 'try' : 'tries'} left)`
              );
            }
            return;
          }

          setFailedAttempts(0);
          setError(null);

          if (stage === 'unlock' || mode === 'verify_disable') {
            triggerHaptic('saveSuccess');
            onSuccess();
            return;
          }

          // mode === 'change' -> move to new PIN creation
          triggerHaptic('stepAdvance');
          setDigits('');
          setStage('create_new');
          return;
        }

        if (stage === 'create_new') {
          triggerHaptic('stepAdvance');
          setDraftNewPin(entered);
          setDigits('');
          setError(null);
          setStage('confirm_new');
          return;
        }

        if (stage === 'confirm_new') {
          if (entered !== draftNewPin) {
            triggerHaptic('error');
            setDigits('');
            setError("PINs didn't match. Re-enter to confirm.");
            return;
          }
          await createOrUpdateAppPin(uid, entered);
          triggerHaptic('saveSuccess');
          onSuccess();
        }
      } finally {
        setIsBusy(false);
      }
    },
    [cooldownLeft, draftNewPin, failedAttempts, isBusy, mode, onSuccess, stage, uid]
  );

  const handleDigit = useCallback(
    (d: string) => {
      if (isBusy || cooldownLeft > 0 || showForgotConfirm) return;
      if (digits.length >= 4) return;
      triggerHaptic('keypad');
      setError(null);
      const next = digits + d;
      setDigits(next);

      if (next.length === 4) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          void handleCompletePin(next);
        }, 120);
      }
    },
    [cooldownLeft, digits, handleCompletePin, isBusy, showForgotConfirm]
  );

  const handleBackspace = useCallback(() => {
    if (isBusy || showForgotConfirm || digits.length === 0) return;
    triggerHaptic('backspace');
    setError(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [digits.length, isBusy, showForgotConfirm]);

  const handleClear = useCallback(() => {
    if (isBusy || showForgotConfirm || digits.length === 0) return;
    triggerHaptic('backspace');
    setError(null);
    setDigits('');
  }, [digits.length, isBusy, showForgotConfirm]);

  // Desktop keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (onCancel) {
          onCancel();
        } else {
          handleClear();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleClear, handleDigit, onCancel]);

  const title =
    stage === 'create_new'
      ? mode === 'change'
        ? 'Create new 4-digit PIN'
        : 'Create a 4-digit PIN'
      : stage === 'confirm_new'
        ? 'Confirm your 4-digit PIN'
        : mode === 'verify_disable'
          ? 'Enter PIN to turn off lock'
          : stage === 'enter_current'
            ? 'Enter current 4-digit PIN'
            : 'Unlock Nidhi';

  const subtitle =
    stage === 'create_new'
      ? 'Protect your expense ledger with a 4-digit app lock PIN on this device.'
      : stage === 'confirm_new'
        ? 'Re-enter the same 4 digits to save your app lock PIN.'
        : mode === 'verify_disable'
          ? 'Confirm your current PIN to disable app lock on this device.'
          : stage === 'enter_current'
            ? 'Verify your existing PIN before creating a new one.'
            : `${userName}${userEmail && userEmail !== userName ? ` · ${userEmail}` : ''}`;

  const canGoBackToCreate = stage === 'confirm_new';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[80] bg-m3-canvas flex justify-center sm:py-4 sm:px-3 transition-colors duration-200"
    >
      <div className="w-full max-w-[430px] h-[100dvh] sm:h-[min(calc(100dvh-2rem),880px)] bg-m3-bg sm:rounded-[32px] sm:shadow-[0_12px_40px_rgba(0,42,42,0.2)] sm:border sm:border-m3-outline-variant/50 flex flex-col justify-between p-6 relative overflow-hidden">
        {/* Top bar (Back or Cancel when applicable) */}
        <div className="flex items-center justify-between min-h-[40px]">
          {canGoBackToCreate ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('stepBack');
                setStage('create_new');
                setDraftNewPin('');
                setDigits('');
                setError(null);
              }}
              aria-label="Re-enter new PIN"
              className="min-h-[40px] px-2 -ml-2 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-m3-on-surface-variant hover:text-m3-on-surface hover:bg-m3-surface-high cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Re-enter</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-m3-primary">
              <ShieldCheck className="w-4 h-4" strokeWidth={2.3} />
              <span>Nidhi App Lock</span>
            </div>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onCancel();
              }}
              aria-label="Cancel"
              className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Center Lock Badge, Copy & 4 PIN Dots */}
        <div className="flex flex-col items-center text-center px-2">
          <div className="w-14 h-14 rounded-[20px] bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center mb-4 shadow-sm">
            <Lock className="w-6 h-6" strokeWidth={2.3} />
          </div>

          <h1 className="font-display text-2xl font-extrabold tracking-tight text-m3-on-surface">
            {title}
          </h1>
          <p className="text-xs text-m3-on-surface-variant mt-1.5 max-w-[300px] leading-relaxed truncate-2">
            {subtitle}
          </p>

          {/* 4-Digit PIN Indicator Dots */}
          <div
            aria-label={`${digits.length} of 4 digits entered`}
            className="flex items-center justify-center gap-4 mt-7 mb-3"
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < digits.length;
              return (
                <div
                  key={idx}
                  className={`w-4 h-4 rounded-full transition-all duration-150 ${
                    error
                      ? 'bg-m3-error/25 border-2 border-m3-error scale-105'
                      : filled
                        ? 'bg-m3-primary scale-110 shadow-sm'
                        : 'bg-transparent border-2 border-m3-outline-variant'
                  }`}
                />
              );
            })}
          </div>

          <div className="min-h-[20px] flex items-center justify-center">
            {cooldownLeft > 0 ? (
              <p className="text-xs font-semibold text-m3-error tabular-nums">
                Locked for {cooldownLeft}s due to wrong PIN attempts
              </p>
            ) : error ? (
              <p className="text-xs font-semibold text-m3-error">{error}</p>
            ) : (
              <p className="text-[11px] text-m3-on-surface-variant/80">
                {stage === 'create_new'
                  ? 'Step 1 of 2'
                  : stage === 'confirm_new'
                    ? 'Step 2 of 2'
                    : 'Enter 4 digits'}
              </p>
            )}
          </div>
        </div>

        {/* Bottom Tactile Numeric Keypad */}
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-3 gap-3 max-w-[296px] mx-auto">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                disabled={isBusy || cooldownLeft > 0}
                onClick={() => handleDigit(num)}
                className="h-[62px] rounded-full bg-m3-surface hover:bg-m3-surface-high border border-m3-outline-variant/55 font-display text-2xl font-bold text-m3-on-surface tabular-nums active:scale-95 transition-all disabled:opacity-45 cursor-pointer select-none"
              >
                {num}
              </button>
            ))}

            <button
              type="button"
              disabled={isBusy || digits.length === 0}
              onClick={handleClear}
              className="h-[62px] rounded-full text-xs font-display font-bold text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all disabled:opacity-35 cursor-pointer select-none"
            >
              Clear
            </button>

            <button
              type="button"
              disabled={isBusy || cooldownLeft > 0}
              onClick={() => handleDigit('0')}
              className="h-[62px] rounded-full bg-m3-surface hover:bg-m3-surface-high border border-m3-outline-variant/55 font-display text-2xl font-bold text-m3-on-surface tabular-nums active:scale-95 transition-all disabled:opacity-45 cursor-pointer select-none"
            >
              0
            </button>

            <button
              type="button"
              disabled={isBusy || digits.length === 0}
              onClick={handleBackspace}
              aria-label="Delete last digit"
              className="h-[62px] rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-high active:scale-95 transition-all disabled:opacity-35 cursor-pointer select-none"
            >
              <Delete className="w-6 h-6" strokeWidth={2} />
            </button>
          </div>

          {/* Forgot PIN recovery (unlock / verify_disable / change) */}
          {mode !== 'setup' && onForgotPinSignOut && (
            <div className="text-center pt-1">
              {!showForgotConfirm ? (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setShowForgotConfirm(true);
                  }}
                  className="text-xs font-semibold text-m3-primary hover:underline cursor-pointer"
                >
                  Forgot PIN?
                </button>
              ) : (
                <div className="p-3 rounded-2xl bg-m3-surface border border-m3-outline-variant/65 space-y-2.5 text-left">
                  <p className="text-[11px] text-m3-on-surface-variant leading-snug">
                    Resetting your PIN signs you out of Google on this device so you can re-verify your account and set a new 4-digit PIN. Your cloud data stays safe.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowForgotConfirm(false)}
                      className="flex-1 h-9 rounded-full bg-m3-surface-container text-m3-on-surface text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        onForgotPinSignOut();
                      }}
                      className="flex-1 h-9 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign out &amp; reset</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
