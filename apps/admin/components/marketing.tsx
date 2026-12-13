"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Megaphone, Pause, Pencil, Play, Plus, TicketPercent, Trash2 } from "lucide-react";
import { DEFAULT_CATEGORIES, formatDate, formatUsd } from "@fixnear/core";
import { Button, Card, CardHeader, Chip, ConfirmDialog, EmptyState, Input, Modal, Select, StatusBadge, Textarea, useToast } from "@fixnear/ui";
import type { ActionResult } from "@/lib/admin-actions";
import {
  deleteCoupon, deletePromotion, saveCoupon, savePromotion, setCouponActive, setPromotionActive,
  type DiscountInput,
} from "@/lib/marketing-actions";
import type { Audience, Coupon, DiscountType, Promotion } from "@/lib/marketing";

type Usage = Record<string, { uses: number; given: number }>;
type Tone = "neutral" | "info" | "progress" | "success" | "warning" | "danger";
type Status = "live" | "scheduled" | "expired" | "paused";

const STATUS: Record<Status, { label: string; tone: Tone }> = {
  live: { label: "Live", tone: "success" },
  scheduled: { label: "Scheduled", tone: "info" },
  expired: { label: "Expired", tone: "neutral" },
  paused: { label: "Paused", tone: "warning" },
};

/** Today in Cambodia, as YYYY-MM-DD. */
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" });

function statusOf(d: { active: boolean; starts_on: string; ends_on: string | null }): Status {
  const t = today();
  if (d.ends_on && d.ends_on < t) return "expired";
  if (!d.active) return "paused";
  if (d.starts_on > t) return "scheduled";
  return "live";
}

const categoryName = (slug: string) => DEFAULT_CATEGORIES.find((c) => c.slug === slug)?.en ?? slug;
const categoriesLabel = (cs: string[]) => (cs.length === 0 ? "All categories" : cs.map(categoryName).join(", "));
const period = (from: string, to: string | null) => (to ? `${formatDate(from)} → ${formatDate(to)}` : `From ${formatDate(from)} · no end date`);

function discountLabel(type: DiscountType, value: number, cap?: number | null) {
  if (type === "fixed") return `${formatUsd(value)} off`;
  return `${value}% off${cap ? ` · up to ${formatUsd(cap)}` : ""}`;
}

const AUDIENCE: Record<Audience, { label: string; tone: Tone; thing: string }> = {
  customer: { label: "Customers", tone: "info", thing: "job price" },
  technician: { label: "Technicians", tone: "progress", thing: "subscription payment" },
};

/** "jobs from $5 up to $15", or "" when there's no price condition. */
function priceCondition(audience: Audience, min: number, max: number | null) {
  const thing = audience === "customer" ? "jobs" : "payments";
  if (min > 0 && max != null) return `${thing} ${formatUsd(min)}–${formatUsd(max)}`;
  if (min > 0) return `${thing} from ${formatUsd(min)}`;
  if (max != null) return `${thing} up to ${formatUsd(max)}`;
  return "";
}

// ---------- Shared form pieces ----------

type DiscountForm = {
  audience: Audience; discountType: DiscountType; discountValue: string; maxDiscount: string; minAmount: string; maxAmount: string;
  categories: string[]; startsOn: string; endsOn: string; description: string;
};

const emptyDiscount = (): DiscountForm => ({
  audience: "customer", discountType: "percent", discountValue: "", maxDiscount: "", minAmount: "", maxAmount: "",
  categories: [], startsOn: today(), endsOn: "", description: "",
});

const str = (n: number | null) => (n == null || n === 0 ? "" : String(n));

function fromRecord(d: Promotion | Coupon): DiscountForm {
  return {
    audience: d.audience, discountType: d.discount_type, discountValue: String(d.discount_value), maxDiscount: str(d.max_discount),
    minAmount: str(d.min_amount), maxAmount: str(d.max_amount), categories: d.categories, startsOn: d.starts_on, endsOn: d.ends_on ?? "", description: d.description,
  };
}

function toInput(f: DiscountForm, active: boolean): DiscountInput {
  return {
    audience: f.audience, discountType: f.discountType, discountValue: Number(f.discountValue),
    maxDiscount: f.maxDiscount ? Number(f.maxDiscount) : null, minAmount: f.minAmount ? Number(f.minAmount) : 0, maxAmount: f.maxAmount ? Number(f.maxAmount) : null,
    categories: f.categories, startsOn: f.startsOn, endsOn: f.endsOn || null, active, description: f.description,
  };
}

