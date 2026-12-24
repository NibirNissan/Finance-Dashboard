import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { createLiveCaptions } from "@workspace/api-client-react";
import type { SpeechProblem } from "@/hooks/use-speech";
import { startCaptions } from "@/lib/live-captions";
import type { Captions } from "@/lib/live-captions";

export type Recording = { type: "audio/webm" | "audio/m4a" | "audio/ogg"; data: string };
/** `caption` is all that was said, when the live captions got through it. */
export interface Spoken {
  audio: Recording;
  caption?: string;
}

const FORMATS = [
  { mime: "audio/webm;codecs=opus", type: "audio/webm" },
  // Safari
  { mime: "audio/mp4", type: "audio/m4a" },
  { mime: "audio/ogg;codecs=opus", type: "audio/ogg" },
] as const;

const pickFormat = () =>
  typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia
    ? undefined
    : FORMATS.find(({ mime }) => MediaRecorder.isTypeSupported(mime));

export const canRecord = () => !!pickFormat();

export const MAX_SECONDS = 120;
/** Loudness from 0 to 1. A quiet room stays below this, a voice near the phone does not. */
const SILENCE = 0.01;

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

interface Session {
  recorder?: MediaRecorder;
  stream?: MediaStream;
  audio?: AudioContext;
  timer?: ReturnType<typeof setInterval>;
  frame?: number;
  captions?: Captions;
  chunks: Blob[];
  peak: number;
}

/**
 * Records the microphone. `ringRef` is an element that grows with the voice, and
 * `caption` is what was heard so far, or undefined when live captions aren't available.
 */
export function useRecorder(ringRef: RefObject<HTMLElement | null>, onFull: () => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [caption, setCaption] = useState<string>();
  const [problem, setProblem] = useState<SpeechProblem>();
  const active = useRef<Session | null>(null);
  const onFullRef = useRef(onFull);
  onFullRef.current = onFull;

  /** Turns the microphone off. */
  const release = (session: Session) => {
    clearInterval(session.timer);
    session.captions?.stop();
    if (session.frame) cancelAnimationFrame(session.frame);
    session.stream?.getTracks().forEach((track) => track.stop());
    void session.audio?.close().catch(() => {});
  };

  const cancel = () => {
    const session = active.current;
    active.current = null;
    if (session) release(session);
    setRecording(false);
  };

  const watchLevel = (session: Session, stream: MediaStream) => {
    const audio = new AudioContext();
    session.audio = audio;
    const analyser = audio.createAnalyser();
    const source = audio.createMediaStreamSource(stream);
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const measure = () => {
      analyser.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      session.peak = Math.max(session.peak, level);
      if (ringRef.current) ringRef.current.style.scale = String(0.85 + Math.min(level * 4, 0.5));
      session.frame = requestAnimationFrame(measure);
    };
    measure();
    session.captions = startCaptions({
      audio,
      source,
      getPass: (signal) => createLiveCaptions({ signal }),
      onText: setCaption,
      // Words already shown stay
      onFail: () => setCaption((shown) => shown || undefined),
    });
  };

  const start = async () => {
    cancel();
    setProblem(undefined);
    setSeconds(0);
    setCaption("");
    const format = pickFormat();
    if (!format) {
      setProblem("unavailable");
      return;
    }
    const session: Session = { chunks: [], peak: 0 };
    active.current = session;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      session.stream = stream;
      // Closed while the browser was asking for permission
      if (active.current !== session) {
        release(session);
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: format.mime, audioBitsPerSecond: 32_000 });
      session.recorder = recorder;
      recorder.ondataavailable = (event) => session.chunks.push(event.data);
      recorder.start();
    } catch (error) {
      if (active.current !== session) return;
      cancel();
      const name = error instanceof DOMException ? error.name : "";
      setProblem(
        name === "NotAllowedError" ? "blocked" : name === "NotFoundError" ? "no-microphone" : "unavailable",
      );
      return;
    }
    try {
      watchLevel(session, session.stream);
    } catch {
      /* The level and captions are extras: recording works without them. */
    }
    setRecording(true);
    const startedAt = Date.now();
    session.timer = setInterval(() => {
      const passed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(passed);
      if (passed >= MAX_SECONDS) {
        clearInterval(session.timer);
        onFullRef.current();
      }
    }, 250);
  };

  /** Ends the recording. Null when nobody spoke. */
  const finish = async (): Promise<Spoken | null> => {
    const session = active.current;
    const recorder = session?.recorder;
    if (!session || !recorder) return null;
    active.current = null;
    setRecording(false);
    if (recorder.state !== "inactive") {
      const stopped = new Promise((resolve) => recorder.addEventListener("stop", resolve, { once: true }));
      recorder.stop();
      await stopped;
    }
    // A model asked to write down silence may invent words, so don't ask
    const silent = session.audio?.state === "running" && session.peak < SILENCE;
    session.stream?.getTracks().forEach((track) => track.stop());
    const caption = silent ? undefined : await session.captions?.finish();
    release(session);
    if (silent) return null;
    const type = FORMATS.find(({ mime }) => mime === recorder.mimeType)?.type ?? pickFormat()!.type;
    const data = await toBase64(new Blob(session.chunks, { type }));
    return data ? { audio: { type, data }, caption } : null;
  };

  useEffect(
    () => () => {
      const session = active.current;
      active.current = null;
      if (session) release(session);
    },
    [],
  );

  return { recording, seconds, caption, problem, start, finish, cancel };
}
