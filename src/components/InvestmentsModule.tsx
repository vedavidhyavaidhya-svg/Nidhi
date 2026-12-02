import {
  ArrowRight,
  Clock,
  Coins,
  Landmark,
  LineChart,
  Menu,
  PieChart,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { formatDateTime12Hour } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';

interface InvestmentsModuleProps {
  userName: string;
  lastBackupAt: string;
  onOpenMenu: () => void;
  onOpenLedger: () => void;
  onStartNewEntry: () => void;
}

const PLANNED_ASSET_CLASSES = [
  {
    title: 'Mutual Funds & SIPs',
    description: 'Track monthly SIP installments, folio goals, and long-term corpus.',
    icon: PieChart,
    tint: 'bg-m3-primary-container text-m3-on-primary-container',
  },
  {
    title: 'Fixed Deposits & RD',
    description: 'Record bank FDs, recurring deposits, maturity dates, and interest rates.',
    icon: Landmark,
    tint: 'bg-m3-secondary-container text-m3-on-secondary-container',
  },
  {
    title: 'Gold & SGB',
    description: 'Log physical gold, digital gold, and Sovereign Gold Bond tranches.',
    icon: Coins,
    tint: 'bg-m3-warning-container text-m3-warning',
  },
  {
    title: 'Stocks & ETFs',
    description: 'Keep manual buy entries for equity holdings and index ETFs in ₹.',
    icon: LineChart,
    tint: 'bg-m3-primary-container/80 text-m3-primary',
  },
];

export function InvestmentsModule({
  userName,
  lastBackupAt,
  onOpenMenu,
  onOpenLedger,
  onStartNewEntry,
}: InvestmentsModuleProps) {
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-m3-bg">
      {/* Unified Top Header */}
      <header className="shrink-0 px-4 pt-3 pb-3 border-b border-m3-outline-variant/45 bg-m3-bg space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onOpenMenu();
              }}
              aria-label="Open navigation menu"
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-m3-on-surface hover:bg-m3-surface-high active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" strokeWidth={2.2} />
            </button>

            <img
              src="/assets/aistudio/image_b4b9a794.png"
              alt="Nidhi logo"
              className="w-9 h-9 rounded-xl object-cover shadow-xs ring-1 ring-m3-primary/20 shrink-0"
            />

            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold tracking-tight text-m3-on-surface leading-tight">
                Nidhi
              </h1>
              <p className="text-xs font-medium text-m3-on-surface-variant truncate">
                {userName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onStartNewEntry();
            }}
            className="h-10 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            <span>Add</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-m3-on-surface-variant pl-0.5">
          <Clock className="w-3.5 h-3.5 text-m3-secondary shrink-0" strokeWidth={2.2} />
          <span className="truncate tabular-nums">
            Last backup: {lastBackupAt ? formatDateTime12Hour(lastBackupAt) : 'Not backed up yet'}
          </span>
        </div>
      </header>

      {/* Scrollable Investments Workspace */}
      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-5 space-y-4">
        <section className="p-5 rounded-[28px] bg-m3-surface border border-m3-outline-variant/55 space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-m3-secondary-container text-m3-on-secondary-container flex items-center justify-center">
            <TrendingUp className="w-6 h-6" strokeWidth={2.2} />
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-m3-on-surface">
              Investments
            </h2>
            <p className="text-xs text-m3-on-surface-variant mt-1 leading-relaxed">
              Your dedicated Nidhi Investments hub is ready to grow. Track Indian Rupee wealth alongside household expenses with strictly manual entry.
            </p>
          </div>
          <div className="pt-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onOpenLedger();
              }}
              className="h-10 px-4 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <span>Open Ledger</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.4} />
            </button>
          </div>
        </section>

        <section className="space-y-2.5">
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-m3-on-surface-variant px-1">
            Planned asset categories
          </h3>
          <div className="grid grid-cols-1 gap-2.5">
            {PLANNED_ASSET_CLASSES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="p-4 rounded-[22px] bg-m3-surface border border-m3-outline-variant/50 flex items-start gap-3"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${item.tint}`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={2.1} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-m3-on-surface">
                      {item.title}
                    </div>
                    <p className="text-xs text-m3-on-surface-variant mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
