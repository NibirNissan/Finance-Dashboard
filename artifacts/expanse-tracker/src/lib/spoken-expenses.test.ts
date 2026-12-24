import assert from "node:assert/strict";
import { test } from "node:test";
import { readWithoutAi } from "./spoken-expenses.ts";

const CATEGORIES = ["Bazar", "Food", "Transport", "Utilities", "Health", "Other"];
const TODAY = "2026-12-24";
const read = (text: string) =>
  readWithoutAi(text, CATEGORIES, TODAY).map((e) => [e.title, e.amount, e.category]);

test("a run of items without punctuation", () => {
  assert.deepEqual(read("আজকে বাজার করছি ৫০০ টাকা রিকশা ভাড়া ৬০ টাকা আর চা খাইছি ২০ টাকা"), [
    ["বাজার", 500, "Bazar"],
    ["রিকশা ভাড়া", 60, "Transport"],
    ["চা", 20, "Food"],
  ]);
});

test("price said before the item", () => {
  assert.deepEqual(read("৫০০ টাকার বাজার করছি আর ৬০ টাকা রিকশা ভাড়া"), [
    ["বাজার", 500, "Bazar"],
    ["রিকশা ভাড়া", 60, "Transport"],
  ]);
});

test("quantities are not prices", () => {
  assert.deepEqual(read("২ কেজি আলু ১০০ টাকা, ১২টা ডিম ১৫০ টাকা"), [
    ["2 কেজি আলু", 100, "Bazar"],
    ["12টা ডিম", 150, "Bazar"],
  ]);
});

test("things bought together stay one entry", () => {
  assert.deepEqual(read("আলু আর পেঁয়াজ ১২০ টাকা"), [["আলু আর পেঁয়াজ", 120, "Bazar"]]);
});

test("amounts in words", () => {
  const amount = (text: string) => read(text)[0][1];
  assert.equal(amount("ওষুধ পাঁচশো টাকা"), 500);
  assert.equal(amount("ওষুধ দেড়শ টাকা"), 150);
  assert.equal(amount("ওষুধ আড়াই হাজার টাকা"), 2500);
  assert.equal(amount("ওষুধ এক হাজার দুইশো পঞ্চাশ টাকা"), 1250);
  assert.equal(amount("ওষুধ ২ হাজার টাকা"), 2000);
  assert.equal(amount("ওষুধ ১,২৫০ টাকা"), 1250);
  assert.equal(amount("ওষুধ ৪৫.৫০ টাকা"), 45.5);
});

test("English and mixed speech", () => {
  assert.deepEqual(read("I bought groceries for 500 taka and lunch 150 taka"), [
    ["groceries", 500, "Bazar"],
    ["lunch", 150, "Food"],
  ]);
  assert.deepEqual(read("lunch 150, rickshaw 40"), [
    ["lunch", 150, "Food"],
    ["rickshaw", 40, "Transport"],
  ]);
});

test("a day said once holds until another is said", () => {
  const days = readWithoutAi("গতকাল বাজার ৫০০ টাকা রিকশা ৬০ টাকা আজকে চা ২০ টাকা", CATEGORIES, "2027-01-01").map((e) => e.day);
  assert.deepEqual(days, ["2026-12-31", "2026-12-31", "2027-01-01"]);
});

test("nothing spent, and an item with no price", () => {
  assert.deepEqual(read("আজকে"), []);
  assert.deepEqual(read(""), []);
  assert.deepEqual(read("বিদ্যুৎ বিল"), [["বিদ্যুৎ বিল", null, "Utilities"]]);
  assert.deepEqual(read("বাজার ৫০০ টাকা আর ওষুধ কিনছি"), [
    ["বাজার", 500, "Bazar"],
    ["ওষুধ", null, "Health"],
  ]);
});

test("চাল is rice, not tea; unknown things are left for the person to sort", () => {
  assert.deepEqual(read("চাল ৭০ টাকা ছাতা ৩০০ টাকা"), [
    ["চাল", 70, "Bazar"],
    ["ছাতা", 300, ""],
  ]);
});
