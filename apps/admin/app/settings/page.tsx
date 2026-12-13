import { CheckCircle2, LogOut, XCircle } from "lucide-react";
import { can, ROLE_LABEL } from "@fixnear/core";
import { Button, Card, CardHeader } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { signOut } from "@/lib/auth-actions";
import { getCurrentAdmin } from "@/lib/data";
import { getSettings } from "@/lib/modules";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const admin = await getCurrentAdmin();
  const s = can(admin.role, "settings.manage") ? await getSettings() : null;
  return (
    <ModulePage title="Settings" description={s ? "Your account, platform rules and connected services. Platform values come from code and environment and are read-only here for now." : "Your account."}>
      <Card className="mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-sm font-semibold">Account</h2>
          <p className="text-sm text-ink-muted">Signed in as {admin.email ?? admin.name} · {ROLE_LABEL[admin.role]}</p>
        </div>
        <form action={signOut}>
          <Button type="submit" variant="outline" leftIcon={<LogOut className="size-4" />}>Sign out</Button>
        </form>
      </Card>
      {s && (
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Platform" description="Rules for every job · read-only, set in code" />
          <dl className="divide-y divide-line border-t border-line">
            {s.platform.map((r) => (
              <div key={r.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_1fr] sm:px-5">
                <dt className="text-xs font-medium text-ink-muted">{r.label}</dt>
                <dd className="text-sm">{r.value}{r.note && <p className="mt-0.5 text-xs text-ink-subtle">{r.note}</p>}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card>
          <CardHeader title="Services" description="Checked when this page loads" />
          <ul className="divide-y divide-line border-t border-line">
            {s.services.map((r) => (
              <li key={r.label} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="OK" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-warning" aria-label="Needs attention" />}
                <div>
                  <p className="text-sm font-medium">{r.label}</p>
                  <p className="text-xs text-ink-muted">{r.value}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      )}
    </ModulePage>
  );
}
