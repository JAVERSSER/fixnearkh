"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, Check, CheckCheck, Clock, Copy, Loader2, MapPin, MessageCircle, Mic, Paperclip, Plus, Reply, Search, SendHorizontal, Trash2, Video, X } from "lucide-react";
import type { ChatMessage, Conversation, OutgoingMessage } from "@fixnear/core";
import { cn } from "../lib/cn";
import { playUiSound } from "../lib/sounds";
import { useLocale } from "../i18n/locale-provider";
import { Avatar } from "./avatar";
import { IconButton } from "./icon-button";
import { EmptyState, Skeleton } from "./states";
import { VerifiedBadge } from "./verified-badge";
import { useToast } from "./toast";
import { Modal } from "./overlay";
import { Button } from "./button";
import { VoicePlayer } from "./voice-player";
import { VoiceRecorderBar, useVoiceRecorder } from "./voice-recorder";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type MessengerProps = {
  /** Owned by the caller: new messages arrive by passing a new list. */
  conversations: Conversation[];
  /** The viewer's own account id, matched against `senderId`. */
  selfId: string;
  /** Conversation to open first (e.g. from `?with=`). */
  initialConversationId?: string;
  /** Base path for the header name link; the participant id is appended (e.g. "/technicians/"). */
  profileBasePath?: string;
  onSend: (conversationId: string, message: OutgoingMessage) => void;
  onRetry: (messageId: string) => void;
  onDiscard: (messageId: string) => void;
  /** Deletes one of the viewer's sent messages for both people. Omit to hide the option. */
  onDelete?: (messageId: string) => Promise<void> | void;
  onLoadOlder: (conversationId: string) => void;
  /** The thread the viewer can actually see (undefined while a phone shows the list). */
  onVisibleThread: (conversationId: string | undefined) => void;
  /** Returns a playable URL for a voice message. */
  loadVoice: (message: ChatMessage) => Promise<string>;
  /** Pauses and blocks voice recording, e.g. during a call. */
  voiceDisabled?: boolean;
  /** Buttons beside the "Messages" title. */
  listActions?: ReactNode;
  /** Buttons on the right of the thread header (calls). */
  threadActions?: (conversation: Conversation) => ReactNode;
  /** Line under the name in the thread header (online status). */
  threadStatus?: (conversation: Conversation) => ReactNode;
  /** What the other person is doing, by conversation id: shown in the list and the thread. */
  typing?: Partial<Record<string, TypingKind>>;
  /** The viewer started or stopped typing / recording (null) in a conversation. Called often: throttle in the caller. */
  onTyping?: (conversationId: string, kind: TypingKind | null) => void;
  className?: string;
};

export type TypingKind = "text" | "voice";

type ThreadCallbacks = Pick<MessengerProps, "onRetry" | "onDiscard" | "onDelete" | "loadVoice">;

/**
 * Two-pane chat: conversation list + thread. On phones it shows one pane at a time.
 * Presentation only; @fixnear/comms connects it to Supabase.
 */
