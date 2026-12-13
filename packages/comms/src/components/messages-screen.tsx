"use client";

import { useState } from "react";
import { History, Phone, Video } from "lucide-react";
import type { CallType, Conversation } from "@fixnear/core";
import { Drawer, ErrorState, IconButton, Messenger, Skeleton, cn, useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useInCall } from "../hooks/use-call-state";
import { useChat } from "../hooks/use-chat";
import { useTyping } from "../hooks/use-typing";
import { usePresence } from "../hooks/use-presence";
import { useComms } from "../provider";
import { CallHistory } from "./call-history";
import { SignIn } from "./sign-in";

const PANEL = "flex h-full flex-col overflow-y-auto bg-surface md:rounded-2xl md:border md:border-line";

type Props = {
  /** Technician to open a chat with (customer app, `?with=`). */
  openTechnicianId?: string;
  profileBasePath?: string;
  /** Shown above the sign-in form. */
  signInHint: string;
};

/** Messages, voice messages, calls and call history, behind sign-in. */
export function MessagesScreen({ signInHint, ...props }: Props) {
  const { userId } = useComms();
  if (userId === undefined) return <Loading />;
  if (userId === null) return <div className={PANEL}><SignIn hint={signInHint} /></div>;
  return <SignedIn key={`${userId}:${props.openTechnicianId ?? ""}`} userId={userId} {...props} />;
}

/** Placeholder while the screen or its route loads. */
export function Loading() {
  return (
    <div className={cn(PANEL, "gap-3 p-4")} aria-busy="true">
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full md:w-80" />)}
    </div>
  );
}

function SignedIn({ userId, openTechnicianId, profileBasePath }: Omit<Props, "signInHint"> & { userId: string }) {
  const { t } = useLocale();
  const { calls, missed } = useComms();
  const toast = useToast();
  const chat = useChat(userId, openTechnicianId);
  const typing = useTyping(userId, chat.conversations, chat.visibleId);
  const inCall = useInCall(calls);
  const [historyOpen, setHistoryOpen] = useState(false);

  if (chat.error && !chat.conversations) {
    return <div className={PANEL}><ErrorState className="flex-1" title="Couldn't load messages" description={chat.error} onRetry={chat.reload} /></div>;
  }
  if (!chat.conversations) return <Loading />;

  const call = (c: Conversation, type: CallType) => {
    if (!c.participant.userId) {
      toast({ tone: "info", title: "Can't call yet", description: `${c.participant.name} hasn't activated in-app calls. Send a message instead.` });
      return;
    }
    void calls?.start(c.id, { name: c.participant.name, avatarUrl: c.participant.avatarUrl }, type);
  };

  return (
    <>
      <Messenger
        conversations={chat.conversations}
        selfId={userId}
        initialConversationId={chat.openId}
        profileBasePath={profileBasePath}
        onSend={chat.send}
        onRetry={chat.retry}
        onDiscard={chat.discard}
        onDelete={chat.remove}
        onLoadOlder={chat.loadOlder}
        onVisibleThread={chat.setVisibleThread}
        loadVoice={chat.loadVoice}
        voiceDisabled={inCall}
        typing={typing.peers}
        onTyping={typing.notify}
        listActions={
          <>
            <span className="relative">
              <IconButton label={missed ? `${t("call.history")} (${t("call.missed")}: ${missed})` : t("call.history")} icon={<History />} onClick={() => setHistoryOpen(true)} />
              {missed > 0 && <span aria-hidden className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white">{missed}</span>}
            </span>
          </>
        }
        threadStatus={(c) => <OnlineStatus contactId={c.participant.userId} />}
        threadActions={(c) => (
          <>
            <IconButton label={t("call.voice")} icon={<Phone />} onClick={() => call(c, "voice")} disabled={inCall} />
            <IconButton label={t("call.video")} icon={<Video />} onClick={() => call(c, "video")} disabled={inCall} />
          </>
        )}
      />
      <Drawer open={historyOpen} onClose={() => setHistoryOpen(false)} title={t("call.history")} side="right">
        <CallHistory userId={userId} onClose={() => setHistoryOpen(false)} />
      </Drawer>
    </>
  );
}

function OnlineStatus({ contactId }: { contactId?: string }) {
  const { t } = useLocale();
  const online = usePresence(contactId);
  if (!contactId || online === undefined) return null;
  return <span className={cn("block text-2xs", online ? "font-medium text-brand" : "text-ink-subtle")}>{online ? t("call.online") : t("call.offline")}</span>;
}
