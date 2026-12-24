import assert from "node:assert/strict";
import { test } from "node:test";
import { captionReader, toPcm16 } from "./live-captions.ts";

test("sound is brought down to 16 kHz without clipping over", () => {
  const pcm = toPcm16(new Float32Array(4800).fill(0.5), 48_000);
  assert.equal(pcm.length, 1600);
  assert.equal(pcm[800], Math.trunc(0.5 * 0x7fff));
  assert.equal(toPcm16(new Float32Array(4410), 44_100).length, 1600);
  assert.equal(toPcm16(new Float32Array(1600).fill(2), 16_000)[0], 0x7fff);
});

test("the sentence being said is replaced until it is finished", () => {
  const { read, isPending } = captionReader();
  const interim = (text: string) => read({ serverContent: { interimInputTranscription: { text } } });
  const final = (text: string) => read({ serverContent: { inputTranscription: { text } } });
  assert.equal(interim("বাজার"), "বাজার");
  assert.equal(interim("বাজার পাঁচশো"), "বাজার পাঁচশো");
  assert.equal(isPending(), true);
  assert.equal(final("বাজার ৫০০ টাকা।"), "বাজার ৫০০ টাকা।");
  assert.equal(isPending(), false);
  assert.equal(interim(" রিকশা"), "বাজার ৫০০ টাকা। রিকশা");
  assert.equal(final(" রিকশা ৬০ টাকা।"), "বাজার ৫০০ টাকা। রিকশা ৬০ টাকা।");
});