export function Messenger({ conversations, selfId, initialConversationId, profileBasePath, onSend, onRetry, onDiscard, onDelete, onLoadOlder, onVisibleThread, loadVoice, voiceDisabled, listActions, threadActions, threadStatus, typing, onTyping, className }: MessengerProps) {
  const { t } = useLocale();
  const [activeId, setActiveId] = useState<string | undefined>(initialConversationId ?? conversations[0]?.id);
  const [mobileThread, setMobileThread] = useState(Boolean(initialConversationId));
  const [query, setQuery] = useState("");

  const active = conversations.find((c) => c.id === activeId);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const report = () => onVisibleThread(desktop.matches || mobileThread ? activeId : undefined);
    report();
    desktop.addEventListener("change", report);
    return () => desktop.removeEventListener("change", report);
  }, [activeId, mobileThread, onVisibleThread]);

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((c) => !q || c.participant.name.toLowerCase().includes(q) || c.job?.title.toLowerCase().includes(q) || c.job?.code.toLowerCase().includes(q))
      .sort((a, b) => lastTime(b) - lastTime(a));
  }, [conversations, query]);

  function open(id: string) {
    setActiveId(id);
    setMobileThread(true);
  }

  return (
    <div className={cn("flex h-full min-h-0 overflow-hidden bg-surface md:rounded-2xl md:border md:border-line", className)}>
      {/* List */}
      <section aria-label={t("nav.messages")} className={cn("min-h-0 w-full flex-col border-line md:flex md:w-72 md:shrink-0 md:border-r lg:w-80 xl:w-96", mobileThread ? "hidden" : "flex")}>
        <div className="flex shrink-0 flex-col gap-3 border-b border-line px-3 pb-3 pt-3 sm:px-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t("nav.messages")}</h2>
            {listActions && <div className="-my-1 flex items-center gap-1">{listActions}</div>}
          </div>
          <label className="relative block">
            <span className="sr-only">{t("chat.search")}</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("chat.search")} className="h-9 w-full rounded-[10px] border border-line bg-bg pl-9 pr-3 text-sm outline-none placeholder:text-ink-subtle focus:border-brand focus:bg-surface" />
          </label>
        </div>
        {sorted.length === 0 ? (
          <EmptyState icon={<MessageCircle />} title={t("chat.empty")} description={query ? undefined : t("chat.emptyHint")} />
        ) : (
          <ul className="min-h-0 min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain">
            {sorted.map((c) => (
              <li key={c.id}>
                <ConversationRow conversation={c} selfId={selfId} active={c.id === activeId} typing={typing?.[c.id]} onSelect={() => open(c.id)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Thread */}
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col md:flex", mobileThread ? "flex" : "hidden")}>
        {active ? (
          <Thread
            key={active.id}
            conversation={active}
            selfId={selfId}
            onBack={() => setMobileThread(false)}
            onSend={(m) => onSend(active.id, m)}
            onLoadOlder={() => onLoadOlder(active.id)}
            onRetry={onRetry}
            onDiscard={onDiscard}
            onDelete={onDelete}
            loadVoice={loadVoice}
            voiceDisabled={voiceDisabled}
            actions={threadActions?.(active)}
            status={threadStatus?.(active)}
            typing={typing?.[active.id] ?? null}
            onTyping={onTyping && ((kind) => onTyping(active.id, kind))}
            href={profileBasePath ? `${profileBasePath}${active.participant.id}` : undefined}
          />
        ) : (
          <EmptyState className="flex-1" icon={<MessageCircle />} title={t("chat.select")} />
        )}
      </section>
    </div>
  );
}

function ConversationRow({ conversation: c, selfId, active, typing, onSelect }: { conversation: Conversation; selfId: string; active: boolean; typing?: TypingKind; onSelect: () => void }) {
  const { locale, t } = useLocale();
  const last = c.messages.at(-1);
  return (
    <button type="button" onClick={onSelect} aria-current={active || undefined} className={cn("relative flex w-full items-center gap-3 border-b border-line/60 px-3 py-3 text-left transition-colors outline-offset-[-2px] hover:bg-sunken sm:px-4", active && "md:bg-mint-soft md:hover:bg-mint-soft md:before:absolute md:before:inset-y-0 md:before:left-0 md:before:w-[3px] md:before:bg-brand")}>
      <Avatar name={c.participant.name} src={c.participant.avatarUrl} status={c.participant.workStatus} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn("flex-1 truncate text-sm", c.unread ? "font-semibold text-ink" : "font-medium text-ink")}>{c.participant.name}</span>
          {last && <span className="shrink-0 text-2xs text-ink-subtle">{shortTime(last.sentAt, locale)}</span>}
        </span>
        {c.job && <span className="block truncate text-2xs text-ink-subtle">{c.job.code} · {c.job.title}</span>}
        <span className="mt-0.5 flex items-center gap-2">
          {typing ? (
            <span className="flex min-w-0 flex-1 animate-fade-in items-center gap-1.5 text-[13px] font-medium text-brand motion-reduce:animate-none">
              {typing === "voice" ? <Mic aria-hidden className="size-3.5 shrink-0 animate-pulse text-danger" /> : <TypingDots className="bg-brand" />}
              <span className="truncate">{typing === "voice" ? t("chat.recordingVoice") : t("chat.typing")}</span>
            </span>
          ) : (
            <span className={cn("flex-1 truncate text-[13px]", c.unread ? "text-ink" : "text-ink-muted")}>
              {last ? `${last.senderId === selfId ? "You: " : ""}${preview(last)}` : ""}
            </span>
          )}
          {c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-2xs font-semibold text-white">{c.unread}</span>}
        </span>
      </span>
    </button>
  );
}

type ThreadProps = ThreadCallbacks & {
  conversation: Conversation;
  selfId: string;
  onBack: () => void;
  onSend: (m: OutgoingMessage) => void;
  onLoadOlder: () => void;
  voiceDisabled?: boolean;
  actions?: ReactNode;
  status?: ReactNode;
  typing?: TypingKind | null;
  onTyping?: (kind: TypingKind | null) => void;
  href?: string;
};

function Thread({ conversation: c, selfId, onBack, onSend, onLoadOlder, onRetry, onDiscard, onDelete, loadVoice, voiceDisabled, actions, status, typing, onTyping, href }: ThreadProps) {
  const { t, locale } = useLocale();
  const endRef = useRef<HTMLDivElement>(null);
  const lastId = c.messages.at(-1)?.id;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId]); // not on length: loading older messages must not jump to the end

  // Show the typing bubble, but only follow it down if the viewer is already near the bottom.
  useEffect(() => {
    const end = endRef.current;
    const list = end?.parentElement;
    if (!typing || !end || !list) return;
    if (list.scrollHeight - list.scrollTop - list.clientHeight < 120) end.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [typing]);

  /**
   * "Seen" avatar: under the newest of the viewer's messages the other person has read,
   * as long as they haven't replied since (a reply already says they saw it).
   */
  const seenId = useMemo(() => {
    for (let i = c.messages.length - 1; i >= 0; i--) {
      const m = c.messages[i]!;
      if (m.senderId !== selfId) return undefined;
      if (m.readAt && !m.delivery) return m.id;
    }
    return undefined;
  }, [c.messages, selfId]);

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const byId = useMemo(() => new Map(c.messages.map((m) => [m.id, m])), [c.messages]);
  const authorOf = (m: ChatMessage) => (m.senderId === selfId ? t("chat.you") : c.participant.name);
  const quoteOf = (m: ChatMessage) => {
    if (!m.replyToId) return undefined;
    const original = byId.get(m.replyToId);
    // Not loaded (older page) or deleted: still show that it was a reply.
    return original ? { id: original.id, author: authorOf(original), text: preview(original) } : { author: "", text: t("chat.originalUnavailable") };
  };

  /** Scrolls to a quoted message and flashes it. */
  function jumpTo(id: string) {
    const bubble = document.getElementById(`msg-${id}`)?.querySelector<HTMLElement>("[data-bubble]");
    if (!bubble) return;
    bubble.scrollIntoView({ block: "center", behavior: "smooth" });
    bubble.animate(
      [
        { boxShadow: "0 0 0 0 color-mix(in srgb, var(--color-brand) 0%, transparent)", scale: "1" },
        { boxShadow: "0 0 0 5px color-mix(in srgb, var(--color-brand) 40%, transparent)", scale: "1.02", offset: 0.25 },
        { boxShadow: "0 0 0 0 color-mix(in srgb, var(--color-brand) 0%, transparent)", scale: "1" },
      ],
      { duration: 1400, easing: "ease-out", delay: 250 },
    );
  }

  const typingLabel = typing === "voice" ? t("chat.recordingVoice") : typing ? t("chat.typing") : null;
  const headerStatus = typingLabel
    ? <span role="status" className="block animate-fade-in text-2xs font-medium text-brand motion-reduce:animate-none">{typingLabel}</span>
    : status;

  const groups = useMemo(() => {
    const out: { day: string; items: ChatMessage[] }[] = [];
    for (const m of c.messages) {
      const day = dayLabel(m.sentAt, locale, t("chat.today"), t("chat.yesterday"));
      const g = out.at(-1);
      if (g && g.day === day) g.items.push(m);
      else out.push({ day, items: [m] });
    }
    return out;
  }, [c.messages, locale, t]);

  const name = (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate text-sm font-semibold sm:text-[15px]">{c.participant.name}</span>
      {c.participant.verified && <VerifiedBadge iconOnly />}
    </span>
  );

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line bg-surface px-2 sm:px-4">
        <IconButton label={t("action.back")} icon={<ArrowLeft />} onClick={onBack} className="md:hidden" />
        {href ? (
          // The whole avatar + name opens the profile page.
          <Link href={href} aria-label={`${t("action.viewProfile")}: ${c.participant.name}`} className="-mx-1.5 flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 py-1 no-underline transition-colors hover:bg-sunken">
            <ParticipantSummary conversation={c} name={name} status={headerStatus} />
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <ParticipantSummary conversation={c} name={name} status={headerStatus} />
          </div>
        )}
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>

      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-bg px-3 py-4 sm:px-5 lg:px-8" aria-live="polite">
        {c.loading && (
          <div className="mb-2 flex flex-col gap-2" aria-busy="true">
            {["w-40", "ml-auto w-56", "w-48", "ml-auto w-32"].map((w, i) => <Skeleton key={i} className={cn("h-9 rounded-2xl", w)} />)}
          </div>
        )}
        {c.messages.length === 0 && !c.loading && <EmptyState icon={<MessageCircle />} title={c.participant.name} description={t("chat.newThread")} />}
        {c.hasMore && (
          <button type="button" onClick={onLoadOlder} className="mx-auto block rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-muted hover:bg-sunken">
            {t("chat.loadOlder")}
          </button>
        )}
        {groups.map((g) => (
          <div key={g.day} className="mb-2">
            <p className="my-3 text-center text-2xs font-medium text-ink-subtle">{g.day}</p>
            <ul className="flex flex-col gap-1.5">
              {g.items.map((m) => (
                <MessageBubble key={m.id} message={m} mine={m.senderId === selfId} seenBy={m.id === seenId ? c.participant : undefined} quote={quoteOf(m)} onJumpTo={jumpTo} onReply={m.delivery ? undefined : () => setReplyTo(m)} onRetry={onRetry} onDiscard={onDiscard} onDelete={onDelete} loadVoice={loadVoice} />
              ))}
            </ul>
          </div>
        ))}
        {typing && <TypingBubble kind={typing} label={typingLabel!} />}
        <div ref={endRef} />
      </div>

      <Composer
        onSend={(m) => {
          onSend(replyTo ? { ...m, replyToId: replyTo.id } : m);
          setReplyTo(null);
        }}
        voiceDisabled={voiceDisabled}
        onTyping={onTyping}
        reply={replyTo ? { id: replyTo.id, author: authorOf(replyTo), text: preview(replyTo) } : null}
        onCancelReply={() => setReplyTo(null)}
      />
    </>
  );
}

function TypingDots({ className }: { className: string }) {
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-[3px]">
      {[0, 1, 2].map((i) => (
        <span key={i} className={cn("size-1.5 animate-typing-dot rounded-full motion-reduce:animate-none", className)} style={{ animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  );
}

/** Three bouncing dots (or a mic) in an incoming-style bubble at the end of the thread. */
function TypingBubble({ kind, label }: { kind: TypingKind; label: string }) {
  return (
    <div className="mt-1.5 flex animate-fade-in motion-reduce:animate-none">
      <span className="sr-only">{label}</span>
      <div aria-hidden className="flex h-9 items-center gap-1 rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 shadow-xs">
        {kind === "voice" && <Mic className="mr-0.5 size-3.5 animate-pulse text-danger" />}
        <TypingDots className="bg-ink-muted" />
      </div>
    </div>
  );
}

function ParticipantSummary({ conversation: c, name, status }: { conversation: Conversation; name: ReactNode; status?: ReactNode }) {
  return (
    <>
      <span className="flex shrink-0 items-center">
        <Avatar name={c.participant.name} src={c.participant.avatarUrl} size="md" status={c.participant.workStatus} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center text-ink">
        {name}
        {c.job && <span className="truncate text-2xs text-ink-subtle">{c.job.code} · {c.job.title}</span>}
        {status}
      </span>
    </>
  );
}

/**
 * Press and hold (touch) or right-click (mouse) — works without hover.
 * A click that ends a long press is swallowed so links and photos don't open.
 */
function useLongPress(onLongPress: (() => void) | undefined, ms = 450) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number }>(undefined);
  const fired = useRef(false);
  const cancel = () => {
    clearTimeout(timer.current);
    start.current = undefined;
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!onLongPress) return {};
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === "mouse") return; // mouse uses right-click
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        fired.current = true;
        navigator.vibrate?.(10);
        onLongPress();
      }, ms);
    },
    onPointerMove: (e: ReactPointerEvent) => {
      // Scrolling the thread is not a long press.
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: ReactMouseEvent) => {
      e.preventDefault();
      if (!fired.current) onLongPress();
    },
    onClickCapture: (e: ReactMouseEvent) => {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}

