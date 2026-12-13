import { ChatMonitor } from "@/components/chat-monitor";
import { ModulePage } from "@/components/module-page";
import { listChatConversations } from "@/lib/chat-actions";
import { requirePermission } from "@/lib/data";

export const metadata = { title: "Chats" };

type Props = { searchParams: Promise<{ c?: string | string[] }> };

export default async function ChatsPage({ searchParams }: Props) {
  await requirePermission("chats.monitor");
  const c = (await searchParams).c;
  const result = await listChatConversations();
  const list = result.ok ? result.data : [];

  return (
    <ModulePage title="Chats" description="Every conversation between customers and technicians · read-only. Opening a chat is recorded in the audit log.">
      {result.ok ? (
        <ChatMonitor initial={list} initialId={Array.isArray(c) ? c[0] : c} />
      ) : (
        <p className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">{result.error}</p>
      )}
    </ModulePage>
  );
}
