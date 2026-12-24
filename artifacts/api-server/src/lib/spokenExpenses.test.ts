import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRequest, extractSpokenExpenses, readReply } from "./spokenExpenses.ts";

const input = { text: "বাজার ৫০০ টাকা", categories: ["Bazar", "Food"], today: "2026-12-24" };
const reply = (items: unknown[], finishReason = "STOP") => ({
  candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify({ heard: " বাজার ", items }) }] } }],
});

test("the request carries the words, the day and the categories", () => {
  const facts = JSON.parse(buildRequest(input).contents[0].parts[0].text);
  assert.deepEqual(facts, {
    today: "2026-12-24",
    weekday: "Thursday",
    categories: ["Bazar", "Food"],
    said: "বাজার ৫০০ টাকা",
  });
});

test("a good answer is kept", () => {
  assert.deepEqual(
    readReply(reply([{ title: " বাজার ", amount: 500, category: "bazar", date: "2026-12-23" }]), input).items,
    [{ title: "বাজার", amount: 500, category: "Bazar", day: "2026-12-23" }],
  );
});

test("made-up categories, bad amounts and impossible or future days are dropped", () => {
  assert.deepEqual(
    readReply(
      reply([
        { title: "a", amount: -5, category: "Travel", date: "2026-02-31" },
        { title: "b", amount: null, category: "", date: "2027-01-01" },
        { title: "", amount: null, category: "", date: "" },
      ]),
      input,
    ).items,
    [
      { title: "a", amount: null, category: "", day: "2026-12-24" },
      { title: "b", amount: null, category: "", day: "2026-12-24" },
    ],
  );
});

test("a cut-off or malformed answer is an error, not a partial list", () => {
  assert.throws(() => readReply(reply([], "MAX_TOKENS"), input), /MAX_TOKENS/);
  assert.throws(() => readReply({ candidates: [{ content: { parts: [{ text: "{" }] } }] }, input));
  assert.throws(() => readReply({}, input));
});

const audio = { type: "audio/webm", data: "AAAA" };

test("a recording is sent along, and what was heard comes back", () => {
  assert.deepEqual(buildRequest({ ...input, audio }).contents[0].parts[1], {
    inlineData: { mimeType: "audio/webm", data: "AAAA" },
  });
  assert.equal(readReply(reply([]), { ...input, audio }).heard, "বাজার");
  assert.equal(readReply(reply([]), input).heard, "", "nothing is heard without a recording");
});

test("the next model steps in when one is out of quota", async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(url.split("/").pop()!);
    return asked.length === 1
      ? Response.json({ error: { message: "quota" } }, { status: 429 })
      : Response.json(reply([]));
  });
  const failures: unknown[] = [];
  await extractSpokenExpenses({ ...input, audio }, (err) => failures.push(err));
  assert.deepEqual(asked, ["gemini-3.8-flash:generateContent", "gemini-3.5-flash-lite:generateContent"]);
  assert.match(String(failures[0]), /429: quota/);
});

test("it fails once every model has failed", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  await assert.rejects(extractSpokenExpenses(input, () => {}), /503/);
});
