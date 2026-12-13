"use client";

import { useRouter } from "next/navigation";
import type { CallType, Technician } from "@fixnear/core";
import { useToast } from "@fixnear/ui";
import { useComms } from "../provider";
import { startConversation } from "../services/messages";

/** Calls a technician from their card or profile. Signed-out visitors go to sign-in first. */
export function useCallTechnician() {
  const { supabase, userId, calls } = useComms();
  const router = useRouter();
  const toast = useToast();

  return async (technician: Pick<Technician, "id" | "name" | "photoUrl">, type: CallType) => {
    if (!userId || !calls) {
      toast({ tone: "info", title: "Sign in to call", description: `Then call ${technician.name} from the chat.` });
      router.push(`/messages?with=${encodeURIComponent(technician.id)}`);
      return;
    }
    try {
      const conversationId = await startConversation(supabase, technician.id);
      await calls.start(conversationId, { name: technician.name, avatarUrl: technician.photoUrl }, type);
    } catch (e) {
      toast({ tone: "error", title: "Call not connected", description: (e as Error).message });
    }
  };
}
