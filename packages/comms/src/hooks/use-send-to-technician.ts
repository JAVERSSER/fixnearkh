"use client";

import { useCallback } from "react";
import type { OutgoingMessage } from "@fixnear/core";
import { useComms } from "../provider";
import { deliverMessage, startConversation, validateOutgoing } from "../services/messages";

/**
 * Sends messages (text, photos, voice) to a technician's chat, opening the
 * conversation if needed. Used by the request form so photos and voice notes
 * reach the technician. Needs a signed-in customer: check `signedIn` first.
 */
export function useSendToTechnician() {
  const { supabase, userId } = useComms();

  const send = useCallback(
    async (technicianId: string, messages: OutgoingMessage[]) => {
      const conversationId = await startConversation(supabase, technicianId);
      for (const m of messages) {
        const invalid = validateOutgoing(m);
        if (invalid) throw new Error(invalid);
        await deliverMessage(supabase, crypto.randomUUID(), conversationId, m, () => {});
      }
    },
    [supabase],
  );

  return { signedIn: !!userId, loading: userId === undefined, send };
}
