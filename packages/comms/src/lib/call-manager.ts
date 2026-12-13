import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallStatus, CallType } from "@fixnear/core";
import type { TranslationKey } from "@fixnear/ui/i18n";
import { callHeartbeat, getIceServers, hangupOnUnload, startCall, updateCall, type CallAction } from "../services/calls";
import type { CallRow } from "../types";
import { CallPeer, type PeerMedia } from "./call-peer";
import { listCameras, openCallMedia, openCamera, stopStream, type CameraChoice } from "./media";

export type CallPhase = "idle" | "incoming" | "calling" | "ringing" | "connecting" | "connected" | "reconnecting" | "ended";

export type CallState = {
  phase: CallPhase;
  type: CallType;
  peer: { name: string; avatarUrl?: string };
  /** The receiver pressed Accept and devices are starting. */
  accepting: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  micOn: boolean;
  cameraOn: boolean;
  cameraBusy: boolean;
  /** Show the local preview as a mirror (front and desktop cameras). */
  mirrored: boolean;
  canSwitchCamera: boolean;
  peerMedia: PeerMedia;
  connectedAt: number | null;
  /** Why the call ended. */
  outcome: TranslationKey | null;
  /** Device or permission problem to show on the call screen. */
  notice: string | null;
};

const IDLE: CallState = {
  phase: "idle", type: "voice", peer: { name: "" }, accepting: false, localStream: null, remoteStream: null, micOn: true, cameraOn: false, cameraBusy: false,
  mirrored: true, canSwitchCamera: false, peerMedia: { mic: true, camera: false }, connectedAt: null, outcome: null, notice: null,
};

const RING_MS = 45_000;
const CONNECT_MS = 30_000;
const RECONNECT_MS = 20_000;
const SYNC_MS = 5_000;
const ENDED_MS = 2_000;

/** Status only moves forward, so a late event or reply can't undo a newer one. */
const rank = (s: CallStatus) => (s === "initiated" ? 0 : s === "ringing" ? 1 : s === "accepted" ? 2 : 3);

const START_ERRORS: Record<string, string> = {
  peer_unavailable: "This technician hasn't activated in-app calls yet. Send a message instead.",
  already_in_call: "You're already on a call, maybe on another tab or device.",
  too_many_calls: "Too many calls in a short time. Wait a minute and try again.",
};

/**
 * The one call this tab can be in. Lives outside React so its timers and
 * async steps never see stale state; React reads it with useSyncExternalStore.
 *
 * `session` changes whenever a call starts or finishes. Async steps compare it
 * after each await and clean up after themselves if the call is gone.
 */
