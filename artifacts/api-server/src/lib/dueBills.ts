/** When and what to remind about. No database here, so the rules are easy to test. */

/** People enter dates in their own day; the app is made for Bangladesh. */
const TIME_ZONE = "Asia/Dhaka";
const SEND_FROM_HOUR = 9;
/** After a late server start, still send the same day, but never at night. */
const SEND_UNTIL_HOUR = 21;

/** On the day the bill is usually added, then twice more while it is missing. */
const REMIND_DAYS_LATE = [0, 3, 7];

/** Same rule as the Recurring page (expense-stats.ts): skipped for longer, it has ended. */
const MISSED_MONTHS_UNTIL_ENDED = 2;

export interface RecurringEntry {
  title: string;
  /** YYYY-MM-DD */
  date: string;
}

export interface DueBill {
  title: string;
  /** Day of the month it was last added on. */
  day: number;
}

/** Today in Bangladesh, and whether reminders may go out now. */
export function reminderClock(now: Date): { today: string; open: boolean } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  const hour = Number(parts.hour);
  return {
    today: `${parts.year}-${parts.month}-${parts.day}`,
    open: hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR,
  };
}

/** First day whose entries still matter: anything older has ended. */
export function oldestRelevantDay(today: string): string {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - MISSED_MONTHS_UNTIL_ENDED, 1))
    .toISOString()
    .slice(0, 10);
}

/** Bills to mention today: not added this month, and today is one of their reminder days. */
export function billsToRemind(entries: RecurringEntry[], today: string): DueBill[] {
  const latest = new Map<string, RecurringEntry>();
  for (const entry of entries) {
    const key = entry.title.trim().toLowerCase();
    const known = latest.get(key);
    if (!known || entry.date > known.date) latest.set(key, entry);
  }

  const [year, month, todayDay] = today.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const from = oldestRelevantDay(today);
  const monthStart = `${today.slice(0, 7)}-01`;

  return [...latest.values()]
    .filter(({ date }) => date >= from && date < monthStart)
    .map(({ title, date }) => ({ title: title.trim(), day: Number(date.slice(8, 10)) }))
    .filter(({ day }) => REMIND_DAYS_LATE.includes(todayDay - Math.min(day, daysInMonth)))
    .sort((a, b) => a.day - b.day || a.title.localeCompare(b.title));
}

const ordinal = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
};

/** No amounts: this shows on a locked phone. */
export function reminderText(bills: DueBill[]): { title: string; body: string } {
  if (bills.length === 1) {
    const [{ title, day }] = bills;
    return {
      title: `${title} isn’t added yet`,
      body: `Last time it was on the ${ordinal(day)}. Tap to add this month’s.`,
    };
  }
  const names = bills.map(({ title }) => title);
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  return {
    title: `${bills.length} bills aren’t added yet`,
    body: `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}. Tap to add them.`,
  };
}

/**
 * The server posts to this address, so only accept real push services: otherwise
 * anyone signed in could make it call hosts of their choosing.
 */
const PUSH_HOSTS = [
  "googleapis.com", // Chrome, Edge on Android, Samsung Internet
  "google.com",
  "push.apple.com",
  "push.services.mozilla.com",
  "notify.windows.com",
];

export function isPushEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, port, username } = new URL(value);
  return (
    protocol === "https:" &&
    port === "" &&
    username === "" &&
    PUSH_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`))
  );
}