/** Copies text; falls back to execCommand where the Clipboard API is missing (plain-http LAN dev, older browsers). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    el.remove();
    return ok;
  }
}

/** Swipe this far right to reply; the bubble can be pulled a little further with resistance. */
const SWIPE_TRIGGER = 56;
const SWIPE_MAX = 84;

/**
 * Swipe a bubble right to reply (touch and pen; mouse uses the hover button).
 * Moves the bubble and fades in the reply icon by writing styles directly,
 * so dragging never re-renders React. Vertical drags are left to scrolling.
 */
function useSwipeToReply(onReply: (() => void) | undefined) {
  const bubble = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLSpanElement>(null);
  const gesture = useRef<{ x: number; y: number; id: number; axis?: "x" | "y"; dx: number; armed: boolean } | null>(null);

  const paint = (dx: number, settle: boolean) => {
    const b = bubble.current;
    const i = icon.current;
    const p = Math.min(1, dx / SWIPE_TRIGGER);
    if (b) {
      b.style.transition = settle ? "translate 320ms cubic-bezier(0.2, 0.9, 0.3, 1.15)" : "none";
      b.style.translate = dx ? `${dx}px 0` : "";
    }
    if (i) {
      i.style.transition = settle ? "opacity 200ms, scale 200ms" : "none";
      i.style.opacity = String(p);
      i.style.scale = String(0.4 + 0.6 * p);
    }
  };

  const end = (commit: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.axis !== "x") return;
    paint(0, true);
    if (commit && g.armed) onReply?.();
  };

  if (!onReply) return { bubble, icon, handlers: {} };
  return {
    bubble,
    icon,
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.pointerType === "mouse") return;
        gesture.current = { x: e.clientX, y: e.clientY, id: e.pointerId, dx: 0, armed: false };
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const g = gesture.current;
        if (!g || e.pointerId !== g.id) return;
        const rx = e.clientX - g.x;
        const ry = e.clientY - g.y;
        if (!g.axis) {
          if (Math.hypot(rx, ry) < 8) return;
          g.axis = rx > 0 && Math.abs(rx) > Math.abs(ry) * 1.2 ? "x" : "y";
          if (g.axis === "y") return;
          e.currentTarget.setPointerCapture(e.pointerId);
          // Park the icon just left of where the bubble starts, centred on it.
          const b = bubble.current;
          const i = icon.current;
          if (b && i) {
            i.style.left = `${b.offsetLeft + 4}px`;
            i.style.top = `${b.offsetTop + b.offsetHeight / 2 - 14}px`;
          }
        }
        if (g.axis !== "x") return;
        const raw = Math.max(0, rx);
        g.dx = Math.min(SWIPE_MAX, raw < SWIPE_TRIGGER ? raw : SWIPE_TRIGGER + (raw - SWIPE_TRIGGER) * 0.35);
        const armed = g.dx >= SWIPE_TRIGGER;
        if (armed && !g.armed) navigator.vibrate?.(10);
        g.armed = armed;
        paint(g.dx, false);
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
    },
  };
}

