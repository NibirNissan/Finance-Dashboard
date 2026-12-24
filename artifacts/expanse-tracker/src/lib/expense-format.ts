import { localDay } from "@/lib/expense-draft";

// Set per theme in index.css and themes.css
const CATEGORY_PALETTE = [1, 2, 3, 4, 5, 6].map((slot) => `var(--category-${slot})`);
const KNOWN_COLORS: Record<string, string> = {
  Utilities: CATEGORY_PALETTE[0],
  Bazar: CATEGORY_PALETTE[1],
  "One-Time": CATEGORY_PALETTE[2],
};

/** A faint wash of a category color, to sit behind its letter. */
export const categoryTint = (color: string) => `color-mix(in srgb, ${color} 9.4%, transparent)`;

export function getCategoryColor(name: string, index: number): string {
  return KNOWN_COLORS[name] ?? CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
}

/** Fixed colors for the known names; the rest take palette colors nobody uses yet. */
export function assignCategoryColors(names: string[]): Record<string, string> {
  const taken = new Set(names.map((name) => KNOWN_COLORS[name]));
  const free = CATEGORY_PALETTE.filter((color) => !taken.has(color));
  const pool = free.length > 0 ? free : CATEGORY_PALETTE;
  let next = 0;
  return Object.fromEntries(
    names.map((name) => [name, KNOWN_COLORS[name] ?? pool[next++ % pool.length]]),
  );
}

export const thisMonth = () => localDay().slice(0, 7);

export const money = (amount: number) =>
  `৳${new Intl.NumberFormat("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;

export const dateOnly = (date: string) => date.slice(0, 10);

export const prettyDate = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(`${dateOnly(date)}T12:00:00`),
  );

export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00`));

export const shiftMonth = (month: string, amount: number) => {
  const [year, number] = month.split("-").map(Number);
  const index = year * 12 + (number - 1) + amount;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
};
