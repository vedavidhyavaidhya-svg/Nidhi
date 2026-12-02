import { Cloud, Lock, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  mode: 'loading' | 'signed_out' | 'not_invited';
  isSigningIn: boolean;
  errorMessage: string | null;
  uninvitedEmail?: string;
  onSignIn: () => void;
  onRetryInviteCheck?: () => void;
  onSignOut?: () => void;
}

export function LoginScreen({
  mode,
  isSigningIn,
  errorMessage,
  uninvitedEmail,
  onSignIn,
  onRetryInviteCheck,
  onSignOut,
}: LoginScreenProps) {
  return (
    <div className="min-h-[100dvh] w-full bg-m3-canvas flex justify-center sm:py-4 sm:px-3 transition-colors duration-200">
      <div className="w-full max-w-[430px] min-h-[100dvh] sm:min-h-0 sm:h-[min(calc(100dvh-2rem),880px)] bg-m3-bg sm:rounded-[32px] sm:shadow-[0_12px_40px_rgba(0,42,42,0.16)] sm:border sm:border-m3-outline-variant/50 flex flex-col justify-between p-6 relative overflow-hidden">
        {/* Top brand mark */}
        <div className="pt-6">
          <div className="flex items-center gap-3.5 mb-3">
            <img
              src="/assets/aistudio/image_b4b9a794.png"
              alt="Nidhi logo"
              className="w-14 h-14 rounded-[18px] object-cover shadow-md ring-1 ring-m3-primary/20 shrink-0"
            />
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-m3-on-surface leading-tight">
                Nidhi
              </h1>
              <p className="text-xs font-semibold text-m3-secondary mt-0.5">
                Expenses &amp; Wealth Ledger
              </p>
            </div>
          </div>
          <p className="text-sm text-m3-on-surface-variant mt-2 leading-relaxed">
            Personal &amp; household Indian Rupee expense ledger with real-time cloud sync.
          </p>
        </div>

        {/* Center state content */}
        <div className="my-6">
          {mode === 'loading' ? (
            <div className="p-5 rounded-[24px] bg-m3-surface border border-m3-outline-variant/55 flex items-center gap-3.5">
              <div className="w-5 h-5 rounded-full border-2 border-m3-primary border-t-transparent animate-spin shrink-0" />
              <div>
                <div className="font-display text-sm font-bold text-m3-on-surface">
                  Connecting to Nidhi Cloud
                </div>
                <p className="text-xs text-m3-on-surface-variant mt-0.5">
                  Checking your account &amp; syncing household ledger...
                </p>
              </div>
            </div>
          ) : mode === 'not_invited' ? (
            <div className="p-5 rounded-[24px] bg-m3-surface border border-m3-outline-variant/60 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-m3-warning-container text-m3-warning flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-m3-on-surface">
                    Invite required
                  </h2>
                  <p className="text-xs text-m3-on-surface-variant mt-1 leading-relaxed">
                    You signed in as{' '}
                    <span className="font-semibold text-m3-on-surface break-all">
                      {uninvitedEmail}
                    </span>
                    , which isn&apos;t added to this household yet. Ask the Nidhi Admin to invite your email under{' '}
                    <span className="font-semibold text-m3-on-surface">
                      Settings → Household members
                    </span>
                    .
                  </p>
                </div>
              </div>

              {errorMessage && (
                <p className="text-xs font-semibold text-m3-error">{errorMessage}</p>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onRetryInviteCheck?.();
                  }}
                  className="flex-1 h-11 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Check invite</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onSignOut?.();
                  }}
                  className="h-11 px-4 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Switch</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-4 rounded-[22px] bg-m3-surface border border-m3-outline-variant/55 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                    <Cloud className="w-4 h-4" strokeWidth={2.2} />
                  </div>
                  <div>
                    <div className="font-display text-xs font-bold text-m3-on-surface">
                      Live multi-device sync
                    </div>
                    <p className="text-xs text-m3-on-surface-variant mt-0.5 leading-snug">
                      Every expense, date &amp; time, recurring bill, and instant notification stays synced across signed-in phones.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 pt-2.5 border-t border-m3-outline-variant/35">
                  <div className="w-9 h-9 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" strokeWidth={2.2} />
                  </div>
                  <div>
                    <div className="font-display text-xs font-bold text-m3-on-surface">
                      Verified Admin &amp; Contributor roles
                    </div>
                    <p className="text-xs text-m3-on-surface-variant mt-0.5 leading-snug">
                      Admin invites family Contributors and approves every deletion request in real time.
                    </p>
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-2xl bg-m3-error-container text-m3-on-error-container text-xs font-semibold">
                  {errorMessage}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom CTA */}
        <div className="pb-4 space-y-3">
          {mode === 'signed_out' && (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => {
                triggerHaptic('selection');
                onSignIn();
              }}
              className="w-full h-[54px] px-5 rounded-full bg-white hover:bg-[#F8FAFA] text-[#1F1F1F] border border-[#747775]/45 shadow-sm font-display text-sm font-bold inline-flex items-center justify-center gap-3 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          )}

          <PWAInstallButton variant="pill" />

          <p className="text-[11px] text-center text-m3-on-surface-variant">
            Strictly manual entry · No bank linking or SMS reading ·{' '}
            <a
              href="/privacy.html"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-m3-primary"
            >
              Privacy Policy
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
