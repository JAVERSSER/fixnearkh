"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowLeft, Image as ImageIcon, MapPin, Mic, MessagesSquare, Phone, PhoneMissed, Search, Trash2, Users, Video } from "lucide-react";
import { Avatar, Card, Chip, EmptyState, Input, Skeleton, StatCard, VoicePlayer, cn } from "@fixnear/ui";
import { getChatThread, listChatConversations, type ChatCall, type ChatConversation, type ChatMessage, type ChatSide, type ChatThread } from "@/lib/chat-actions";

const REFRESH_MS = 10_000;
const DAY_MS = 86_400_000;

type Filter = "all" | "active" | "missed" | "waiting" | "deleted";
const FILTERS: { id: Filter; label: string; test: (c: ChatConversation, now: number) => boolean }[] = [
  { id: "all", label: "All", test: () => true },
  { id: "active", label: "Active in 24h", test: (c, now) => now - new Date(c.lastActivityAt).getTime() < DAY_MS },
  { id: "waiting", label: "Customer waiting", test: (c) => c.last?.from === "customer" && c.unread > 0 },
  { id: "missed", label: "Missed calls", test: (c) => c.missedCalls > 0 },
  { id: "deleted", label: "Has deleted", test: (c) => c.deleted > 0 },
];

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
function ago(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}
function preview(last: ChatConversation["last"]) {
  if (!last) return "Call only";
  const who = last.from === "customer" ? "Customer" : "Technician";
  const what = { text: last.body ?? "", image: "📷 Photo", video: "🎬 Video", voice: "🎤 Voice message", location: "📍 Location" }[last.type] ?? last.type;
  return `${who}: ${what}`;
}
const CALL_LABEL: Record<string, string> = { ended: "Call ended", accepted: "Call in progress", missed: "Missed call", rejected: "Declined call", cancelled: "Cancelled call", failed: "Call failed", initiated: "Calling…", ringing: "Ringing…" };

type Item = { kind: "message"; at: string; m: ChatMessage } | { kind: "call"; at: string; c: ChatCall };

