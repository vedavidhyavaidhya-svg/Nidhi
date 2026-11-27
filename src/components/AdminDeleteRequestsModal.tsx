import { BellRing, Check, ShieldCheck, Trash2, X } from 'lucide-react';
import type { DeleteRequest } from '../types/expense';
import {
  formatDateTime12Hour,
  formatEntryDateTime12Hour,
  formatINR,
} from '../utils/finance';
import { triggerHaptic } from '../utils/haptics';

interface AdminDeleteRequestsModalProps {
  isOpen: boolean;
  requests: DeleteRequest[];
  isAdmin: boolean;
  onClose: () => void;
  onApprove: (requestId: string) => void;
  onReject: (requestId: string) => void;
}

export function AdminDeleteRequestsModal({
  isOpen,
  requests,
  isAdmin,
  onClose,
  onApprove,
  onReject,
}: AdminDeleteRequestsModalProps) {
  if (!isOpen) return null;

  const pending = requests.filter((r) => r.status === 'pending');
  const resolved = requests.filter((r) => r.status !== 'pending').slice(0, 15);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin delete request notifications"
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[88dvh] bg-m3-bg rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden shadow-2xl border border-m3-outline-variant/50"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="pt-2.5 pb-3 px-5 border-b border-m3-outline-variant/45 shrink-0">
          <div className="w-9 h-1 rounded-full bg-m3-outline-variant mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-m3-error-container text-m3-on-error-container flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" strokeWidth={2.3} />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-m3-on-surface truncate">
                  Delete Requests
                </h2>
                <p className="text-[11px] text-m3-on-surface-variant">
                  {pending.length > 0
                    ? `${pending.length} pending Admin approval`
                    : 'All deletion requests reviewed'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {!isAdmin && (
            <div className="p-3 rounded-2xl bg-m3-surface-container text-xs text-m3-on-surface-variant flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-m3-primary shrink-0" />
              <span>Only an Admin can approve or reject deletion requests.</span>
            </div>
          )}

          {pending.length === 0 ? (
            <div className="py-8 px-4 rounded-2xl bg-m3-surface border border-m3-outline-variant/50 text-center">
              <p className="font-display text-sm font-bold text-m3-on-surface">
                No pending delete requests
              </p>
              <p className="text-xs text-m3-on-surface-variant mt-1">
                When a Contributor requests to delete an entry, you will be notified right here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {pending.map((req) => (
                <div
                  key={req.id}
                  className="p-3.5 rounded-2xl bg-m3-surface border border-m3-error/35 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-m3-on-surface truncate">
                        {req.expenseSnapshot.subCategory}
                      </div>
                      <div className="text-xs text-m3-on-surface-variant mt-0.5">
                        {req.expenseSnapshot.category} · {req.expenseSnapshot.home} · {req.expenseSnapshot.paymentMode}
                      </div>
                    </div>
                    <span className="font-display text-base font-extrabold text-m3-on-surface tabular-nums shrink-0">
                      {formatINR(req.expenseSnapshot.amount)}
                    </span>
                  </div>

                  <div className="text-[11px] text-m3-on-surface-variant space-y-0.5 tabular-nums">
                    <div>Entry time: {formatEntryDateTime12Hour(req.expenseSnapshot)}</div>
                    <div>
                      Requested by {req.requestedBy} (Contributor) · {formatDateTime12Hour(req.requestedAt)}
                    </div>
                  </div>

                  {req.reason && (
                    <div className="rounded-xl bg-m3-surface-low px-3 py-2 text-xs text-m3-on-surface">
                      Reason: {req.reason}
                    </div>
                  )}

                  {isAdmin && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          onReject(req.id);
                        }}
                        className="flex-1 h-10 rounded-full bg-m3-surface-container hover:bg-m3-surface-high text-m3-on-surface font-display text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Keep entry</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('delete');
                          onApprove(req.id);
                        }}
                        className="flex-1 h-10 rounded-full bg-m3-error text-white dark:text-[#410E0B] font-display text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {resolved.length > 0 && (
            <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2">
              <h3 className="font-display text-xs font-bold text-m3-on-surface-variant">
                Recent decisions
              </h3>
              <div className="rounded-2xl bg-m3-surface border border-m3-outline-variant/50 divide-y divide-m3-outline-variant/35 overflow-hidden">
                {resolved.map((req) => (
                  <div key={req.id} className="p-3 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-m3-on-surface truncate">
                        {req.expenseSnapshot.subCategory} · {formatINR(req.expenseSnapshot.amount)}
                      </span>
                      <span
                        className={`font-display font-bold shrink-0 inline-flex items-center gap-1 ${
                          req.status === 'approved' ? 'text-m3-error' : 'text-m3-primary'
                        }`}
                      >
                        {req.status === 'approved' ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Deleted</span>
                          </>
                        ) : (
                          <span>Kept</span>
                        )}
                      </span>
                    </div>
                    <div className="text-[11px] text-m3-on-surface-variant tabular-nums">
                      {req.resolvedAt ? formatDateTime12Hour(req.resolvedAt) : formatDateTime12Hour(req.requestedAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
