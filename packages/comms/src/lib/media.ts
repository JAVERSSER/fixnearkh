import type { CallType } from "@fixnear/core";

const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
const VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } };

export type CameraChoice = { facingMode: "user" | "environment" } | { deviceId: string };

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Microphone, plus camera for video calls. A missing or blocked camera doesn't stop the call. */
export async function openCallMedia(type: CallType): Promise<{ stream: MediaStream; cameraError?: string }> {
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") {
    throw new Error("Calls need a modern browser and a secure (https) page.");
  }
  let cameraError: string | undefined;
  if (type === "video") {
    try {
      return { stream: await navigator.mediaDevices.getUserMedia({ audio: AUDIO, video: { ...VIDEO, facingMode: "user" } }) };
    } catch (e) {
      cameraError = describeMediaError(e, "camera");
    }
  }
  try {
    return { stream: await navigator.mediaDevices.getUserMedia({ audio: AUDIO }), cameraError };
  } catch (e) {
    throw new Error(describeMediaError(e, "microphone"));
  }
}

export async function openCamera(choice: CameraChoice): Promise<MediaStreamTrack> {
  const pick = "deviceId" in choice ? { deviceId: { exact: choice.deviceId } } : { facingMode: choice.facingMode };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { ...VIDEO, ...pick } });
    return stream.getVideoTracks()[0]!;
  } catch (e) {
    throw new Error(describeMediaError(e, "camera"));
  }
}

export async function listCameras() {
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
}

function describeMediaError(e: unknown, device: "camera" | "microphone") {
  switch ((e as DOMException)?.name) {
    case "NotAllowedError": return `Allow ${device} access in your browser settings, then try again.`;
    case "NotFoundError":
    case "OverconstrainedError": return `No ${device} was found on this device.`;
    case "NotReadableError": return `Your ${device} is being used by another app.`;
    default: return `The ${device} couldn't be started.`;
  }
}
