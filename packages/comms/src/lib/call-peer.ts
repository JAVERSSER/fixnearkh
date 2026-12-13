import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { CallType } from "@fixnear/core";
import { openPrivateChannel } from "./channel";

export type PeerMedia = { mic: boolean; camera: boolean };

/** `n` numbers each offer, so late or repeated signals can be recognised. */
type Signal =
  | { type: "ready"; media: PeerMedia }
  | { type: "offer"; n: number; sdp: string; media: PeerMedia }
  | { type: "answer"; n: number; sdp: string }
  | { type: "ice"; n: number; candidates: RTCIceCandidateInit[] }
  | { type: "media"; media: PeerMedia };

type Options = {
  supabase: SupabaseClient;
  callId: string;
  callType: CallType;
  role: "caller" | "receiver";
  stream: MediaStream;
  media: PeerMedia;
  iceServers: RTCIceServer[];
  onConnectionState: (state: RTCPeerConnectionState) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onPeerMedia: (media: PeerMedia) => void;
};

const RESEND_MS = 1500;
const RESTART_MS = 4000;

/**
 * One RTCPeerConnection plus its signaling on the private `call:<id>` channel.
 *
 * Broadcasts can be lost, so nothing depends on a single one: the receiver
 * repeats "ready" until connected, the caller answers each with its current
 * offer, and the receiver answers a repeated offer with the same answer.
 * Only the caller makes offers, so the two sides can never collide.
 */
