"use client";

import { useState, useTransition } from "react";
import { UserPlus, UserX } from "lucide-react";
import { ROLE_LABEL, formatCreatedAt, type AdminRole } from "@fixnear/core";
import { Button, Card, CardHeader, Chip, ConfirmDialog, EmptyState, Input, Select, StatusBadge, useToast } from "@fixnear/ui";
import { removeAdmin, setAdminRole } from "@/lib/admin-actions";
import type { AdminUserRow } from "@/lib/modules";

const ROLES = Object.keys(ROLE_LABEL) as AdminRole[];

export function AdminUsers({ admins, currentUserId }: { admins: AdminUserRow[]; currentUserId: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("customer_support");
  const [error, setError] = useState<string>();
  const [removing, setRemoving] = useState<AdminUserRow>();
  const [roleFilter, setRoleFilter] = useState<AdminRole | null>(null);
  /** Role picked per admin while the save is in flight, so the select doesn't snap back. */
  const [saving, setSaving] = useState<Record<string, string>>({});
  const active = admins.filter((a) => a.active);
  const shown = roleFilter ? active.filter((a) => a.role === roleFilter) : active;
  const former = admins.filter((a) => !a.active);

  function add() {
    setError(undefined);
    start(async () => {
      const r = await setAdminRole(email, role);
      if (!r.ok) return setError(r.error);
      setEmail("");
      toast({ tone: "success", title: "Admin saved", description: r.message });
    });
  }

  async function changeRole(a: AdminUserRow, next: string) {
    setSaving((s) => ({ ...s, [a.user_id]: next }));
    try {
      const r = await setAdminRole(a.email, next);
      toast(r.ok ? { tone: "success", title: "Role changed", description: r.message } : { tone: "error", title: "Couldn't change role", description: r.error });
    } finally {
      setSaving(({ [a.user_id]: _, ...rest }) => rest);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title="Add an admin" description="The person must already have a FixNear account. They can create one on the admin sign-in page." />
        <form
          className="flex flex-col gap-3 border-t border-line px-4 py-4 sm:flex-row sm:items-end sm:px-5"
          onSubmit={(e) => { e.preventDefault(); add(); }}
        >
          <Input wrapperClassName="flex-1" label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required />
          <Select wrapperClassName="sm:w-56" label="Role" value={role} onChange={(e) => setRole(e.target.value as AdminRole)}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
          <Button type="submit" loading={pending} leftIcon={<UserPlus className="size-4" />}>Add or update</Button>
        </form>
        {error && <p role="alert" className="mx-4 mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger sm:mx-5">{error}</p>}
      </Card>

      <Card className="min-w-0">
        <CardHeader title="Admins" description={roleFilter ? `${shown.length} of ${active.length} with access · ${ROLE_LABEL[roleFilter]}` : `${active.length} with access`} />
        <div role="group" aria-label="Filter by role" className="scrollbar-none flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain border-t border-line px-4 py-3 sm:flex-wrap sm:overflow-visible sm:px-5">
          <Chip active={roleFilter === null} onClick={() => setRoleFilter(null)} count={active.length}>All</Chip>
          {ROLES.map((r) => (
            <Chip key={r} active={roleFilter === r} onClick={() => setRoleFilter(roleFilter === r ? null : r)} count={active.filter((a) => a.role === r).length}>
              {ROLE_LABEL[r]}
            </Chip>
          ))}
        </div>
        <ul className="divide-y divide-line border-t border-line">
          {shown.length === 0 && (
            <li><EmptyState title={`No ${roleFilter ? ROLE_LABEL[roleFilter].toLowerCase() : "admins"} yet`} description="Add one above, or pick another role." /></li>
          )}
          {shown.map((a) => {
            const me = a.user_id === currentUserId;
            return (
              <li key={a.user_id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.display_name} {me && <span className="text-2xs font-normal text-ink-subtle">(you)</span>}</p>
                  <p className="truncate text-xs text-ink-muted">{a.email} · last sign-in {a.last_sign_in_at ? formatCreatedAt(a.last_sign_in_at) : "never"}</p>
                </div>
                <Select aria-label={`Role for ${a.email}`} wrapperClassName="sm:w-56" value={saving[a.user_id] ?? a.role} disabled={a.user_id in saving} onChange={(e) => changeRole(a, e.target.value)}>
                  {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </Select>
                <Button variant="ghost" size="sm" className="text-danger" leftIcon={<UserX className="size-3.5" />} disabled={me || pending} title={me ? "You can't remove your own access" : undefined} onClick={() => setRemoving(a)}>
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      </Card>

      {former.length > 0 && (
        <Card>
          <CardHeader title="Removed" description="Add them again above to restore access." />
          <ul className="divide-y divide-line border-t border-line">
            {former.map((a) => (
              <li key={a.user_id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0"><p className="truncate text-sm">{a.display_name}</p><p className="truncate text-xs text-ink-muted">{a.email}</p></div>
                <StatusBadge tone="neutral">Was {ROLE_LABEL[a.role]}</StatusBadge>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(undefined)}
        tone="danger"
        title={`Remove ${removing?.email ?? ""}?`}
        description="They'll be signed out of admin pages on their next request. This is recorded in the audit log."
        confirmLabel="Remove access"
        onConfirm={async () => {
          if (!removing) return;
          const r = await removeAdmin(removing.user_id);
          toast(r.ok ? { tone: "success", title: r.message } : { tone: "error", title: "Couldn't remove", description: r.error });
          setRemoving(undefined);
        }}
      />
    </div>
  );
}