function DiscountFields({ form, set, extra }: { form: DiscountForm; set: (patch: Partial<DiscountForm>) => void; extra?: ReactNode }) {
  const toggle = (slug: string) => set({ categories: form.categories.includes(slug) ? form.categories.filter((c) => c !== slug) : [...form.categories, slug] });
  const thing = AUDIENCE[form.audience].thing;
  return (
    <>
      <Select
        label="Who is it for?"
        value={form.audience}
        onChange={(e) => set({ audience: e.target.value as Audience })}
        hint={form.audience === "customer"
          ? "Off the job price when the customer confirms it. The customer pays the technician less; FixNear owes the technician the discount."
          : "Off the technician's FixNear subscription ($5/month), online with ABA or recorded by staff. Promotions apply month by month, so technicians can pay ahead to get next month's promotion."}
      >
        <option value="customer">Customers: discount on a job</option>
        <option value="technician">Technicians: discount on the subscription</option>
      </Select>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Discount type" value={form.discountType} onChange={(e) => set({ discountType: e.target.value as DiscountType })}>
          <option value="percent">Percent off</option>
          <option value="fixed">Fixed amount off (USD)</option>
        </Select>
        <Input
          label={form.discountType === "percent" ? "Percent" : "Amount (USD)"}
          type="number" inputMode="decimal" min={0.01} max={form.discountType === "percent" ? 100 : undefined} step="0.01"
          value={form.discountValue} onChange={(e) => set({ discountValue: e.target.value })}
          placeholder={form.discountType === "percent" ? "10" : "2.50"} required
        />
      </div>
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-1.5 text-sm font-medium text-ink">Price conditions (optional)</legend>
        {form.discountType === "percent" ? (
          <Input label="Maximum discount (USD)" type="number" inputMode="decimal" min={0.01} step="0.01" value={form.maxDiscount} onChange={(e) => set({ maxDiscount: e.target.value })} placeholder="No cap" />
        ) : <div className="hidden sm:block" />}
        <Input label={`Minimum ${thing} (USD)`} type="number" inputMode="decimal" min={0} step="0.01" value={form.minAmount} onChange={(e) => set({ minAmount: e.target.value })} placeholder="Any" />
        <Input label={`Maximum ${thing} (USD)`} type="number" inputMode="decimal" min={0.01} step="0.01" value={form.maxAmount} onChange={(e) => set({ maxAmount: e.target.value })} placeholder="Any" hint={form.audience === "customer" ? "e.g. 15 = only jobs up to $15" : undefined} />
      </fieldset>
      {extra}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Starts on" type="date" value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} required />
        <Input label="Ends on (optional)" type="date" value={form.endsOn} min={form.startsOn} onChange={(e) => set({ endsOn: e.target.value })} hint="Leave empty to run until paused." />
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Categories</legend>
        <p className="mb-2 text-xs text-ink-muted">
          {form.categories.length === 0
            ? form.audience === "customer" ? "Applies to every category. Pick some to limit it." : "Applies to every technician. Pick categories to limit it to technicians who offer them."
            : form.audience === "customer" ? `Only ${categoriesLabel(form.categories)}.` : `Only technicians who offer ${categoriesLabel(form.categories)}.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Chip active={form.categories.length === 0} onClick={() => set({ categories: [] })}>All</Chip>
          {DEFAULT_CATEGORIES.map((c) => <Chip key={c.slug} active={form.categories.includes(c.slug)} onClick={() => toggle(c.slug)}>{c.en}</Chip>)}
        </div>
      </fieldset>
      <Textarea label="Description (optional)" value={form.description} onChange={(e) => set({ description: e.target.value })} maxLength={1000} rows={3} placeholder="Shown to staff; what this is for." />
    </>
  );
}

function FormModal({ open, onClose, title, onSubmit, pending, error, submitLabel, children }: {
  open: boolean; onClose: () => void; title: string; onSubmit: () => void; pending: boolean; error?: string; submitLabel: string; children: ReactNode;
}) {
  const formId = "marketing-form";
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="lg"
      closeOn="button"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
          <Button type="submit" form={formId} loading={pending}>{submitLabel}</Button>
        </>
      }
    >
      <form id={formId} className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        {children}
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      </form>
    </Modal>
  );
}

/** Status chips + list shell used by both pages. */
function DiscountList<T extends { id: string; active: boolean; starts_on: string; ends_on: string | null; audience: Audience }>({
  title, items, emptyIcon, emptyTitle, emptyText, onCreate, createLabel, render,
}: {
  title: string; items: T[]; emptyIcon: ReactNode; emptyTitle: string; emptyText: string; onCreate: () => void; createLabel: string; render: (item: T, status: Status) => ReactNode;
}) {
  const [filter, setFilter] = useState<Status | null>(null);
  const [audience, setAudience] = useState<Audience | null>(null);
  const withStatus = items.filter((i) => !audience || i.audience === audience).map((i) => ({ item: i, status: statusOf(i) }));
  const shown = filter ? withStatus.filter((x) => x.status === filter) : withStatus;
  return (
    <Card className="min-w-0">
      <CardHeader title={title} description={`${items.length} total`} action={<Button size="sm" leftIcon={<Plus className="size-4" />} onClick={onCreate}>{createLabel}</Button>} />
      {items.length > 0 && (
        <div role="group" aria-label="Filter by status" className="scrollbar-none flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain border-t border-line px-4 py-3 sm:flex-wrap sm:px-5">
          {(Object.keys(AUDIENCE) as Audience[]).map((a) => (
            <Chip key={a} active={audience === a} onClick={() => setAudience(audience === a ? null : a)} count={items.filter((i) => i.audience === a).length}>For {AUDIENCE[a].label.toLowerCase()}</Chip>
          ))}
          <span aria-hidden className="mx-1 w-px self-stretch bg-line" />
          <Chip active={filter === null} onClick={() => setFilter(null)} count={withStatus.length}>All</Chip>
          {(Object.keys(STATUS) as Status[]).map((s) => (
            <Chip key={s} active={filter === s} onClick={() => setFilter(filter === s ? null : s)} count={withStatus.filter((x) => x.status === s).length}>{STATUS[s].label}</Chip>
          ))}
        </div>
      )}
      <ul className="divide-y divide-line border-t border-line">
        {items.length === 0 ? (
          <li><EmptyState icon={emptyIcon} title={emptyTitle} description={emptyText} action={<Button leftIcon={<Plus className="size-4" />} onClick={onCreate}>{createLabel}</Button>} /></li>
        ) : shown.length === 0 ? (
          <li><EmptyState title={filter ? `Nothing ${STATUS[filter].label.toLowerCase()}` : "Nothing here"} description="Pick another filter." /></li>
        ) : (
          shown.map(({ item, status }) => <li key={item.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">{render(item, status)}</li>)
        )}
      </ul>
    </Card>
  );
}

function RowActions({ status, pending, onEdit, onToggle, onDelete }: { status: Status; pending: boolean; onEdit: () => void; onToggle: () => void; onDelete: () => void }) {
  const paused = status === "paused";
  return (
    <div className="flex shrink-0 gap-1">
      <Button variant="ghost" size="sm" leftIcon={<Pencil className="size-3.5" />} onClick={onEdit} disabled={pending}>Edit</Button>
      {status !== "expired" && (
        <Button variant="ghost" size="sm" leftIcon={paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />} onClick={onToggle} disabled={pending}>
          {paused ? "Resume" : "Pause"}
        </Button>
      )}
      <Button variant="ghost" size="sm" className="text-danger" leftIcon={<Trash2 className="size-3.5" />} onClick={onDelete} disabled={pending}>Delete</Button>
    </div>
  );
}

function useResultToast() {
  const toast = useToast();
  return (r: ActionResult, failTitle: string) =>
    toast(r.ok ? { tone: "success", title: r.message } : { tone: "error", title: failTitle, description: r.error });
}

// ---------- Promotions ----------

export function PromotionsManager({ promotions, usage = {} }: { promotions: Promotion[]; usage?: Usage }) {
  const notify = useResultToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Promotion | "new" | null>(null);
  const [deleting, setDeleting] = useState<Promotion>();
  const [title, setTitle] = useState("");
  const [form, setForm] = useState<DiscountForm>(emptyDiscount);
  const [error, setError] = useState<string>();

  function open(p: Promotion | "new") {
    setError(undefined);
    setEditing(p);
    if (p === "new") {
      setTitle("");
      setForm(emptyDiscount());
    } else {
      setTitle(p.title);
      setForm(fromRecord(p));
    }
  }

  function submit() {
    if (!editing) return;
    setError(undefined);
    const id = editing === "new" ? null : editing.id;
    const active = editing === "new" ? true : editing.active;
    start(async () => {
      const r = await savePromotion(id, { ...toInput(form, active), title });
      if (!r.ok) return setError(r.error);
      notify(r, "");
      setEditing(null);
    });
  }

  return (
    <>
      <DiscountList
        title="Promotions"
        items={promotions}
        emptyIcon={<Megaphone />}
        emptyTitle="No promotions yet"
        emptyText="Promotions discount service automatically, no code needed, e.g. 10% off AC cleaning this month."
        createLabel="New promotion"
        onCreate={() => open("new")}
        render={(p, status) => (
          <>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span className="truncate">{p.title}</span>
                <StatusBadge tone={AUDIENCE[p.audience].tone} dot={false}>For {AUDIENCE[p.audience].label.toLowerCase()}</StatusBadge>
                <StatusBadge tone={STATUS[status].tone}>{STATUS[status].label}</StatusBadge>
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                <span className="font-medium text-ink">{discountLabel(p.discount_type, p.discount_value, p.max_discount)}{p.audience === "technician" ? " per month" : ""}</span>
                {priceCondition(p.audience, p.min_amount, p.max_amount) && ` · ${priceCondition(p.audience, p.min_amount, p.max_amount)}`} · {categoriesLabel(p.categories)} · {period(p.starts_on, p.ends_on)}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {usage[p.id] ? `Used ${usage[p.id]!.uses.toLocaleString("en-US")} time${usage[p.id]!.uses === 1 ? "" : "s"} · ${formatUsd(usage[p.id]!.given)} given` : "Not used yet"}
              </p>
              {p.description && <p className="mt-0.5 truncate text-xs text-ink-subtle" title={p.description}>{p.description}</p>}
            </div>
            <RowActions
              status={status}
              pending={pending}
              onEdit={() => open(p)}
              onToggle={() => start(async () => notify(await setPromotionActive(p.id, !p.active), "Couldn't change promotion"))}
              onDelete={() => setDeleting(p)}
            />
          </>
        )}
      />

      <FormModal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "New promotion" : "Edit promotion"}
        submitLabel={editing === "new" ? "Create promotion" : "Save changes"}
        onSubmit={submit}
        pending={pending}
        error={error}
      >
        <Input label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Khmer New Year: 15% off AC cleaning" required />
        <DiscountFields form={form} set={(patch) => setForm((f) => ({ ...f, ...patch }))} />
      </FormModal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(undefined)}
        tone="danger"
        title={`Delete “${deleting?.title ?? ""}”?`}
        description="This can't be undone. To stop it temporarily, pause it instead. Recorded in the audit log."
        confirmLabel="Delete promotion"
        onConfirm={async () => {
          if (!deleting) return;
          notify(await deletePromotion(deleting.id), "Couldn't delete");
          setDeleting(undefined);
        }}
      />
    </>
  );
}

// ---------- Coupons ----------

type CouponExtra = { code: string; maxUses: string; perCustomer: string };
const emptyCoupon = (): CouponExtra => ({ code: "", maxUses: "", perCustomer: "1" });

/** A readable random code, e.g. FIX-7K2QH. No 0/O or 1/I. */
function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return `FIX-${Array.from(bytes, (b) => chars[b % chars.length]).join("")}`;
}

export function CouponsManager({ coupons, usage = {} }: { coupons: Coupon[]; usage?: Usage }) {
  const notify = useResultToast();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Coupon | "new" | null>(null);
  const [deleting, setDeleting] = useState<Coupon>();
  const [extra, setExtra] = useState<CouponExtra>(emptyCoupon);
  const [form, setForm] = useState<DiscountForm>(emptyDiscount);
  const [error, setError] = useState<string>();
  const setX = (patch: Partial<CouponExtra>) => setExtra((x) => ({ ...x, ...patch }));

  function open(c: Coupon | "new") {
    setError(undefined);
    setEditing(c);
    if (c === "new") {
      setExtra({ ...emptyCoupon(), code: randomCode() });
      setForm(emptyDiscount());
    } else {
      setExtra({ code: c.code, maxUses: c.max_uses == null ? "" : String(c.max_uses), perCustomer: String(c.per_customer) });
      setForm(fromRecord(c));
    }
  }

  function submit() {
    if (!editing) return;
    setError(undefined);
    const id = editing === "new" ? null : editing.id;
    const active = editing === "new" ? true : editing.active;
    start(async () => {
      const r = await saveCoupon(id, {
        ...toInput(form, active),
        code: extra.code,
        maxUses: extra.maxUses ? Number(extra.maxUses) : null,
        perCustomer: Number(extra.perCustomer || 1),
      });
      if (!r.ok) return setError(r.error);
      notify(r, "");
      setEditing(null);
    });
  }

  return (
    <>
      <DiscountList
        title="Coupons"
        items={coupons}
        emptyIcon={<TicketPercent />}
        emptyTitle="No coupons yet"
        emptyText="Coupons give a discount when a customer types the code, e.g. WELCOME5 for $5 off a first job."
        createLabel="New coupon"
        onCreate={() => open("new")}
        render={(c, status) => (
          <>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-xs tracking-wide">{c.code}</code>
                <StatusBadge tone={AUDIENCE[c.audience].tone} dot={false}>For {AUDIENCE[c.audience].label.toLowerCase()}</StatusBadge>
                <StatusBadge tone={STATUS[status].tone}>{STATUS[status].label}</StatusBadge>
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                <span className="font-medium text-ink">{discountLabel(c.discount_type, c.discount_value, c.max_discount)}</span>
                {priceCondition(c.audience, c.min_amount, c.max_amount) && ` · ${priceCondition(c.audience, c.min_amount, c.max_amount)}`} · {categoriesLabel(c.categories)}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                {period(c.starts_on, c.ends_on)} · Used {(usage[c.id]?.uses ?? 0).toLocaleString("en-US")}
                {c.max_uses ? ` of ${c.max_uses.toLocaleString("en-US")}` : " · unlimited"} · {c.per_customer} per {c.audience === "customer" ? "customer" : "technician"}
                {usage[c.id] ? ` · ${formatUsd(usage[c.id]!.given)} given` : ""}
              </p>
              {c.description && <p className="mt-0.5 truncate text-xs text-ink-subtle" title={c.description}>{c.description}</p>}
            </div>
            <RowActions
              status={status}
              pending={pending}
              onEdit={() => open(c)}
              onToggle={() => start(async () => notify(await setCouponActive(c.id, !c.active), "Couldn't change coupon"))}
              onDelete={() => setDeleting(c)}
            />
          </>
        )}
      />

      <FormModal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "New coupon" : "Edit coupon"}
        submitLabel={editing === "new" ? "Create coupon" : "Save changes"}
        onSubmit={submit}
        pending={pending}
        error={error}
      >
        <div>
          <div className="flex items-end gap-2">
            <Input
              wrapperClassName="flex-1"
              label="Code"
              value={extra.code}
              onChange={(e) => setX({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })}
              maxLength={32}
              placeholder="WELCOME5"
              className="font-mono tracking-wide"
              required
            />
            <Button variant="outline" onClick={() => setX({ code: randomCode() })}>Generate</Button>
          </div>
          <p className="mt-1 text-xs text-ink-muted">3–32 letters, numbers, - or _. {form.audience === "customer" ? "Customers type it when they confirm a job." : "Technicians type it when they pay their subscription."}</p>
        </div>
        <DiscountFields
          form={form}
          set={(patch) => setForm((f) => ({ ...f, ...patch }))}
          extra={
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Total uses (optional)" type="number" inputMode="numeric" min={1} step={1} value={extra.maxUses} onChange={(e) => setX({ maxUses: e.target.value })} placeholder="Unlimited" />
              <Input label={form.audience === "customer" ? "Uses per customer" : "Uses per technician"} type="number" inputMode="numeric" min={1} step={1} value={extra.perCustomer} onChange={(e) => setX({ perCustomer: e.target.value })} required />
            </div>
          }
        />
      </FormModal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(undefined)}
        tone="danger"
        title={`Delete ${deleting?.code ?? ""}?`}
        description="Customers won't be able to use this code. This can't be undone; to stop it temporarily, pause it instead. Recorded in the audit log."
        confirmLabel="Delete coupon"
        onConfirm={async () => {
          if (!deleting) return;
          notify(await deleteCoupon(deleting.id), "Couldn't delete");
          setDeleting(undefined);
        }}
      />
    </>
  );
}
