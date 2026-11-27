# Nidhi Firestore Security Specification (Phase 0)

## Data Invariants
1. **Default Deny**: All unmatched paths deny read and write by default.
2. **Verified Identity**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Admin Integrity**: Only the bootstrapped admin (`prabhushankar.ms@gmail.com`, verified email) or an existing `/admins/{uid}` document grants admin privileges. Users cannot self-assign `admin` role or create `/admins/{uid}` entries.
4. **Master Gate Membership**: Every sub-collection operation (`get`, `create`, `update`) under `/ledgers/{ledgerId}` validates active membership against the parent `/ledgers/{ledgerId}` document. Revoking a user from `memberUids` immediately terminates access.
5. **PII Isolation**: Emails and photo URLs reside strictly in `/users/{userId}/private/profile` (readable only by owner or Admin) and `/invites/{inviteId}` (readable only by Admin or matching verified email). Shared member docs contain zero email addresses.
6. **Strict Deletion Enforcement**: Only Admin can delete `/ledgers/{ledgerId}/expenses/{expenseId}` or approve/reject `/ledgers/{ledgerId}/deleteRequests/{requestId}`. Contributors can only create `'pending'` delete requests referencing an existing expense.
7. **Immutable Audit Trail**: Activity logs cannot be edited or deleted by Contributors; timestamps (`createdAt`, `updatedAt`) strictly enforce `request.time`.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data` directly against `request.auth.uid` or `request.auth.token.email` (or verified bootstrap admin) with zero `get()`/`exists()` lookups.

## The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: `{ auth: { email: "prabhushankar.ms@gmail.com", email_verified: false } }` reading `/ledgers/primary`.
2. **Self-Assigned Admin Privilege Escalation**: Contributor creating `/admins/{uid}` or `/ledgers/primary/members/{uid}` with `{ role: "admin" }`.
3. **Shadow Field Injection on Expense Create**: Expense payload with extra `"isApproved": true` ghost key (blocked by `hasOnly`).
4. **Contributor Direct Expense Delete**: Verified contributor calling `deleteDoc(/ledgers/primary/expenses/exp1)`.
5. **Contributor Self-Approving Delete Request**: Contributor updating `/ledgers/primary/deleteRequests/req1` to `{ status: "approved" }`.
6. **Orphaned Delete Request**: Creating a delete request with `expenseId: "nonexistent"` (blocked by `exists()` check).
7. **PII Blanket Read**: Contributor reading another user's `/users/{otherUid}/private/profile`.
8. **Uninvited Ledger Join**: Non-invited user updating `/ledgers/primary` `memberUids` with a fabricated `lastJoinedInviteId`.
9. **Resource Poisoning via Oversized ID / Note**: Expense with 200-char ID or 5000-char `note` (blocked by `isValidId` and `.size()`).
10. **Client Timestamp Forgery**: Expense create with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
11. **Contributor Modifying Budget Settings**: Contributor updating `/ledgers/primary` `homes` or `budgetAlertThreshold` (blocked by `affectedKeys().hasOnly`).
12. **Activity Log Tampering**: Contributor updating or deleting an existing `/ledgers/primary/activityLogs/log1` entry.