export class CallPeer {
  private readonly pc: RTCPeerConnection;
  private readonly remote = new MediaStream();
  private readonly leave: () => void;
  private readonly timer: ReturnType<typeof setInterval>;
  private channel?: RealtimeChannel;
  private media: PeerMedia;
  private closed = false;
  /** Number of the current offer (caller) or the last one applied (receiver). */
  private n = 0;
  private offerSentAt = 0;
  private answered = false;
  private waitingIce: { n: number; candidate: RTCIceCandidateInit }[] = [];
  private outgoingIce: RTCIceCandidateInit[] = [];
  private iceTimer?: ReturnType<typeof setTimeout>;
  /** Signals are handled strictly one at a time. */
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly options: Options) {
    this.media = options.media;
    this.pc = new RTCPeerConnection({ iceServers: options.iceServers });

    if (options.role === "caller") {
      // The video slot exists even without a camera, so one can be turned on later without renegotiating.
      const kinds = options.callType === "video" ? (["audio", "video"] as const) : (["audio"] as const);
      for (const kind of kinds) this.pc.addTransceiver(this.localTrack(kind) ?? kind, { direction: "sendrecv", streams: [options.stream] });
    }

    this.pc.ontrack = ({ track }) => {
      this.remote.addTrack(track);
      options.onRemoteStream(this.remote);
    };
    this.pc.onconnectionstatechange = () => {
      if (!this.closed) options.onConnectionState(this.pc.connectionState);
    };
    this.pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      this.outgoingIce.push(candidate.toJSON());
      this.iceTimer ??= setTimeout(() => this.flushIce(), 80);
    };

    this.leave = openPrivateChannel(
      options.supabase,
      `call:${options.callId}`,
      { broadcast: { self: false } },
      (channel) => {
        this.channel = channel;
        channel.on("broadcast", { event: "signal" }, ({ payload }) => this.enqueue(() => this.receive(payload as Signal)));
      },
      () => this.tick(),
    );
    this.timer = setInterval(() => this.tick(), RESEND_MS);
  }

  /** Swaps or removes the outgoing camera track without renegotiating. */
  async replaceVideo(track: MediaStreamTrack | null) {
    const video = this.pc.getTransceivers().find((t) => t.receiver.track.kind === "video");
    await video?.sender.replaceTrack(track);
  }

  setMedia(media: PeerMedia) {
    this.media = media;
    this.send({ type: "media", media });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.iceTimer);
    this.leave();
    this.pc.ontrack = this.pc.onicecandidate = this.pc.onconnectionstatechange = null;
    this.pc.close();
  }

  private localTrack(kind: string) {
    return this.options.stream.getTracks().find((t) => t.kind === kind) ?? null;
  }

  private enqueue(job: () => Promise<void>) {
    this.work = this.work.then(async () => {
      if (!this.closed) await job();
    }).catch((e) => {
      if (!this.closed) console.error("[comms] signaling", e);
    });
  }

  private send(signal: Signal) {
    if (this.closed || this.channel?.state !== "joined") return;
    void this.channel.send({ type: "broadcast", event: "signal", payload: signal });
  }

  private flushIce() {
    this.iceTimer = undefined;
    const candidates = this.outgoingIce.splice(0);
    if (candidates.length) this.send({ type: "ice", n: this.n, candidates });
  }

  /** Repeats "ready" until connected, and repairs a dropped connection. */
  private tick() {
    if (this.closed) return;
    const state = this.pc.connectionState;
    if (this.options.role === "receiver") {
      if (state !== "connected") this.send({ type: "ready", media: this.media });
    } else if ((state === "disconnected" || state === "failed") && Date.now() - this.offerSentAt > RESTART_MS) {
      this.enqueue(() => this.makeOffer(true));
    }
  }

  private async makeOffer(iceRestart: boolean) {
    const offer = await this.pc.createOffer({ iceRestart });
    this.n++;
    this.answered = false;
    await this.pc.setLocalDescription(offer);
    this.sendOffer();
  }

  /** localDescription includes every candidate gathered so far. */
  private sendOffer() {
    this.offerSentAt = Date.now();
    this.send({ type: "offer", n: this.n, sdp: this.pc.localDescription!.sdp, media: this.media });
  }

  private async receive(signal: Signal) {
    const caller = this.options.role === "caller";
    switch (signal.type) {
      case "ready":
        if (!caller) return;
        this.options.onPeerMedia(signal.media);
        if (this.n === 0) await this.makeOffer(false);
        else if (!this.answered && Date.now() - this.offerSentAt > RESEND_MS / 2) this.sendOffer();
        return;

      case "offer":
        if (caller || signal.n < this.n) return;
        this.options.onPeerMedia(signal.media);
        if (signal.n > this.n) {
          await this.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
          if (this.n === 0) await this.attachLocalTracks();
          const answer = await this.pc.createAnswer();
          this.n = signal.n;
          await this.pc.setLocalDescription(answer);
          await this.applyIce();
        }
        this.send({ type: "answer", n: this.n, sdp: this.pc.localDescription!.sdp });
        return;

      case "answer":
        if (!caller || signal.n !== this.n || this.pc.signalingState !== "have-local-offer") return;
        await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        this.answered = true;
        await this.applyIce();
        return;

      case "ice":
        for (const candidate of signal.candidates) this.waitingIce.push({ n: signal.n, candidate });
        await this.applyIce();
        return;

      case "media":
        this.options.onPeerMedia(signal.media);
    }
  }

  /** The receiver sends on the slots the caller's offer created. */
  private async attachLocalTracks() {
    for (const transceiver of this.pc.getTransceivers()) {
      transceiver.direction = "sendrecv";
      await transceiver.sender.replaceTrack(this.localTrack(transceiver.receiver.track.kind));
    }
  }

  /** Candidates can arrive before the description they belong to. */
  private async applyIce() {
    const ready = this.options.role === "caller" ? this.answered : this.n > 0;
    if (!ready) return;
    const usable = this.waitingIce.filter((c) => c.n <= this.n);
    this.waitingIce = this.waitingIce.filter((c) => c.n > this.n);
    for (const { candidate } of usable) {
      // Candidates from before an ICE restart are rejected; that's expected.
      await this.pc.addIceCandidate(candidate).catch(() => {});
    }
  }
}
