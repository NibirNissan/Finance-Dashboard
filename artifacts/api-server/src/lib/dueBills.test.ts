import assert from "node:assert/strict";
import { test } from "node:test";
import {
  billsToRemind,
  isPushEndpoint,
  oldestRelevantDay,
  reminderClock,
  reminderText,
} from "./dueBills.ts";

const titles = (entries: { title: string; date: string }[], today: string) =>
  billsToRemind(entries, today).map(({ title }) => title);

test("reminders go out between 9 AM and 9 PM in Bangladesh", () => {
  assert.deepEqual(reminderClock(new Date("2027-01-05T02:59:00Z")), { today: "2027-01-05", open: false });
  assert.deepEqual(reminderClock(new Date("2027-01-05T03:00:00Z")), { today: "2027-01-05", open: true });
  assert.deepEqual(reminderClock(new Date("2027-01-05T15:00:00Z")), { today: "2027-01-05", open: false });
  // Already tomorrow there
  assert.deepEqual(reminderClock(new Date("2027-01-31T18:30:00Z")), { today: "2027-02-01", open: false });
});

test("a missing bill is mentioned on its usual day, then 3 and 7 days later", () => {
  const rent = [{ title: "Rent", date: "2026-12-05" }];
  const days = Array.from({ length: 31 }, (_, i) => i + 1).filter(
    (day) => titles(rent, `2027-01-${String(day).padStart(2, "0")}`).length > 0,
  );
  assert.deepEqual(days, [5, 8, 12]);
});

test("once added this month, it is quiet, however the title was typed", () => {
  const entries = [
    { title: "Rent", date: "2026-12-05" },
    { title: " rent ", date: "2027-01-02" },
  ];
  assert.deepEqual(titles(entries, "2027-01-05"), []);
});

test("the latest entry sets the day, whatever the order", () => {
  const entries = [
    { title: "Internet", date: "2026-12-10" },
    { title: "Internet", date: "2026-11-05" },
  ];
  assert.deepEqual(titles(entries, "2027-01-05"), []);
  assert.deepEqual(titles(entries, "2027-01-10"), ["Internet"]);
});

test("a bill from the 31st is due on the last day of a shorter month", () => {
  assert.deepEqual(titles([{ title: "Gym", date: "2027-01-31" }], "2027-02-28"), ["Gym"]);
});

test("a bill skipped for more than two months has ended", () => {
  assert.equal(oldestRelevantDay("2027-01-05"), "2026-11-01");
  assert.deepEqual(titles([{ title: "Gym", date: "2026-11-05" }], "2027-01-05"), ["Gym"]);
  assert.deepEqual(titles([{ title: "Gym", date: "2026-10-05" }], "2027-01-05"), []);
});

test("the text names the bills", () => {
  const bills = ["Rent", "Internet", "Gym", "Gas"].map((title, i) => ({ title, day: i + 1 }));
  assert.deepEqual(reminderText(bills.slice(0, 1)), {
    title: "Rent isn’t added yet",
    body: "Last time it was on the 1st. Tap to add this month’s.",
  });
  assert.match(reminderText([{ title: "Gas", day: 12 }]).body, /12th/);
  assert.equal(reminderText(bills.slice(0, 2)).body, "Rent and Internet. Tap to add them.");
  assert.equal(reminderText(bills.slice(0, 3)).body, "Rent, Internet and Gym. Tap to add them.");
  assert.equal(reminderText(bills).body, "Rent, Internet and 2 more. Tap to add them.");
});

test("only real push services are accepted as an address", () => {
  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://web.push.apple.com/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ]) assert.ok(isPushEndpoint(ok), ok);
  for (const bad of [
    "http://fcm.googleapis.com/x",
    "https://localhost/x",
    "https://169.254.169.254/latest",
    "https://evilgoogleapis.com/x",
    "https://fcm.googleapis.com.evil.com/x",
    "https://fcm.googleapis.com@evil.com/x",
    "https://fcm.googleapis.com:8443/x",
    "nope",
  ]) assert.ok(!isPushEndpoint(bad), bad);
});