function MessageBubble({ message: m, mine, seenBy, quote, onReply, onJumpTo, onRetry, onDiscard, onDelete, loadVoice }: ThreadCallbacks & {
  message: ChatMessage;
  mine: boolean;
  seenBy?: { name: string; avatarUrl?: string };
  /** The message this one answers; no id when it isn't loaded or was deleted. */
  quote?: { id?: string; author: string; text: string };
  onReply?: () => void;
  onJumpTo?: (messageId: string) => void;
}) {
  const { t, locale } = useLocale();
  const toast = useToast();
  // Long-press (touch) or right-click opens the action sheet; the hover delete button goes straight to "confirm".
  const [sheet, setSheet] = useState<"closed" | "menu" | "confirm">("closed");
  const [deleting, setDeleting] = useState(false);
  const a = m.attachment;
  const failed = m.delivery?.state === "failed";
  const progress = m.delivery?.state === "sending" ? m.delivery.progress : undefined;
  const canDelete = mine && !m.delivery && Boolean(onDelete);
  const canCopy = Boolean(m.body);
  const hasActions = Boolean(onReply) || canCopy || canDelete;
  const press = useLongPress(hasActions ? () => setSheet("menu") : undefined);
  const swipe = useSwipeToReply(onReply);
  const closeSheet = () => { if (!deleting) setSheet("closed"); };

  async function remove() {
    setDeleting(true);
    try {
      await onDelete?.(m.id);
    } finally {
      setDeleting(false);
      setSheet("closed");
    }
  }

  async function copy() {
    setSheet("closed");
    if (await copyText(m.body ?? "")) toast({ tone: "success", title: t("chat.copied") });
  }

  const hoverButton = "hidden size-8 shrink-0 items-center justify-center rounded-full text-ink-subtle opacity-0 transition-opacity duration-75 focus-visible:opacity-100 group-hover/msg:opacity-100 [@media(hover:hover)]:flex";
  const sheetRow = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition-colors";

  return (
    <li id={`msg-${m.id}`} {...swipe.handlers} className={cn("relative flex touch-pan-y flex-col", mine ? "items-end" : "items-start")}>
      {onReply && (
        <span ref={swipe.icon} aria-hidden className="pointer-events-none absolute left-0 top-0 flex size-7 items-center justify-center rounded-full bg-sunken text-ink-muted opacity-0">
          <Reply className="size-4" />
        </span>
      )}
      <div className={cn("group/msg flex w-full items-center gap-1", mine ? "flex-row-reverse" : "flex-row")}>
      <div
        ref={swipe.bubble}
        data-bubble
        {...press}
        className={cn("relative will-change-[translate] transition-transform", sheet === "menu" && "scale-[0.97]", hasActions && "select-none [-webkit-touch-callout:none] [-webkit-user-select:none]", "max-w-[85%] overflow-hidden rounded-2xl text-sm shadow-xs sm:max-w-[75%] lg:max-w-[65%] xl:max-w-[560px]", a && a.kind !== "location" && "w-60 sm:w-72", mine ? "rounded-br-md bg-brand text-white" : "rounded-bl-md border border-line bg-surface text-ink")}>
        {quote && (
          <button
            type="button"
            onClick={quote.id ? () => onJumpTo?.(quote.id!) : undefined}
            disabled={!quote.id}
            className={cn(
              "mx-2 mt-2 block w-[calc(100%-1rem)] rounded-lg border-l-[3px] px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-default",
              mine ? "border-white/70 bg-white/15 enabled:hover:bg-white/25" : "border-brand bg-sunken enabled:hover:bg-line/70",
            )}
          >
            {quote.author && <span className={cn("block font-semibold", mine ? "text-white" : "text-brand")}>{quote.author}</span>}
            <span className={cn("line-clamp-2 break-words", mine ? "text-white/85" : "text-ink-muted", !quote.id && "italic")}>{quote.text}</span>
          </button>
        )}
        {(a?.kind === "image" || a?.kind === "video") && !a.url && <Skeleton className="aspect-[4/3] w-full rounded-none" />}
        {a?.kind === "voice" && <VoicePlayer load={() => loadVoice(m)} durationMs={a.durationMs} inverted={mine} className="px-3 pt-2.5" />}
        {a?.kind === "image" && a.url && (
          <a href={a.url} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={a.url} alt={a.name ?? "Photo"} className="aspect-[4/3] w-full object-cover" />
          </a>
        )}
        {a?.kind === "video" && a.url && <video src={a.url} controls playsInline preload="metadata" className="aspect-video w-full bg-black" />}
        {a?.kind === "location" && (
          <a href={`https://www.google.com/maps?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer" className={cn("flex items-center gap-3 p-3", mine ? "hover:bg-white/10" : "hover:bg-sunken")}>
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-[10px]", mine ? "bg-white/15" : "bg-mint-soft text-brand")}>
              <MapPin className="size-5" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium">{a.label ?? `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`}</span>
              <span className={cn("block text-2xs", mine ? "text-white/80" : "text-brand")}>{t("chat.openMap")} ↗</span>
            </span>
          </a>
        )}
        {m.body && <p className="whitespace-pre-wrap break-words px-3 pt-2">{m.body}</p>}
        <p className={cn("flex items-center justify-end gap-1 px-3 pb-1.5 pt-0.5 text-[10px]", mine ? "text-white/75" : "text-ink-subtle", !m.body && a?.kind !== "location" && "pt-1.5")}>
          {progress !== undefined && <span className="tabular">{Math.round(progress * 100)}%</span>}
          {formatTime(m.sentAt, locale)}
          {mine && (m.delivery ? <Clock className="size-3" aria-label={failed ? t("chat.notSent") : t("chat.sending")} /> : m.readAt ? <CheckCheck className="size-3" aria-label="Read" /> : <Check className="size-3" aria-label="Sent" />)}
        </p>
        {progress !== undefined && <span aria-hidden className="block h-0.5 bg-mint transition-[width]" style={{ width: `${progress * 100}%` }} />}
      </div>
      {/* Mouse users: reply, copy (text messages) and delete (own messages) beside the bubble on hover or keyboard focus. Touch users long-press instead. */}
      {onReply && (
        <button
          type="button"
          onClick={onReply}
          aria-label={t("chat.reply")}
          title={t("chat.reply")}
          className={cn(hoverButton, "hover:bg-sunken hover:text-ink")}
        >
          <Reply className="size-4" />
        </button>
      )}
      {canCopy && (
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={t("chat.copy")}
          title={t("chat.copy")}
          className={cn(hoverButton, "hover:bg-sunken hover:text-ink")}
        >
          <Copy className="size-4" />
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          onClick={() => setSheet("confirm")}
          aria-label={t("chat.discard")}
          title={t("chat.discard")}
          className={cn(hoverButton, "hover:bg-danger-soft hover:text-danger")}
        >
          <Trash2 className="size-4" />
        </button>
      )}
      </div>
      {seenBy && m.readAt && (
        <span
          title={`${t("chat.seen")} · ${formatTime(m.readAt, locale)}`}
          className="mt-1 mr-0.5 flex animate-pop-in items-center motion-reduce:animate-none"
        >
          <span className="sr-only">{`${t("chat.seen")} ${formatTime(m.readAt, locale)}`}</span>
          <Avatar name={seenBy.name} src={seenBy.avatarUrl} size="2xs" className="ring-2 ring-bg rounded-full" />
        </span>
      )}
      {hasActions && (
        <Modal
          open={sheet !== "closed"}
          onClose={closeSheet}
          title={sheet === "confirm" ? t("chat.deleteTitle") : t("chat.actions")}
          description={sheet === "confirm" ? t("chat.deleteHint") : undefined}
          size="sm"
          footer={sheet === "confirm" && (
            <>
              <Button variant="ghost" onClick={closeSheet} disabled={deleting}>{t("action.cancel")}</Button>
              <Button variant="danger" onClick={() => void remove()} loading={deleting}>{t("chat.deleteForEveryone")}</Button>
            </>
          )}
        >
          {sheet === "menu" && (
            <div className="-mx-2 flex flex-col gap-0.5 pb-[env(safe-area-inset-bottom)]">
              {onReply && (
                <button type="button" onClick={() => { setSheet("closed"); onReply(); }} className={cn(sheetRow, "text-ink hover:bg-sunken active:bg-sunken")}>
                  <Reply className="size-5 text-ink-muted" aria-hidden />
                  {t("chat.reply")}
                </button>
              )}
              {canCopy && (
                <button type="button" onClick={() => void copy()} className={cn(sheetRow, "text-ink hover:bg-sunken active:bg-sunken")}>
                  <Copy className="size-5 text-ink-muted" aria-hidden />
                  {t("chat.copy")}
                </button>
              )}
              {canDelete && (
                <button type="button" onClick={() => setSheet("confirm")} className={cn(sheetRow, "text-danger hover:bg-danger-soft active:bg-danger-soft")}>
                  <Trash2 className="size-5" aria-hidden />
                  {t("chat.discard")}
                </button>
              )}
            </div>
          )}
        </Modal>
      )}
      {failed && (
        <p role="alert" className="mt-1 flex items-center gap-2 text-2xs text-danger">
          {t("chat.notSent")}
          <button type="button" onClick={() => onRetry(m.id)} className="font-semibold underline">{t("chat.retry")}</button>
          <button type="button" onClick={() => onDiscard(m.id)} className="font-semibold underline">{t("chat.discard")}</button>
        </p>
      )}
    </li>
  );
}

/** Holding the mic at least this long sends on release; shorter is a tap. */
const HOLD_MS = 350;
/** Dragging this far left while holding cancels the recording. */
const CANCEL_PX = 120;
/** Dragging this far up while holding locks the recording (hands-free). */
const LOCK_PX = 80;

function Composer({ onSend, voiceDisabled, onTyping, reply, onCancelReply }: {
  onSend: (m: OutgoingMessage) => void;
  voiceDisabled?: boolean;
  onTyping?: (kind: TypingKind | null) => void;
  /** The message being answered, shown above the input. */
  reply?: { id: string; author: string; text: string } | null;
  onCancelReply?: () => void;
}) {
  const { t } = useLocale();
  const toast = useToast();
  const [text, setText] = useState("");
  const [locating, setLocating] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const recorder = useVoiceRecorder(
    (message) => toast({ tone: "error", title: "Can't record", description: message }),
    (blob, durationMs) => {
      playUiSound("voice-sent");
      onSend({ kind: "voice", blob, durationMs });
    },
  );
  const { pause } = recorder;

  // Tell the other person we're recording; a typed draft is reported from onChange.
  const recordingVoice = recorder.state === "recording" || recorder.state === "requesting";
  const onTypingRef = useRef(onTyping);
  useEffect(() => { onTypingRef.current = onTyping; }, [onTyping]);
  useEffect(() => {
    onTypingRef.current?.(recordingVoice ? "voice" : null);
  }, [recordingVoice]);
  /** True while the mic is held down (not yet released, cancelled or locked). */
  const [holding, setHolding] = useState(false);
  /** The recorder bar: the drag is written to its CSS variables, not React state. */
  const gestureRef = useRef<HTMLDivElement>(null);

  /**
   * Hold the mic to record, release to send. A quick tap (or a release while the
   * browser is still asking for the microphone) keeps recording until Send is tapped.
   * Sliding left past CANCEL_PX, or releasing over the trash button, cancels instead.
   * Sliding up past LOCK_PX locks it: recording goes on until Send or trash is tapped.
   */
  function holdToRecord(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    const pressedAt = performance.now();
    const startX = e.clientX;
    const startY = e.clientY;
    playUiSound("record-start");
    /** The drag follows one direction, picked from the first few pixels, so it never wobbles. */
    let axis: "x" | "y" | null = null;
    let pos = { x: 0, y: 0 };
    let frame = 0;
    const paint = () => {
      frame = 0;
      const el = gestureRef.current;
      if (!el) return;
      el.style.setProperty("--x", `${pos.x}px`);
      el.style.setProperty("--y", `${pos.y}px`);
      el.style.setProperty("--cancel", String(Math.min(1, -pos.x / CANCEL_PX)));
      el.style.setProperty("--lock", String(Math.min(1, -pos.y / LOCK_PX)));
    };
    recorder.start();
    setHolding(true);
    const done = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      cancelAnimationFrame(frame);
      for (const v of ["--x", "--y", "--cancel", "--lock"]) gestureRef.current?.style.removeProperty(v);
      setHolding(false);
    };
    const move = (ev: PointerEvent) => {
      const dx = Math.min(0, ev.clientX - startX);
      const dy = Math.min(0, ev.clientY - startY);
      if (!axis && Math.hypot(dx, dy) > 8) axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (axis === "x" && dx <= -CANCEL_PX) {
        done();
        recorder.reset();
        playUiSound("record-cancel");
        navigator.vibrate?.(30);
        return;
      }
      if (axis === "y" && dy <= -LOCK_PX) {
        done();
        navigator.vibrate?.(20);
        return;
      }
      pos = axis === "x" ? { x: dx, y: 0 } : axis === "y" ? { x: 0, y: dy } : { x: 0, y: 0 };
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const release = (ev: PointerEvent) => {
      done();
      const over = document.elementFromPoint(ev.clientX, ev.clientY);
      if (over?.closest("[data-voice-cancel]")) recorder.reset();
      else if (ev.type === "pointerup" && performance.now() - pressedAt >= HOLD_MS) recorder.stop();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
  }

  // A call needs the microphone: hold the recording, keep what was said.
  useEffect(() => {
    if (voiceDisabled) pause();
  }, [voiceDisabled, pause]);

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    onSend({ kind: "text", body });
    onTyping?.(null);
    setText("");
    inputRef.current?.focus();
  }

  // Choosing a message to reply to puts the cursor in the box.
  const replyId = reply?.id;
  useEffect(() => {
    if (replyId) inputRef.current?.focus();
  }, [replyId]);

  const replyBar = reply && (
    <div className="flex shrink-0 animate-fade-in items-center gap-2.5 border-t border-line bg-surface px-3 pt-2 motion-reduce:animate-none sm:px-4">
      <Reply className="size-4 shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1 border-l-[3px] border-brand pl-2">
        <p className="text-2xs font-semibold text-brand">{t("chat.replyingTo")} {reply.author}</p>
        <p className="truncate text-xs text-ink-muted">{reply.text}</p>
      </div>
      <IconButton size="sm" label={t("chat.cancelReply")} icon={<X />} onClick={onCancelReply} />
    </div>
  );

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape" && reply) {
      e.preventDefault();
      onCancelReply?.();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  function onFiles(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      const kind = file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : null;
      if (!kind) {
        toast({ tone: "error", title: "Unsupported file", description: "Send a photo or a video." });
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast({ tone: "error", title: "File too large", description: "Photos and videos must be 25 MB or smaller." });
        continue;
      }
      onSend({ kind, file });
    }
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
    if (videoRef.current) videoRef.current.value = "";
  }

  function shareLocation() {
    if (!("geolocation" in navigator)) {
      toast({ tone: "error", title: "Location unavailable", description: "This browser can't share location." });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onSend({ kind: "location", lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        setLocating(false);
        toast({ tone: "error", title: "Couldn't get your location", description: err.code === err.PERMISSION_DENIED ? "Allow location access in your browser settings." : "Try again in a moment." });
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  // Close the attach menu on an outside tap or Escape.
  useEffect(() => {
    if (!attachOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!attachMenuRef.current?.contains(e.target as Node)) setAttachOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setAttachOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [attachOpen]);

  function pick(ref: { current: HTMLInputElement | null }) {
    setAttachOpen(false);
    ref.current?.click();
  }

  if (recorder.state !== "idle") {
    return <>{replyBar}<VoiceRecorderBar recorder={recorder} holding={holding} gestureRef={gestureRef} resumeDisabled={voiceDisabled} onSend={(blob, durationMs) => onSend({ kind: "voice", blob, durationMs })} /></>;
  }

  return (
    <>
    {replyBar}
    <form onSubmit={submit} className="flex shrink-0 animate-fade-in items-end motion-reduce:animate-none gap-1 border-t border-line bg-surface p-2 sm:gap-2 sm:px-4 sm:py-3">
      <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
      {/* capture opens the device camera directly on phones/tablets; desktop browsers ignore it, so the button is hidden there. */}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFiles(e.target.files)} />
      <input ref={videoRef} type="file" accept="video/*" capture="environment" hidden onChange={(e) => onFiles(e.target.files)} />
      <div ref={attachMenuRef} className="relative">
        <IconButton
          label={t("chat.more")}
          icon={locating ? <Loader2 className="animate-spin" /> : <Plus className={cn("transition-transform motion-reduce:transition-none", attachOpen && "rotate-45")} />}
          disabled={locating}
          aria-haspopup="menu"
          aria-expanded={attachOpen}
          onClick={() => setAttachOpen((o) => !o)}
        />
        {attachOpen && (
          <div role="menu" className="absolute bottom-full left-0 z-20 mb-2 flex min-w-52 animate-fade-in flex-col rounded-xl border border-line bg-surface p-1 shadow-float motion-reduce:animate-none">
            <AttachItem icon={<Paperclip />} label={t("chat.attach")} onClick={() => pick(fileRef)} />
            <AttachItem icon={<Camera />} label={t("chat.camera")} onClick={() => pick(cameraRef)} className="pointer-fine:hidden" />
            <AttachItem icon={<Video />} label={t("chat.recordVideo")} onClick={() => pick(videoRef)} className="pointer-fine:hidden" />
            <AttachItem icon={<MapPin />} label={t("chat.location")} onClick={() => { setAttachOpen(false); shareLocation(); }} />
          </div>
        )}
      </div>
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t("chat.placeholder")}</span>
        <textarea
          ref={inputRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onTyping?.(e.target.value.trim() ? "text" : null);
          }}
          onBlur={() => onTyping?.(null)}
          onKeyDown={onKeyDown}
          placeholder={t("chat.placeholder")}
          className="block max-h-32 min-h-10 w-full resize-none rounded-[10px] border border-line bg-bg px-3 py-2 text-sm outline-none [field-sizing:content] placeholder:text-ink-subtle focus:border-brand focus:bg-surface"
        />
      </label>
      {text.trim() ? (
        <IconButton key="send" type="submit" label={t("chat.send")} icon={<SendHorizontal />} variant="solid" />
      ) : (
        <IconButton
          key="mic"
          label={t("voice.record")}
          icon={<Mic />}
          variant="solid"
          className="touch-none select-none"
          onPointerDown={holdToRecord}
          onClick={(e) => { if (e.detail === 0) { playUiSound("record-start"); recorder.start(); } /* keyboard */ }}
          onContextMenu={(e) => e.preventDefault()}
          disabled={voiceDisabled}
        />
      )}
    </form>
    </>
  );
}

function AttachItem({ icon, label, onClick, className }: { icon: ReactNode; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-ink transition-colors hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none [&_svg]:size-[18px] [&_svg]:text-ink-muted", className)}>
      {icon}
      {label}
    </button>
  );
}

/* ---------- helpers ---------- */

function lastTime(c: Conversation) {
  const last = c.messages.at(-1);
  return last ? new Date(last.sentAt).getTime() : 0;
}

function preview(m: ChatMessage) {
  if (m.body) return m.body;
  switch (m.attachment?.kind) {
    case "image": return "📷 Photo";
    case "video": return "🎬 Video";
    case "voice": return "🎤 Voice message";
    case "location": return "📍 Location";
    default: return "";
  }
}

/** FixNear operates in Cambodia: format in Phnom Penh time so server and browser render the same text. */
const TZ = "Asia/Phnom_Penh";
const intl = (locale: string) => (locale === "km" ? "km-KH" : "en-GB");
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

function formatTime(iso: string, locale: string) {
  return new Date(iso).toLocaleTimeString(intl(locale), { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

function dayLabel(iso: string, locale: string, today: string, yesterday: string) {
  const d = new Date(iso);
  const now = Date.now();
  if (dayKey(d) === dayKey(new Date(now))) return today;
  if (dayKey(d) === dayKey(new Date(now - 86_400_000))) return yesterday;
  return d.toLocaleDateString(intl(locale), { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

function shortTime(iso: string, locale: string) {
  const d = new Date(iso);
  return dayKey(d) === dayKey(new Date()) ? formatTime(iso, locale) : d.toLocaleDateString(intl(locale), { day: "numeric", month: "short", timeZone: TZ });
}
