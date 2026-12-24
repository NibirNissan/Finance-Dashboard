import { useEffect, useRef, useState } from "react";

// The browser's own speech recognition. TypeScript's DOM types leave it out.
interface RecognitionResult {
  0: { transcript: string };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

const getRecognition = (): RecognitionClass | undefined => {
  const w = window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export type SpeechProblem = "blocked" | "no-microphone" | "offline" | "unavailable";

const PROBLEMS: Record<string, SpeechProblem> = {
  "not-allowed": "blocked",
  "service-not-allowed": "blocked",
  "audio-capture": "no-microphone",
  network: "offline",
  "language-not-supported": "unavailable",
};

/** The browser stops at every pause. After this many silent stretches, so do we. */
const MAX_SILENT_ROUNDS = 3;

const join = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join(" ");

/**
 * Listens until told to stop, across the pauses where the browser would give up.
 * `onText` gets everything said since `start`, after the text it was given.
 */
export function useSpeech(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<SpeechProblem>();
  const active = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  /** Late results are ignored, so text the person edits is never overwritten. */
  const stop = () => {
    const recognition = active.current;
    active.current = null;
    recognition?.abort();
    setListening(false);
  };

  const start = (lang: string, before: string) => {
    stop();
    setProblem(undefined);
    const Recognition = getRecognition();
    if (!Recognition) {
      setProblem("unavailable");
      return;
    }

    let kept = before;
    let heard = "";
    let silentRounds = 0;
    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    // Chrome on Android repeats earlier words in continuous mode
    recognition.continuous = !/android/i.test(navigator.userAgent);

    recognition.onresult = (event) => {
      if (active.current !== recognition) return;
      heard = join(...Array.from(event.results, (result) => result[0].transcript));
      onTextRef.current(join(kept, heard));
    };
    recognition.onerror = (event) => {
      if (active.current !== recognition || !PROBLEMS[event.error]) return;
      active.current = null;
      setProblem(PROBLEMS[event.error]);
      setListening(false);
    };
    recognition.onend = () => {
      if (active.current !== recognition) return;
      silentRounds = heard ? 0 : silentRounds + 1;
      kept = join(kept, heard);
      heard = "";
      if (silentRounds >= MAX_SILENT_ROUNDS) stop();
      else begin();
    };

    const begin = () => {
      try {
        recognition.start();
      } catch {
        active.current = null;
        setProblem("unavailable");
        setListening(false);
      }
    };
    active.current = recognition;
    setListening(true);
    begin();
  };

  useEffect(
    () => () => {
      const recognition = active.current;
      active.current = null;
      recognition?.abort();
    },
    [],
  );

  return { listening, problem, start, stop };
}
