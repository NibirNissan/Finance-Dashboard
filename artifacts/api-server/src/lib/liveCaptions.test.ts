import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTokenRequest } from "./liveCaptions.ts";

test("a pass works once, briefly, and only for writing down speech", () => {
  const request = buildTokenRequest(Date.parse("2026-12-24T10:00:00Z"));
  assert.equal(request.uses, 1);
  assert.equal(request.expireTime, "2026-12-24T10:03:00.000Z");
  assert.equal(request.bidiGenerateContentSetup.model, "models/gemini-3.5-transcribe-live");
  assert.deepEqual(request.bidiGenerateContentSetup.inputAudioTranscription.languageCodes, ["bn-BD", "en-US"]);
});
