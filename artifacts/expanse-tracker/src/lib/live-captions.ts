const SOCKET_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const RATE = 16_000;
/** Sound kept while connecting, so the first words are captioned too. */
const MAX_WAITING_CHUNKS = 100;
/** How long the last words may take to arrive once the person stops. */
const LAST_WORDS_MS = 3_000;
/** The same, when every sentence so far is already finished. */
const NOTHING_PENDING_MS = 1_200;

/** Runs on the audio thread and hands over about a tenth of a second at a time. */
const WORKLET = `
registerProcessor("caption-tap", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(Math.round(sampleRate / 10));
    this.filled = 0;
  }
  process([[samples]]) {
    if (!samples) return true;
    for (const sample of samples) {
      this.buffer[this.filled++] = sample;
      if (this.filled === this.buffer.length) {
        this.port.postMessage(this.buffer);
        this.filled = 0;
      }
    }
    return true;
  }
});`;

/** The 16-bit, 16 kHz sound the captioner takes, made by averaging neighbouring samples. */
export function toPcm16(samples: Float32Array, rate: number): Int16Array {
  const step = rate / RATE;
  const pcm = new Int16Array(Math.floor(samples.length / step));
  for (let i = 0; i < pcm.length; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = from; j < to; j++) sum += samples[j];
    pcm[i] = Math.max(-1, Math.min(1, sum / (to - from))) * 0x7fff;
  }
  return pcm;
}

interface Transcription {
  text?: string;
}
export interface CaptionMessage {
  setupComplete?: object;
  serverContent?: { interimInputTranscription?: Transcription; inputTranscription?: Transcription };
}

/** Puts finished sentences and the one still being said together. */
export function captionReader() {
  let finished = "";
  let current = "";
  const read = ({ serverContent }: CaptionMessage): string => {
    if (serverContent?.interimInputTranscription) current = serverContent.interimInputTranscription.text ?? "";
    if (serverContent?.inputTranscription?.text) {
      finished = `${finished} ${serverContent.inputTranscription.text.trim()}`.trim();
      current = "";
    }
    return `${finished} ${current.trim()}`.trim();
  };
  /** Whether a sentence is still being worked out. */
  return { read, isPending: () => current !== "" };
}

export interface Captions {
  stop: () => void;
  /** Waits for the last words, then stops. Undefined when the captions failed on the way. */
  finish: () => Promise<string | undefined>;
}

const toBase64 = (pcm: Int16Array) => {
  let binary = "";
  for (const byte of new Uint8Array(pcm.buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
};

interface CaptionOptions {
  audio: AudioContext;
  source: MediaStreamAudioSourceNode;
  /** Fetches the one-time pass for the captioning service. */
  getPass: (signal: AbortSignal) => Promise<{ token: string; model: string }>;
  /** Gets everything heard so far. */
  onText: (text: string) => void;
  onFail: () => void;
}

/**
 * Writes down what the microphone hears while the person speaks. The recording
 * carries on if it fails.
 */
export function startCaptions({ audio, source, getPass, onText, onFail }: CaptionOptions): Captions {
  const abort = new AbortController();
  let socket: WebSocket | undefined;
  let tap: AudioWorkletNode | undefined;
  let ready = false;
  let waiting: string[] = [];
  let text = "";
  let onSentence: (() => void) | undefined;
  const reader = captionReader();

  const dropTap = () => {
    if (!tap) return;
    tap.port.onmessage = null;
    source.disconnect(tap);
    tap = undefined;
  };
  const stop = () => {
    abort.abort();
    dropTap();
    onSentence?.();
    socket?.close();
    waiting = [];
  };
  const fail = () => {
    if (abort.signal.aborted) return;
    stop();
    onFail();
  };

  const send = (data: string) =>
    socket?.send(JSON.stringify({ realtimeInput: { audio: { data, mimeType: `audio/pcm;rate=${RATE}` } } }));

  const listen = async () => {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    try {
      await audio.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (abort.signal.aborted) return;
    tap = new AudioWorkletNode(audio, "caption-tap", { numberOfOutputs: 0, channelCount: 1, channelCountMode: "explicit" });
    tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      const chunk = toBase64(toPcm16(data, audio.sampleRate));
      if (ready) send(chunk);
      else if (waiting.length < MAX_WAITING_CHUNKS) waiting.push(chunk);
    };
    source.connect(tap);
  };

  const connect = async () => {
    const { token, model } = await getPass(abort.signal);
    if (abort.signal.aborted) return;
    const decoder = new TextDecoder();
    socket = new WebSocket(`${SOCKET_URL}?access_token=${token}`);
    socket.binaryType = "arraybuffer";
    // The pass already fixes every other setting
    socket.onopen = () => socket?.send(JSON.stringify({ setup: { model } }));
    socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (abort.signal.aborted) return;
      const message = JSON.parse(typeof data === "string" ? data : decoder.decode(data)) as CaptionMessage;
      if (message.setupComplete) {
        ready = true;
        waiting.forEach(send);
        waiting = [];
      }
      if (!message.serverContent) return;
      text = reader.read(message);
      onText(text);
      if (message.serverContent.inputTranscription) onSentence?.();
    };
    socket.onclose = fail;
  };

  const finish = async () => {
    if (!ready || abort.signal.aborted) {
      stop();
      return undefined;
    }
    dropTap();
    socket?.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    await new Promise<void>((resolve) => {
      onSentence = resolve;
      setTimeout(resolve, reader.isPending() ? LAST_WORDS_MS : NOTHING_PENDING_MS);
    });
    const failed = abort.signal.aborted;
    stop();
    return failed ? undefined : text;
  };

  void Promise.all([listen(), connect()]).catch(fail);
  return { stop, finish };
}
