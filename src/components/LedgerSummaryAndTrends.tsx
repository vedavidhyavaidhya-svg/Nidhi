import {
  Fuel,
  Package,
  ShoppingBasket,
  Stethoscope,
  Tag,
  TrendingUp,
  UtensilsCrossed,
  Wrench,
  Zap,
} from 'lucide-react';
import { useMemo, useState, type ComponentType } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CATEGORIES,
  type AppSettings,
  type ExpenseCategory,
  type ExpenseRecord,
  type Household,
} from '../types/expense';
import {
  computeCategoryBreakdown,
  computeHomeSpendSummary,
  computeMonthlyHouseholdTrends,
  formatINR,
  getCurrentMonthExpenses,
} from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';

interface LedgerSummaryAndTrendsProps {
  expenses: ExpenseRecord[];
  settings: AppSettings;
  categories: ExpenseCategory[];
  activeHomeFilter: 'All' | Household;
  isDark: boolean;
  onSelectCategory: (category: ExpenseCategory) => void;
}

const CATEGORY_ICON: Record<
  ExpenseCategory,
  { icon: ComponentType<{ className?: string; strokeWidth?: number }>; tint: string }
> = {
  Groceries: {
    icon: ShoppingBasket,
    tint: 'bg-[#DFF2E7] text-[#14532D] dark:bg-[#143D28] dark:text-[#98E6B8]',
  },
  'Tiffin/Dining': {
    icon: UtensilsCrossed,
    tint: 'bg-[#FDECD8] text-[#7C2D12] dark:bg-[#4A2B12] dark:text-[#FCD19C]',
  },
  Utilities: {
    icon: Zap,
    tint: 'bg-[#E1EFFA] text-[#1E3A8A] dark:bg-[#173257] dark:text-[#A9D1FF]',
  },
  'Fuel/Commute': {
    icon: Fuel,
    tint: 'bg-[#ECE7FA] text-[#4C1D95] dark:bg-[#312159] dark:text-[#D1C0FF]',
  },
  Medical: {
    icon: Stethoscope,
    tint: 'bg-[#FCE4E6] text-[#881337] dark:bg-[#4D1723] dark:text-[#FFB3C1]',
  },
  'Household/Maintenance': {
    icon: Wrench,
    tint: 'bg-[#DFEFEF] text-[#004F4F] dark:bg-[#113D3D] dark:text-[#92EAE7]',
  },
  Other: {
    icon: Package,
    tint: 'bg-[#E7ECEB] text-[#2D3A3A] dark:bg-[#2A3737] dark:text-[#CFDCDC]',
  },
};

const DEFAULT_CATEGORY_ICON = {
  icon: Tag,
  tint: 'bg-m3-primary-container/80 text-m3-on-primary-container',
};

const LIGHT_HOME_COLORS = ['#006A6A', '#3B7A8C', '#C46D3B', '#6B5B95', '#2E7D5A'];
const DARK_HOME_COLORS = ['#5CE1DA', '#7CC4E0', '#F0A26E', '#BBA9F2', '#7CE0A8'];

