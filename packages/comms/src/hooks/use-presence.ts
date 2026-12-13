"use client";

import { useEffect, useState } from "react";
import { openPrivateChannel } from "../lib/channel";
import { useComms } from "../provider";

/** Whether a contact has the app open. undefined until known. */
export function usePresence(contactId: string | undefined) {
  const { supabase } = useComms();
  const [online, setOnline] = useState<boolean>();
  useEffect(() => {
    if (!contactId) return;
    const leave = openPrivateChannel(supabase, `presence:${contactId}`, {}, (channel) => {
      channel.on("presence", { event: "sync" }, () => setOnline(Object.keys(channel.presenceState()).length > 0));
    });
    return () => {
      leave();
      setOnline(undefined);
    };
  }, [supabase, contactId]);
  return online;
}
