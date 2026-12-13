import type { RealtimeChannel, RealtimeChannelOptions, SupabaseClient } from "@supabase/supabase-js";

/**
 * Opens and closes run one after another per topic. Without this, a quick
 * unmount/remount (React Strict Mode, fast navigation) would reuse a channel
 * that is still closing.
 */
const queues = new Map<string, Promise<unknown>>();
function enqueue(topic: string, job: () => Promise<unknown>) {
  const next = (queues.get(topic) ?? Promise.resolve()).then(job).catch((e) => console.error(`[comms] ${topic}`, e));
  queues.set(topic, next);
}

/** Joins a private Realtime channel. Returns a function that leaves it. */
export function openPrivateChannel(
  supabase: SupabaseClient,
  topic: string,
  config: Omit<NonNullable<RealtimeChannelOptions["config"]>, "private">,
  setup: (channel: RealtimeChannel) => void,
  onSubscribed?: (channel: RealtimeChannel) => void,
) {
  let channel: RealtimeChannel | undefined;
  let closed = false;
  enqueue(topic, async () => {
    if (closed) return;
    await supabase.realtime.setAuth();
    channel = supabase.channel(topic, { config: { ...config, private: true } });
    const opened = channel;
    setup(opened);
    opened.subscribe((status, error) => {
      if (closed) return;
      if (status === "SUBSCRIBED") onSubscribed?.(opened);
      else if (error) console.warn(`[comms] ${topic}: ${status}`, error.message);
    });
  });
  return () => {
    closed = true;
    enqueue(topic, async () => {
      if (channel) await supabase.removeChannel(channel);
    });
  };
}
