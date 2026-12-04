import { Download, History, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ADMIN_ONLY_ACTIVITY_ACTIONS,
  type ActivityActionType,
  type ActivityLogEntry,
} from '../types/expense';
import { exportLogsToCSV, formatDateTime12Hour } from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';

interface ActivityLogsViewProps {
  logs: ActivityLogEntry[];
  isAdmin?: boolean;
}

type LogGroupFilter = 'all' | 'entries' | 'deletions' | 'settings' | 'backup';

const ENTRY_ACTIONS: Set<ActivityActionType> = new Set([
  'expense_created',
  'expense_updated',
  'expense_restored',
  'recurring_auto_logged',
  'investment_created',
  'debt_created',
  'debt_updated',
  'debt_payment_logged',
]);

const DELETE_ACTIONS: Set<ActivityActionType> = new Set([
  'expense_deleted',
  'delete_requested',
  'delete_approved',
  'delete_rejected',
  'ledger_cleared',
  'investment_deleted',
  'debt_deleted',
]);

const BACKUP_ACTIONS: Set<ActivityActionType> = new Set([
  'csv_exported',
  'json_backed_up',
  'json_restored',
  'sheet_linked',
  'sheet_backed_up',
  'sheet_restored',
  'google_signed_in',
  'google_signed_out',
]);

function matchesGroup(action: ActivityActionType, group: LogGroupFilter): boolean {
  if (group === 'all') return true;
  if (group === 'entries') return ENTRY_ACTIONS.has(action);
  if (group === 'deletions') return DELETE_ACTIONS.has(action);
  if (group === 'backup') return BACKUP_ACTIONS.has(action);
  return !ENTRY_ACTIONS.has(action) && !DELETE_ACTIONS.has(action) && !BACKUP_ACTIONS.has(action);
}

const GROUP_OPTIONS: Array<{ id: LogGroupFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'entries', label: 'Entries' },
  { id: 'deletions', label: 'Deletions' },
  { id: 'settings', label: 'Settings & UI' },
  { id: 'backup', label: 'Backups' },
];

export function ActivityLogsView({ logs, isAdmin = false }: ActivityLogsViewProps) {
  const [groupFilter, setGroupFilter] = useState<LogGroupFilter>('all');
  const [query, setQuery] = useState('');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (!isAdmin && ADMIN_ONLY_ACTIVITY_ACTIONS.has(entry.action)) return false;
      if (!matchesGroup(entry.action, groupFilter)) return false;
      if (q) {
        const ts = formatDateTime12Hour(entry.timestamp);
        const haystack = `${entry.title} ${entry.details} ${entry.actor} ${entry.role} ${ts}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [logs, isAdmin, groupFilter, query]);

  return (
    <div className="space-y-3">
      {/* Header & Export */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold text-m3-on-surface">
            Activity Logs
          </h2>
          <p className="text-[11px] text-m3-on-surface-variant">
            Every action &amp; change · DD-MM-YYYY HH-MM-SS (12h)
          </p>
        </div>

        {logs.length > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              exportLogsToCSV(filteredLogs);
            }}
            className="min-h-[34px] px-3 rounded-full bg-m3-surface border border-m3-outline-variant/65 hover:bg-m3-surface-low text-m3-on-surface text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {/* Log Search */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-m3-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          aria-label="Search activity logs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search logs by action, detail, role, or date..."
          className="w-full h-10 pl-9 pr-8 rounded-full bg-m3-surface border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear log search"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-container cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Group Filters */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {GROUP_OPTIONS.map((opt) => {
          const active = groupFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                setGroupFilter(opt.id);
              }}
              className={`min-h-[32px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                active
                  ? 'bg-m3-primary text-m3-on-primary'
                  : 'bg-m3-surface border border-m3-outline-variant/65 text-m3-on-surface-variant hover:text-m3-on-surface'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Log Entries Feed */}
      {filteredLogs.length === 0 ? (
        <div className="py-10 px-4 rounded-[24px] bg-m3-surface border border-m3-outline-variant/50 text-center">
          <History className="w-7 h-7 text-m3-on-surface-variant mx-auto mb-2 opacity-65" />
          <p className="font-display text-sm font-bold text-m3-on-surface">
            No matching log entries
          </p>
          <p className="text-xs text-m3-on-surface-variant mt-1">
            All user actions and setting changes appear here with exact timestamps.
          </p>
        </div>
      ) : (
        <div className="rounded-[24px] bg-m3-surface border border-m3-outline-variant/50 divide-y divide-m3-outline-variant/35 overflow-hidden">
          {filteredLogs.map((entry) => {
            const isDeleteEvent = DELETE_ACTIONS.has(entry.action);
            return (
              <div key={entry.id} className="p-3.5 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`font-display text-xs font-bold leading-snug ${
                      isDeleteEvent ? 'text-m3-error' : 'text-m3-on-surface'
                    }`}
                  >
                    {entry.title}
                  </span>
                  <span className="text-[11px] font-medium text-m3-on-surface-variant tabular-nums whitespace-nowrap shrink-0">
                    {formatDateTime12Hour(entry.timestamp)}
                  </span>
                </div>

                {entry.details && (
                  <p className="text-xs text-m3-on-surface-variant leading-snug break-words">
                    {entry.details}
                  </p>
                )}

                <div className="text-[11px] text-m3-on-surface-variant/85">
                  {entry.role === 'admin' ? 'Admin' : 'Contributor'} · {entry.actor}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
