import { MailPlus, ShieldCheck, Trash2, UserCheck, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { CloudInvite, CloudMember } from '../utils/cloudSync';
import { triggerHaptic } from '../utils/haptics';

interface HouseholdMembersSectionProps {
  currentUid: string;
  members: CloudMember[];
  invites: CloudInvite[];
  onInviteContributor: (email: string) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onRemoveMember: (member: CloudMember) => Promise<void>;
}

export function HouseholdMembersSection({
  currentUid,
  members,
  invites,
  onInviteContributor,
  onRevokeInvite,
  onRemoveMember,
}: HouseholdMembersSectionProps) {
  const [inviteEmail, setInviteEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const pendingInvites = invites.filter((i) => i.status === 'pending');

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = inviteEmail.trim().toLowerCase();
    if (!cleaned) return;
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onInviteContributor(cleaned);
      triggerHaptic('stepAdvance');
      setInviteEmail('');
      setSuccessMsg(`Invited ${cleaned} as Contributor. They can sign in with Google now.`);
    } catch (err) {
      triggerHaptic('error');
      setErrorMsg(err instanceof Error ? err.message : 'Could not send invite.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-m3-on-surface-variant">
          <Users className="w-3.5 h-3.5 text-m3-primary" />
          <span>Household members &amp; invites</span>
        </span>
        <span className="text-[11px] font-semibold text-m3-on-surface-variant tabular-nums">
          {members.length} active
        </span>
      </div>

      {/* Invite Contributor by Google Email */}
      <div className="p-3.5 rounded-2xl bg-m3-surface border border-m3-outline-variant/60 space-y-2.5">
        <label
          htmlFor="invite-contributor-email"
          className="block text-[11px] font-medium text-m3-on-surface-variant"
        >
          Invite a family member (Contributor) by Google email
        </label>
        <div className="flex items-center gap-2">
          <input
            id="invite-contributor-email"
            type="email"
            value={inviteEmail}
            onChange={(e) => {
              setInviteEmail(e.target.value);
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleInviteSubmit(e);
              }
            }}
            placeholder="family.member@gmail.com"
            className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
          />
          <button
            type="button"
            disabled={busy || !inviteEmail.trim()}
            onClick={(e) => void handleInviteSubmit(e)}
            className="h-10 px-3.5 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0 cursor-pointer"
          >
            <MailPlus className="w-3.5 h-3.5" />
            <span>Invite</span>
          </button>
        </div>

        {errorMsg && <p className="text-[11px] font-semibold text-m3-error">{errorMsg}</p>}
        {successMsg && <p className="text-[11px] font-semibold text-m3-primary">{successMsg}</p>}
      </div>

      {/* Active Members List */}
      {members.length > 0 && (
        <div className="rounded-2xl bg-m3-surface border border-m3-outline-variant/55 divide-y divide-m3-outline-variant/35 overflow-hidden">
          {members.map((member) => {
            const isSelf = member.uid === currentUid;
            const isMemberAdmin = member.role === 'admin';
            return (
              <div
                key={member.uid}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center shrink-0">
                    {isMemberAdmin ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <UserCheck className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-xs font-bold text-m3-on-surface truncate">
                      {member.displayName} {isSelf ? '(You)' : ''}
                    </div>
                    <div className="text-[11px] text-m3-on-surface-variant">
                      {isMemberAdmin ? 'Admin' : 'Contributor'}
                    </div>
                  </div>
                </div>

                {!isSelf && !isMemberAdmin && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      triggerHaptic('backspace');
                      setBusy(true);
                      setErrorMsg(null);
                      try {
                        await onRemoveMember(member);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Could not remove member.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    aria-label={`Remove ${member.displayName}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pending Invites */}
      {pendingInvites.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-m3-on-surface-variant block">
            Pending invites (awaiting first Google sign-in)
          </span>
          <div className="rounded-2xl bg-m3-surface border border-m3-outline-variant/55 divide-y divide-m3-outline-variant/35 overflow-hidden">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="px-3.5 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-m3-on-surface truncate">
                    {inv.invitedEmail}
                  </div>
                  <div className="text-[10px] text-m3-on-surface-variant">
                    Contributor · Pending sign-in
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    triggerHaptic('selection');
                    setBusy(true);
                    try {
                      await onRevokeInvite(inv.id);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  aria-label={`Revoke invite for ${inv.invitedEmail}`}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