export function ChatMonitor({ initial, initialId }: { initial: ChatConversation[]; initialId?: string }) {
  const [list, setList] = useState(initial);
  const [selected, setSelected] = useState<string | null>(initialId ?? null);
  const [thread, setThread] = useState<ChatThread | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState(() => Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);

  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const open = useCallback(async (id: string, log: boolean) => {
    if (log) { setLoading(true); setThread(null); setThreadError(null); lastCount.current = 0; }
    const r = await getChatThread(id, log);
    if (selectedRef.current !== id) return; // another chat was opened meanwhile
    if (log) setLoading(false);
    if (!r.ok) { setThreadError(r.error); return; }
    if (!r.data) { setThreadError("This conversation no longer exists."); return; }
    setThreadError(null);
    setThread(r.data);
  }, []);

  // Open the chosen conversation (logged once per open) and keep ?c= in the address bar.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected) url.searchParams.set("c", selected); else url.searchParams.delete("c");
    window.history.replaceState(null, "", url);
    if (selected) void open(selected, true);
  }, [selected, open]);

  // Live: refresh the list and the open chat while the tab is visible.
  useEffect(() => {
    const tick = async () => {
      if (document.hidden) return;
      setNow(Date.now());
      const r = await listChatConversations();
      if (r.ok) setList(r.data);
      if (selected) await open(selected, false);
    };
    const id = setInterval(tick, REFRESH_MS);
    return () => clearInterval(id);
  }, [selected, open]);

  const items = useMemo<Item[]>(() => {
    if (!thread) return [];
    return [
      ...thread.messages.map((m) => ({ kind: "message" as const, at: m.at, m })),
      ...thread.calls.map((c) => ({ kind: "call" as const, at: c.at, c })),
    ].sort((a, b) => (a.at < b.at ? -1 : 1));
  }, [thread]);

  // Scroll to the bottom on open and when new messages arrive.
  useEffect(() => {
    if (items.length > lastCount.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
    lastCount.current = items.length;
  }, [items.length]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const test = FILTERS.find((f) => f.id === filter)!.test;
    return list.filter((c) => test(c, now) && (!q || c.customerName.toLowerCase().includes(q) || c.technicianName.toLowerCase().includes(q) || c.technicianId.toLowerCase().includes(q)));
  }, [list, query, filter, now]);

  const current = list.find((c) => c.id === selected) ?? null;
  const byId = useMemo(() => new Map(thread?.messages.map((m) => [m.id, m]) ?? []), [thread]);

  const deleted = list.reduce((n, x) => n + x.deleted, 0);
  const chatsWithDeleted = list.filter((x) => x.deleted > 0).length;
  const active = list.filter((x) => now - new Date(x.lastActivityAt).getTime() < DAY_MS).length;
  const chatsWithMissed = list.filter((x) => x.missedCalls > 0).length;
  /** Clicking a filter card turns its filter on, or back to All if it was already on. */
  const toggle = (f: Filter) => () => setFilter(filter === f ? "all" : f);
  const chats = (n: number) => `${n} chat${n === 1 ? "" : "s"}`;

  return (
    <>
    {/* Stats live here (not on the server page) so they refresh with the list and can drive the filter. */}
    <section aria-label="Summary" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <StatCard label="Conversations" value={list.length.toLocaleString("en-US")} icon={<Users />} />
      <StatCard
        label="Active in 24h"
        value={active}
        icon={<Activity />}
        tone="brand"
        hint={filter === "active" ? "Showing these chats · click to clear" : active ? "Click to show" : "No chat in the last day"}
        selected={filter === "active"}
        onSelect={toggle("active")}
      />
      <StatCard label="Messages" value={list.reduce((n, x) => n + x.messages, 0).toLocaleString("en-US")} icon={<MessagesSquare />} />
      <StatCard
        label="Missed / declined calls"
        value={list.reduce((n, x) => n + x.missedCalls, 0)}
        icon={<PhoneMissed />}
        tone="warning"
        hint={filter === "missed" ? "Showing these chats · click to clear" : chatsWithMissed ? `In ${chats(chatsWithMissed)} · click to show` : "None so far"}
        selected={filter === "missed"}
        onSelect={toggle("missed")}
      />
      <StatCard
        label="Deleted messages"
        value={deleted.toLocaleString("en-US")}
        icon={<Trash2 />}
        tone="danger"
        hint={filter === "deleted" ? "Showing these chats · click to clear" : deleted ? `In ${chats(chatsWithDeleted)} · click to show` : "Kept for admins only"}
        selected={filter === "deleted"}
        onSelect={toggle("deleted")}
      />
    </section>
    <Card className="grid h-[calc(100dvh-16rem)] min-h-[520px] min-w-0 overflow-hidden p-0 md:grid-cols-[340px_1fr]">
      {/* ---------- Conversation list ---------- */}
      <aside className={cn("flex min-h-0 flex-col border-line md:border-r", selected && "hidden md:flex")}>
        <div className="grid gap-2 border-b border-line p-3">
          <Input aria-label="Search chats" placeholder="Search customer or technician…" leftIcon={<Search />} value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="scrollbar-none -mx-3 flex gap-2 overflow-x-auto px-3">
            {FILTERS.map((f) => (
              <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)} count={list.filter((c) => f.test(c, now)).length}>{f.label}</Chip>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {shown.length === 0 && <li><EmptyState icon={<MessagesSquare />} title={list.length ? "No matching chats" : "No chats yet"} description={list.length ? "Try another search or filter." : "Conversations appear here once a customer and a technician message or call each other."} /></li>}
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSelected(c.id)}
                aria-current={c.id === selected}
                className={cn("flex w-full items-start gap-3 border-b border-line px-3 py-3 text-left hover:bg-sunken", c.id === selected && "bg-sunken")}
              >
                <span className="relative shrink-0">
                  <Avatar name={c.customerName} src={c.customerAvatar ?? undefined} size="md" />
                  <span className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-surface"><Avatar name={c.technicianName} src={c.technicianAvatar ?? undefined} size="xs" /></span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-semibold">{c.customerName} <span className="font-normal text-ink-subtle">↔</span> {c.technicianName}</span>
                    <span className="ml-auto shrink-0 text-2xs text-ink-subtle">{ago(c.lastActivityAt, now)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink-muted">{preview(c.last)}</span>
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-2xs text-ink-subtle">
                    <span>{c.messages} msg</span>
                    {c.calls > 0 && <span>{c.calls} call{c.calls === 1 ? "" : "s"}</span>}
                    {c.missedCalls > 0 && <span className="text-warning">{c.missedCalls} missed</span>}
                    {c.deleted > 0 && <span className="text-danger">{c.deleted} deleted</span>}
                    {c.unread > 0 && <span className="font-semibold text-brand">{c.unread} unread</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* ---------- Thread ---------- */}
      <section className={cn("flex min-h-0 min-w-0 flex-col", !selected && "hidden md:flex")} aria-label="Conversation">
        {!selected ? (
          <div className="grid flex-1 place-items-center"><EmptyState icon={<MessagesSquare />} title="Pick a conversation" description="Read-only. Admins can't send, edit or delete messages here." /></div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 sm:px-4">
              <button type="button" onClick={() => setSelected(null)} className="rounded-full p-1.5 hover:bg-sunken md:hidden" aria-label="Back to chats"><ArrowLeft className="size-5" /></button>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold sm:text-[15px]">
                  {thread?.customerName ?? current?.customerName ?? "…"} <span className="font-normal text-ink-subtle">↔</span> {thread?.technicianName ?? current?.technicianName ?? ""}
                </p>
                {current && <p className="truncate text-xs text-ink-muted">Started {day(current.createdAt)} · {current.messages} messages · {current.calls} calls · technician {current.technicianId}</p>}
              </div>
              <span className="hidden shrink-0 items-center gap-3 text-2xs text-ink-muted sm:flex">
                <span className="flex items-center gap-1"><span className="size-2.5 rounded-full border border-line bg-surface" />Customer</span>
                <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-brand" />Technician</span>
              </span>
            </header>

            <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto bg-bg px-3 py-4 sm:px-6">
              {loading && <div className="grid gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className={cn("h-10 w-2/3 rounded-2xl", i % 2 && "ml-auto")} />)}</div>}
              {threadError && <p className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">{threadError}</p>}
              {!loading && thread && items.length === 0 && <EmptyState icon={<MessagesSquare />} title="No messages" description="Nothing has been sent in this chat yet." />}
              {!loading && items.map((item, i) => {
                const prev = items[i - 1];
                const newDay = !prev || day(prev.at) !== day(item.at);
                return (
                  <div key={item.kind + (item.kind === "message" ? item.m.id : item.c.id)}>
                    {newDay && <p className="my-3 text-center text-2xs font-medium text-ink-subtle">{day(item.at)}</p>}
                    {item.kind === "call" ? <CallLine call={item.c} names={thread!} /> : <Bubble m={item.m} reply={item.m.replyToId ? byId.get(item.m.replyToId) : undefined} names={thread!} />}
                  </div>
                );
              })}
            </div>
            <p className="border-t border-line px-4 py-2 text-center text-2xs text-ink-subtle">Read-only view · updates every {REFRESH_MS / 1000}s · deleted messages are shown in red and only admins can see them</p>
          </>
        )}
      </section>
    </Card>
    </>
  );
}

const nameOf = (from: ChatSide, t: ChatThread) => (from === "customer" ? t.customerName : t.technicianName);

function CallLine({ call, names }: { call: ChatCall; names: ChatThread }) {
  const missed = ["missed", "rejected", "cancelled", "failed"].includes(call.status);
  const Icon = missed ? PhoneMissed : call.type === "video" ? Video : Phone;
  const length = call.duration ? ` · ${Math.floor(call.duration / 60)}:${String(call.duration % 60).padStart(2, "0")}` : "";
  return (
    <p className={cn("mx-auto my-2 flex w-fit items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs", missed ? "text-warning" : "text-ink-muted")}>
      <Icon className="size-3.5" />
      {CALL_LABEL[call.status] ?? call.status} ({call.type}) from {nameOf(call.from, names)}{length} · {time(call.at)}
    </p>
  );
}

function Bubble({ m, reply, names }: { m: ChatMessage; reply?: ChatMessage; names: ChatThread }) {
  const deleted = !!m.deletedAt;
  // Deleted messages: neutral colours with a red dashed border, whoever sent them.
  const tech = m.from === "technician" && !deleted;
  return (
    <div className={cn("mt-1.5 flex", m.from === "technician" ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[80%] overflow-hidden rounded-2xl text-sm shadow-sm sm:max-w-[65%]", m.from === "technician" ? "rounded-br-md" : "rounded-bl-md",
        deleted ? "border border-dashed border-danger/60 bg-danger-soft/40" : tech ? "bg-brand text-white" : "border border-line bg-surface")}>
        <p className={cn("flex items-center gap-2 px-3 pt-2 text-2xs font-semibold", tech ? "text-white/80" : "text-brand")}>
          {nameOf(m.from, names)}
          {deleted && <span className="inline-flex items-center gap-1 rounded-full bg-danger px-1.5 py-px text-white"><Trash2 className="size-3" />Deleted</span>}
        </p>
        {reply && (
          <p className={cn("mx-3 mt-1 truncate border-l-[3px] pl-2 text-xs", tech ? "border-white/60 text-white/80" : "border-brand text-ink-muted")}>
            {reply.body ?? `[${reply.type}]`}
          </p>
        )}
        {m.type === "text" && <p className="whitespace-pre-wrap break-words px-3 pt-1">{m.body}</p>}
        {m.type === "image" && (m.url ? <a href={m.url} target="_blank" rel="noreferrer" className="mt-1 block"><img src={m.url} alt="Photo sent in chat" className="max-h-72 w-full object-cover" /></a> : <Missing icon={<ImageIcon className="size-4" />} label="Photo unavailable" />)}
        {m.type === "video" && (m.url ? <video src={m.url} controls preload="metadata" className="mt-1 max-h-72 w-full bg-black" /> : <Missing icon={<Video className="size-4" />} label="Video unavailable" />)}
        {m.type === "voice" && (m.url ? <div className="px-3 pt-1"><VoicePlayer load={async () => m.url!} durationMs={m.durationMs ?? 0} inverted={tech} /></div> : <Missing icon={<Mic className="size-4" />} label="Voice message unavailable" />)}
        {m.type === "location" && m.lat != null && m.lng != null && (
          <a href={`https://www.google.com/maps?q=${m.lat},${m.lng}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 pt-1 font-semibold underline">
            <MapPin className="size-4 shrink-0" />{m.lat.toFixed(5)}, {m.lng.toFixed(5)}
          </a>
        )}
        <p className={cn("px-3 pb-1.5 pt-0.5 text-right text-2xs", tech ? "text-white/70" : "text-ink-subtle")}>
          {time(m.at)}{m.readAt ? " · Seen" : ""}{m.deletedAt ? ` · deleted ${day(m.deletedAt) === day(m.at) ? time(m.deletedAt) : `${day(m.deletedAt)}, ${time(m.deletedAt)}`}` : ""}
        </p>
      </div>
    </div>
  );
}

function Missing({ icon, label }: { icon: React.ReactNode; label: string }) {
  return <p className="flex items-center gap-2 px-3 pt-1 opacity-80">{icon}{label}</p>;
}
