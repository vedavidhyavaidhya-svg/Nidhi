import { useEffect } from 'react';
import {
  BookOpenText,
  Landmark,
  Lock,
  PlusCircle,
  Repeat,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react';
import type { AppModule, UserRole } from '../types/expense';
import { triggerHaptic } from '../utils/haptics';

interface SideNavDrawerProps {
  isOpen: boolean;
  activeModule: AppModule;
  userName: string;
  activeRole: UserRole;
  recurringCount: number;
  appLockEnabled: boolean;
  onClose: () => void;
  onSelectModule: (module: AppModule) => void;
  onOpenSettings: () => void;
  onOpenRecurringBills: () => void;
  onLockNow: () => void;
}

export function SideNavDrawer({
  isOpen,
  activeModule,
  userName,
  activeRole,
  recurringCount,
  appLockEnabled,
  onClose,
  onSelectModule,
  onOpenSettings,
  onOpenRecurringBills,
  onLockNow,
}: SideNavDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerHaptic('selection');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAdmin = activeRole === 'admin';

  const navItems: Array<{
    id: AppModule;
    label: string;
    subtitle: string;
    icon: typeof BookOpenText;
  }> = [
    {
      id: 'ledger',
      label: 'Expenses',
      subtitle: 'Ledger, summaries & activity logs',
      icon: BookOpenText,
    },
    {
      id: 'entry',
      label: 'Add Expense',
      subtitle: 'Log a new ₹ entry quickly',
      icon: PlusCircle,
    },
    ...(isAdmin
      ? [
          {
            id: 'investments' as AppModule,
            label: 'Investments',
            subtitle: 'Portfolio, SIPs, FDs, Stocks & Gold',
            icon: TrendingUp,
          },
          {
            id: 'debts' as AppModule,
            label: 'Debts',
            subtitle: 'Loans, EMIs, prepayments & payoff',
            icon: Landmark,
          },
        ]
      : []),
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nidhi navigation menu"
      className="fixed inset-0 z-50 flex justify-start bg-black/45 backdrop-blur-[2px]"
      onClick={() => {
        triggerHaptic('selection');
        onClose();
      }}
    >
      <aside
        className="w-[292px] max-w-[84vw] h-[100dvh] bg-m3-bg border-r border-m3-outline-variant/50 shadow-2xl flex flex-col justify-between overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brand & User Header */}
        <div className="p-4 pb-3.5 border-b border-m3-outline-variant/45 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/image_b4b9a794.png"
              alt="Nidhi logo"
              className="w-10 h-10 rounded-xl object-cover shadow-sm ring-1 ring-m3-primary/20 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-base font-extrabold tracking-tight text-m3-on-surface leading-tight">
                Nidhi
              </div>
              <div className="text-xs font-medium text-m3-on-surface-variant truncate mt-0.5">
                {userName}
              </div>
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-m3-secondary mt-0.5">
                {activeRole === 'admin' ? 'Admin' : 'Contributor'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onClose();
            }}
            aria-label="Close navigation menu"
            className="min-h-[44px] min-w-[44px] -mr-1.5 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  triggerHaptic('selection');
                  onSelectModule(item.id);
                  onClose();
                }}
                className={`w-full min-h-[54px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-left transition-all active:scale-[0.98] cursor-pointer ${
                  isActive
                    ? 'bg-m3-primary-container text-m3-on-primary-container shadow-xs'
                    : 'text-m3-on-surface hover:bg-m3-surface-container/75'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'bg-m3-primary text-m3-on-primary'
                      : 'bg-m3-surface-container text-m3-primary'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2.2} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold leading-snug truncate">
                    {item.label}
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      isActive ? 'text-m3-on-primary-container/80' : 'text-m3-on-surface-variant'
                    }`}
                  >
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-m3-outline-variant/40 space-y-1.5">
            {recurringCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onClose();
                  onOpenRecurringBills();
                }}
                className="w-full min-h-[48px] px-3.5 py-2 rounded-2xl flex items-center justify-between gap-3 text-left text-m3-on-surface hover:bg-m3-surface-container/75 active:scale-[0.98] transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-m3-secondary-container text-m3-on-secondary-container flex items-center justify-center shrink-0">
                    <Repeat className="w-4 h-4" strokeWidth={2.2} />
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold leading-snug">
                      Recurring bills
                    </div>
                    <div className="text-[11px] text-m3-on-surface-variant">
                      {recurringCount} active {recurringCount === 1 ? 'schedule' : 'schedules'}
                    </div>
                  </div>
                </div>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onOpenSettings();
              }}
              className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3 text-left text-m3-on-surface hover:bg-m3-surface-container/75 active:scale-[0.98] transition-all cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-m3-surface-container text-m3-primary flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4" strokeWidth={2.2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-display text-sm font-bold leading-snug">Settings</div>
                <div className="text-[11px] text-m3-on-surface-variant truncate">
                  Categories, members, theme &amp; backups
                </div>
              </div>
            </button>
          </div>
        </nav>

        {/* Drawer Footer: Lock Shortcut */}
        {appLockEnabled && (
          <div className="p-3.5 border-t border-m3-outline-variant/45 bg-m3-surface-low/65">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onClose();
                onLockNow();
              }}
              className="w-full h-10 px-3.5 rounded-full bg-m3-surface border border-m3-outline-variant/65 hover:bg-m3-surface-high text-m3-on-surface font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-m3-primary" strokeWidth={2.2} />
              <span>Lock Nidhi now</span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