function formatCompactINR(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`;
  return `₹${val}`;
}

export function LedgerSummaryAndTrends({
  expenses,
  settings,
  categories,
  activeHomeFilter,
  isDark,
  onSelectCategory,
}: LedgerSummaryAndTrendsProps) {
  const [overviewScope, setOverviewScope] = useState<'month' | 'all'>('month');
  const [trendHomeScope, setTrendHomeScope] = useState<'All' | Household>('All');

  const homeChartColors = isDark ? DARK_HOME_COLORS : LIGHT_HOME_COLORS;
  const gridStroke = isDark ? '#2A3B3B' : '#DCE8E6';
  const axisTickColor = isDark ? '#B5C7C6' : '#3F4948';
  const yAxisTickColor = isDark ? '#8EA3A2' : '#6F7978';
  const monthBarFill = isDark ? '#5CE1DA' : '#006A6A';
  const allTimeBarFill = isDark ? '#325A59' : '#CBE5E2';
  const tooltipStyle = {
    borderRadius: '14px',
    border: `1px solid ${isDark ? '#394A49' : '#BEC9C7'}`,
    backgroundColor: isDark ? '#151F1F' : '#FAFDFC',
    color: isDark ? '#ECF4F4' : '#171D1D',
    fontSize: '12px',
    boxShadow: isDark
      ? '0 8px 24px rgba(0, 0, 0, 0.45)'
      : '0 6px 18px rgba(0, 40, 40, 0.08)',
  };

  const currentMonthLabel = useMemo(
    () => new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    []
  );

  // 1. Scoped expenses for Monthly / All-Time Category Overview
  const scopedExpenses = useMemo(() => {
    const base = overviewScope === 'month' ? getCurrentMonthExpenses(expenses) : expenses;
    if (activeHomeFilter === 'All') return base;
    return base.filter((e) => e.home === activeHomeFilter);
  }, [expenses, overviewScope, activeHomeFilter]);

  const scopedTotalSpend = useMemo(
    () => scopedExpenses.reduce((sum, e) => sum + e.amount, 0),
    [scopedExpenses]
  );

  const categoryRows = useMemo(() => {
    const computed = computeCategoryBreakdown(scopedExpenses);
    const byCat = new Map(computed.map((r) => [r.category, r]));
    const allCats = Array.from(
      new Set([...CATEGORIES, ...categories, ...computed.map((r) => r.category)])
    );
    return allCats
      .map((cat) => {
        const existing = byCat.get(cat);
        return (
          existing || {
            category: cat,
            total: 0,
            count: 0,
            sharePercent: 0,
          }
        );
      })
      .sort((a, b) => b.total - a.total);
  }, [scopedExpenses, categories]);

  // 2. Recharts Data — Household Spending Comparison (This Month vs All-Time)
  const householdSpendData = useMemo(() => {
    return settings.homes.map((home) => {
      const summary = computeHomeSpendSummary(home.name, expenses);
      return {
        name: home.name.length > 13 ? `${home.name.slice(0, 12)}…` : home.name,
        fullName: home.name,
        'This Month': Math.round(summary.thisMonthSpend),
        'All Time': Math.round(summary.allTimeSpend),
      };
    });
  }, [settings.homes, expenses]);

  // 3. Recharts Data — 6-Month Spending Trend per Household (no budget cap)
  const monthlyTrendsData = useMemo(
    () => computeMonthlyHouseholdTrends(expenses, settings, 6),
    [expenses, settings]
  );

  const activeHomesForTrend = useMemo(() => {
    if (trendHomeScope === 'All') return settings.homes;
    return settings.homes.filter((h) => h.name === trendHomeScope);
  }, [trendHomeScope, settings.homes]);

  const trendSixMonthTotal = useMemo(() => {
    return monthlyTrendsData.reduce((sum, row) => {
      if (trendHomeScope === 'All') return sum + row.totalSpend;
      const val = typeof row[trendHomeScope] === 'number' ? (row[trendHomeScope] as number) : 0;
      return sum + val;
    }, 0);
  }, [monthlyTrendsData, trendHomeScope]);

  return (
    <div className="space-y-4">
      {/* SECTION 1: Monthly / All-Time Category Overview */}
      <section className="rounded-[26px] bg-m3-surface border border-m3-outline-variant/55 overflow-hidden">
        <div className="p-4 border-b border-m3-outline-variant/40 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-extrabold text-m3-on-surface">
                {overviewScope === 'month' ? 'Monthly Overview' : 'All-Time Overview'}
              </h2>
              <p className="text-xs text-m3-on-surface-variant mt-0.5">
                {activeHomeFilter === 'All' ? 'All homes' : activeHomeFilter} ·{' '}
                {overviewScope === 'month' ? currentMonthLabel : 'All tracked dates'}
              </p>
            </div>
            <div className="text-right">
              <div className="font-display text-lg font-extrabold text-m3-on-surface tabular-nums leading-tight">
                {formatINR(scopedTotalSpend)}
              </div>
              <div className="text-[11px] text-m3-on-surface-variant tabular-nums">
                {scopedExpenses.length} {scopedExpenses.length === 1 ? 'entry' : 'entries'}
              </div>
            </div>
          </div>

          <div className="inline-flex items-center p-0.5 rounded-full bg-m3-surface-container">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setOverviewScope('month');
              }}
              className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                overviewScope === 'month'
                  ? 'bg-m3-surface text-m3-primary shadow-sm'
                  : 'text-m3-on-surface-variant'
              }`}
            >
              This month
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setOverviewScope('all');
              }}
              className={`min-h-[30px] px-3 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                overviewScope === 'all'
                  ? 'bg-m3-surface text-m3-primary shadow-sm'
                  : 'text-m3-on-surface-variant'
              }`}
            >
              All dates
            </button>
          </div>
        </div>

        {/* Spend per Category List */}
        <div className="divide-y divide-m3-outline-variant/35">
          {categoryRows.map((row) => {
            const catStyle = CATEGORY_ICON[row.category] || DEFAULT_CATEGORY_ICON;
            const Icon = catStyle.icon;
            const hasSpend = row.total > 0;

            return (
              <button
                key={row.category}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onSelectCategory(row.category);
                }}
                className="w-full text-left px-4 py-3 hover:bg-m3-surface-low transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${catStyle.tint} ${
                        hasSpend ? '' : 'opacity-55'
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={2.2} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-xs font-bold text-m3-on-surface truncate">
                        {row.category}
                      </div>
                      <div className="text-[11px] text-m3-on-surface-variant tabular-nums">
                        {row.count} {row.count === 1 ? 'entry' : 'entries'}
                        {hasSpend ? ` · ${row.sharePercent.toFixed(0)}% of spend` : ''}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`font-display text-sm font-extrabold tabular-nums shrink-0 ${
                      hasSpend ? 'text-m3-on-surface' : 'text-m3-outline'
                    }`}
                  >
                    {formatINR(row.total)}
                  </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-m3-surface-container overflow-hidden">
                  <div
                    className="h-full rounded-full bg-m3-primary transition-all duration-300"
                    style={{ width: hasSpend ? `${Math.max(4, row.sharePercent)}%` : '0%' }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Trends (Recharts Monthly Spending per Household) */}
      <section className="rounded-[26px] bg-m3-surface border border-m3-outline-variant/55 p-4 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-extrabold text-m3-on-surface flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-m3-primary" strokeWidth={2.4} />
              <span>Trends</span>
            </h2>
            <p className="text-xs text-m3-on-surface-variant mt-0.5">
              Spending breakdown &amp; monthly history by household
            </p>
          </div>
        </div>

        {/* Chart A: Household Spend (This Month vs All-Time) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="font-display text-xs font-bold text-m3-on-surface-variant">
              By household
            </span>
            <div className="flex items-center gap-3 text-[11px] text-m3-on-surface-variant">
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: monthBarFill }}
                />
                This month
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: allTimeBarFill }}
                />
                All time
              </span>
            </div>
          </div>

          <div className="w-full h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={householdSpendData}
                margin={{ top: 8, right: 6, left: -14, bottom: 2 }}
                barGap={6}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: axisTickColor, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 10, fill: yAxisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(92, 225, 218, 0.08)' : 'rgba(0, 106, 106, 0.06)' }}
                  formatter={(value: unknown, name: unknown) => [
                    formatINR(Number(value) || 0),
                    String(name),
                  ]}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.fullName || ''
                  }
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="This Month" fill={monthBarFill} radius={[8, 8, 0, 0]} maxBarSize={36} />
                <Bar dataKey="All Time" fill={allTimeBarFill} radius={[8, 8, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart B: 6-Month Spending Trend by Household */}
        <div className="pt-4 border-t border-m3-outline-variant/40">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="font-display text-xs font-bold text-m3-on-surface-variant">
              6-month household trend
            </span>
            <span className="text-[11px] font-semibold text-m3-primary tabular-nums">
              6-mo total: {formatINR(trendSixMonthTotal)}
            </span>
          </div>

          {/* Scope Selector: All Homes or individual home */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-3">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setTrendHomeScope('All');
              }}
              className={`min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                trendHomeScope === 'All'
                  ? 'bg-m3-primary text-m3-on-primary'
                  : 'bg-m3-surface-container text-m3-on-surface-variant'
              }`}
            >
              All homes
            </button>
            {settings.homes.map((h) => {
              const active = trendHomeScope === h.name;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    setTrendHomeScope(h.name);
                  }}
                  className={`min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? 'bg-m3-primary text-m3-on-primary'
                      : 'bg-m3-surface-container text-m3-on-surface-variant'
                  }`}
                >
                  {h.name}
                </button>
              );
            })}
          </div>

          <div className="w-full h-[215px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyTrendsData}
                margin={{ top: 12, right: 8, left: -14, bottom: 2 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 11, fill: axisTickColor, fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fontSize: 10, fill: yAxisTickColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(92, 225, 218, 0.08)' : 'rgba(0, 106, 106, 0.06)' }}
                  formatter={(value: unknown, name: unknown) => [
                    formatINR(Number(value) || 0),
                    String(name),
                  ]}
                  contentStyle={tooltipStyle}
                />
                {activeHomesForTrend.map((home, idx) => (
                  <Bar
                    key={home.id}
                    dataKey={home.name}
                    stackId={trendHomeScope === 'All' ? 'homes' : undefined}
                    fill={homeChartColors[idx % homeChartColors.length]}
                    radius={
                      trendHomeScope === 'All' && idx < activeHomesForTrend.length - 1
                        ? [0, 0, 0, 0]
                        : [6, 6, 0, 0]
                    }
                    maxBarSize={28}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Clean Legend */}
          <div className="mt-2 flex items-center gap-3 flex-wrap text-[11px] text-m3-on-surface-variant">
            {activeHomesForTrend.map((home, idx) => (
              <span key={home.id} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: homeChartColors[idx % homeChartColors.length] }}
                />
                <span>{home.name}</span>
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
