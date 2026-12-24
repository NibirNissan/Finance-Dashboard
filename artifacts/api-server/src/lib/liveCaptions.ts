import { z } from "zod";

const TOKENS_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
const MODEL = "models/gemini-3.5-transcribe-live";
const TIMEOUT_MS = 8_000;
/** A recording lasts two minutes at most. */
const LIFETIME_MS = 3 * 60_000;

const TokenReply = z.object({ name: z.string().min(1) });

/**
 * The browser streams its microphone straight to Google, so it needs a pass of its
 * own: good for one short session, and only for writing down speech.
 */
export function buildTokenRequest(now: number) {
  return {
    uses: 1,
    expireTime: new Date(now + LIFETIME_MS).toISOString(),
    bidiGenerateContentSetup: {
      model: MODEL,
      generationConfig: { responseModalities: ["TEXT"] },
      inputAudioTranscription: { languageCodes: ["bn-BD", "en-US"] },
    },
  };
}

export async function createCaptionPass(): Promise<{ token: string; model: string }> {
  const res = await fetch(TOKENS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": process.env["GEMINI_API_KEY"] ?? "",
    },
    body: JSON.stringify(buildTokenRequest(Date.now())),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(`Live captions answered ${res.status}: ${body?.error?.message ?? "no details"}`);
  }
  return { token: TokenReply.parse(await res.json()).name, model: MODEL };
}
