import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRequest, readReply } from "./spokenExpenses.ts";

const input = { text: "বাজার ৫০০ টাকা", categories: ["Bazar", "Food"], today: "2026-12-24" };
const reply = (items: unknown[], finishReason = "STOP") => ({
  candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify({ items }) }] } }],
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
    readReply(reply([{ title: " বাজার ", amount: 500, category: "bazar", date: "2026-12-23" }]), input),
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
    ),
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