export class CallManager {
  private state = IDLE;
  private listeners = new Set<() => void>();
  private session = 0;
  private call: CallRow | null = null;
  private connection: CallPeer | null = null;
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly supabase: SupabaseClient,
    private readonly userId: string,
    private readonly getAccessToken: () => string | undefined,
    private readonly onError: (message: string) => void,
    /** A call just finished: refresh badges and look for another incoming call. */
    private readonly onIdle: () => void,
  ) {
    window.addEventListener("pagehide", this.onPageHide);
  }

  getState = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  dispose() {
    window.removeEventListener("pagehide", this.onPageHide);
    if (this.ownsCall()) this.report("hangup");
    this.release();
    this.set(IDLE);
  }

  // ---------- Actions ----------

  async start(conversationId: string, peer: CallState["peer"], type: CallType) {
    if (this.state.phase !== "idle" && this.state.phase !== "ended") return;
    const session = this.begin({ phase: "calling", type, peer });
    if (!(await this.openMedia(session, type))) return;
    try {
      const call = await startCall(this.supabase, conversationId, type);
      if (session !== this.session) {
        // Hung up while the call was being created.
        if (rank(call.status) < 3) void updateCall(this.supabase, call.id, "hangup").catch(() => {});
        return;
      }
      if (call.status === "missed") return this.finish("call.busy");
      this.call = call;
      this.watch();
      await this.connect(session, "caller");
    } catch (e) {
      if (session === this.session) this.abort(START_ERRORS[(e as Error).message] ?? "The call couldn't be started. Check your connection.");
    }
  }

  async accept() {
    if (this.state.phase !== "incoming" || this.state.accepting || !this.call) return;
    const { session, call } = this;
    this.set({ accepting: true, notice: null });
    if (!(await this.openMedia(session, call.call_type))) return;
    try {
      const accepted = await updateCall(this.supabase, call.id, "accept");
      if (session !== this.session) {
        void updateCall(this.supabase, call.id, "hangup").catch(() => {});
        return;
      }
      this.call = accepted;
      this.clear("ring");
      this.set({ phase: "connecting", accepting: false });
      this.later("connect", CONNECT_MS, () => this.fail());
      await this.connect(session, "receiver");
    } catch (e) {
      if (session !== this.session) return;
      if ((e as Error).message === "call_not_available") return this.finish("call.elsewhere");
      stopStream(this.state.localStream);
      this.set({ accepting: false, localStream: null, notice: "Couldn't answer. Check your connection and try again." });
    }
  }

  hangup = () => {
    if (this.state.phase === "idle" || this.state.phase === "ended") return;
    const declined = this.state.phase === "incoming";
    if (this.call) this.report("hangup");
    if (declined) this.reset();
    else this.finish("call.ended");
  };

  toggleMic = () => {
    const micOn = !this.state.micOn;
    this.state.localStream?.getAudioTracks().forEach((t) => { t.enabled = micOn; });
    this.set({ micOn });
    this.shareMedia();
  };

  /** Off really stops the camera, so its light goes out. */
  toggleCamera = async () => {
    if (!this.state.cameraOn) return this.useCamera({ facingMode: this.state.mirrored ? "user" : "environment" });
    this.dropCamera();
    this.shareMedia();
    await this.connection?.replaceVideo(null);
  };

  /** Phones flip front/back; computers cycle through the connected cameras. */
  switchCamera = async () => {
    const settings = this.state.localStream?.getVideoTracks()[0]?.getSettings();
    if (!settings) return;
    if (settings.facingMode === "user" || settings.facingMode === "environment") {
      return this.useCamera({ facingMode: settings.facingMode === "user" ? "environment" : "user" });
    }
    const session = this.session;
    const cameras = await listCameras();
    const next = cameras[(cameras.findIndex((c) => c.deviceId === settings.deviceId) + 1) % cameras.length];
    if (next && session === this.session) await this.useCamera({ deviceId: next.deviceId });
  };

  // ---------- Events from the database ----------

  receive(call: CallRow) {
    if (call.id === this.call?.id) return this.sync(call);
    const free = this.state.phase === "idle" || this.state.phase === "ended";
    if (!free || call.receiver_id !== this.userId || rank(call.status) > 1) return;
    this.begin({ phase: "incoming", type: call.call_type, peer: { name: call.caller.name, avatarUrl: call.caller.avatar_url ?? undefined } });
    this.call = call;
    this.watch();
    this.report("ring");
  }

  private sync(call: CallRow) {
    if (!this.call || call.id !== this.call.id || rank(call.status) <= rank(this.call.status)) return;
    const { phase, accepting } = this.state;
    const incoming = phase === "incoming";
    // While accepting, "accepted" is our own doing; accept() takes it from there.
    if (call.status === "accepted" && incoming && accepting) return;
    this.call = call;

    switch (call.status) {
      case "ringing":
        if (phase === "calling") this.set({ phase: "ringing" });
        return;
      case "accepted":
        if (incoming) return this.finish("call.elsewhere");
        this.clear("ring");
        if (phase === "calling" || phase === "ringing") {
          this.set({ phase: "connecting" });
          this.later("connect", CONNECT_MS, () => this.fail());
        }
        return;
      case "rejected": return incoming ? this.reset() : this.finish("call.rejected");
      case "missed": return incoming ? this.reset() : this.finish("call.noAnswer");
      case "cancelled": return incoming ? this.reset() : this.finish("call.cancelled");
      case "failed": return this.finish("call.failed");
      case "ended": return this.finish("call.ended");
    }
  }

  // ---------- Connection ----------

  private async connect(session: number, role: "caller" | "receiver") {
    const iceServers = await getIceServers();
    const { call } = this;
    const stream = this.state.localStream;
    if (session !== this.session || !call || !stream) return;
    this.connection = new CallPeer({
      supabase: this.supabase, callId: call.id, callType: call.call_type, role, stream, iceServers,
      media: { mic: this.state.micOn, camera: this.state.cameraOn },
      onConnectionState: (s) => this.onConnectionState(s),
      onRemoteStream: (remoteStream) => this.set({ remoteStream }),
      onPeerMedia: (peerMedia) => this.set({ peerMedia }),
    });
  }

  private onConnectionState(state: RTCPeerConnectionState) {
    if (state === "connected") {
      this.clear("ring");
      this.clear("connect");
      this.clear("reconnect");
      this.set({ phase: "connected", connectedAt: this.state.connectedAt ?? Date.now() });
    } else if ((state === "disconnected" || state === "failed") && this.state.connectedAt && this.state.phase === "connected") {
      // CallPeer is already retrying; give it a while before hanging up.
      this.set({ phase: "reconnecting" });
      this.later("reconnect", RECONNECT_MS, () => {
        this.report("hangup");
        this.finish("call.ended");
      });
    }
  }

  private fail() {
    this.report("fail");
    this.finish("call.failed");
  }

  /** Ring timeout, plus a regular check in case a Realtime event was missed. */
  private watch() {
    const age = this.call ? Date.now() - new Date(this.call.started_at).getTime() : 0;
    // Clocks differ between devices, so keep the wait within sensible bounds.
    this.later("ring", Math.min(RING_MS, Math.max(5_000, RING_MS - age)), () => {
      const incoming = this.state.phase === "incoming";
      this.report("timeout");
      if (incoming) this.reset();
      else this.finish("call.noAnswer");
    });
    const check = async () => {
      const { session, call } = this;
      if (!call) return;
      const latest = await callHeartbeat(this.supabase, call.id).catch(() => null);
      if (session !== this.session) return;
      if (latest) this.sync(latest);
      if (session === this.session) this.later("sync", SYNC_MS, check);
    };
    this.later("sync", SYNC_MS, check);
  }

  // ---------- Devices ----------

  private async openMedia(session: number, type: CallType) {
    try {
      const { stream, cameraError } = await openCallMedia(type);
      if (session !== this.session) {
        stopStream(stream);
        return false;
      }
      stream.getAudioTracks().forEach((t) => {
        t.onended = () => this.set({ notice: "Your microphone was disconnected." });
      });
      const camera = stream.getVideoTracks()[0];
      this.set({ localStream: stream, cameraOn: Boolean(camera), notice: cameraError ?? null });
      if (camera) this.watchCamera(camera);
      return true;
    } catch (e) {
      if (session !== this.session) return false;
      const message = (e as Error).message;
      // An incoming call keeps ringing, so the person can allow the microphone and retry.
      if (this.state.phase === "incoming") this.set({ accepting: false, notice: message });
      else this.abort(message);
      return false;
    }
  }

  private async useCamera(choice: CameraChoice) {
    const { session } = this;
    const stream = this.state.localStream;
    if (!stream || this.state.cameraBusy) return;
    this.set({ cameraBusy: true });
    this.dropCamera(); // phones can't open two cameras at once
    try {
      const track = await openCamera(choice);
      if (session !== this.session) return track.stop();
      stream.addTrack(track);
      await this.connection?.replaceVideo(track);
      this.set({ cameraOn: true, notice: null });
      this.watchCamera(track);
    } catch (e) {
      if (session === this.session) this.set({ notice: (e as Error).message });
    } finally {
      if (session === this.session) {
        this.set({ cameraBusy: false });
        this.shareMedia();
      }
    }
  }

  private watchCamera(track: MediaStreamTrack) {
    this.set({ mirrored: track.getSettings().facingMode !== "environment" });
    track.onended = () => {
      this.dropCamera();
      this.shareMedia();
      this.set({ notice: "Your camera was disconnected." });
    };
    const { session } = this;
    void listCameras().then((cameras) => {
      if (session === this.session) this.set({ canSwitchCamera: cameras.length > 1 });
    }).catch(() => {});
  }

  private dropCamera() {
    const stream = this.state.localStream;
    stream?.getVideoTracks().forEach((t) => {
      t.onended = null;
      t.stop();
      stream.removeTrack(t);
    });
    this.set({ cameraOn: false });
  }

  private shareMedia() {
    this.connection?.setMedia({ mic: this.state.micOn, camera: this.state.cameraOn });
  }

  // ---------- Lifecycle ----------

  private set(patch: Partial<CallState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private begin(patch: Partial<CallState>) {
    this.release();
    this.set({ ...IDLE, ...patch });
    return this.session;
  }

  /** Stops timers, devices and the connection. */
  private release() {
    this.session++;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.connection?.close();
    this.connection = null;
    this.call = null;
    this.state.localStream?.getTracks().forEach((t) => { t.onended = null; });
    stopStream(this.state.localStream);
  }

  private finish(outcome: TranslationKey) {
    this.release();
    this.set({ phase: "ended", outcome, accepting: false, localStream: null, remoteStream: null, cameraOn: false });
    this.later("ended", ENDED_MS, () => this.reset());
  }

  private reset() {
    this.release();
    this.set(IDLE);
    this.onIdle();
  }

  private abort(message: string) {
    if (this.call) this.report("fail");
    this.reset();
    this.onError(message);
  }

  private report(action: CallAction) {
    const { call } = this;
    if (call) void updateCall(this.supabase, call.id, action).catch((e) => console.warn(`[comms] ${action}`, e));
  }

  /** True once this tab placed or answered the call (not while it only rings here). */
  private ownsCall() {
    return this.call !== null && this.state.phase !== "incoming";
  }

  private onPageHide = () => {
    const token = this.getAccessToken();
    if (!this.ownsCall() || !token) return;
    hangupOnUnload(this.call!.id, token);
    this.reset();
  };

  private later(name: string, ms: number, job: () => void) {
    this.clear(name);
    this.timers.set(name, setTimeout(job, ms));
  }

  private clear(name: string) {
    clearTimeout(this.timers.get(name));
    this.timers.delete(name);
  }
}
