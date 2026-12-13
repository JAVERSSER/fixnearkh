import { useSyncExternalStore } from "react";
import type { CallManager } from "../lib/call-manager";

const noop = () => () => {};

/** True while this tab is on a call, or placing or receiving one. */
export function useInCall(calls: CallManager | null) {
  return useSyncExternalStore(calls?.subscribe ?? noop, () => calls !== null && calls.getState().phase !== "idle", () => false);
}

export function useCallState(calls: CallManager) {
  return useSyncExternalStore(calls.subscribe, calls.getState, calls.getState);
}
