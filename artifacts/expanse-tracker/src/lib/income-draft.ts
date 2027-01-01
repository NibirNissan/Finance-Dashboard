import type { Income, IncomeInput, IncomeKind } from "@workspace/api-client-react";
import { AMOUNT_MAX, localDay } from "@/lib/expense-draft";
import { knownSpelling, nameKey } from "@/lib/income-stats";

/** What each way of earning is called, and how its form is worded. */
export const KINDS: Record<
  IncomeKind,
  {
    label: string;
    about: string;
    payer: string;
    payerExample: string;
    /** Saved as the payer when left empty. Without one, the payer must be named. */
    anyPayer?: string;
    payerMissing: string;
    work: string;
    workExample: string;
  }
> = {
  business: {
    label: "Business",
    about: "You sell products or run a shop, online or offline",
    payer: "Customer (optional)",
    payerExample: "e.g. Rahim, or a shop name",
    anyPayer: "General sales",
    payerMissing: "",
    work: "What did you sell? (optional)",
    workExample: "e.g. T-shirts",
  },
  freelance: {
    label: "Freelance",
    about: "Clients pay you for projects, such as web development or video editing",
    payer: "Client",
    payerExample: "e.g. Rahim Studio",
    payerMissing: "Enter the client’s name",
    work: "What work was it? (optional)",
    workExample: "e.g. Web development",
  },
  job: {
    label: "Job",
    about: "An employer pays you a salary",
    payer: "Company",
    payerExample: "e.g. ABC Limited",
    payerMissing: "Enter the company’s name",
    work: "What was it for? (optional)",
    workExample: "e.g. Salary, bonus",
  },
};
export const ALL_KINDS = Object.keys(KINDS) as IncomeKind[];

/** Always offered; methods the person has used before join them. */
const DEFAULT_METHODS = ["bKash", "Nagad", "Bank", "Payoneer", "Cash"];

export const PAYER_MAX = 120;
export const WORK_MAX = 120;
export const METHOD_MAX = 60;

export interface IncomeDraft {
  kind: IncomeKind;
  amount: string;
  client: string;
  method: string;
  work: string;
  date: string;
  note: string;
}

export const emptyIncomeDraft = (kind: IncomeKind): IncomeDraft => ({
  kind,
  amount: "",
  client: "",
  method: "",
  work: "",
  date: localDay(),
  note: "",
});

export const incomeDraftFrom = (income: Income): IncomeDraft => ({
  kind: income.kind,
  amount: String(income.amount),
  client: income.client,
  method: income.method,
  work: income.work ?? "",
  date: income.date.slice(0, 10),
  note: income.note ?? "",
});

export type IncomeErrors = Partial<Record<"amount" | "client" | "method" | "date", string>>;

export function incomeErrors(draft: IncomeDraft): IncomeErrors {
  const errors: IncomeErrors = {};
  const amount = Number(draft.amount);
  if (!(amount > 0)) errors.amount = "Enter how much you received";
  else if (amount > AMOUNT_MAX) errors.amount = "That amount is too large to save";
  if (!draft.client.trim() && !KINDS[draft.kind].anyPayer) errors.client = KINDS[draft.kind].payerMissing;
  if (!draft.method.trim()) errors.method = "Choose how the money came";
  if (!draft.date) errors.date = "Pick a date";
  return errors;
}

/** Methods already used come first, as they are the likely ones. */
export function methodChoices(used: string[]): string[] {
  const usedKeys = new Set(used.map(nameKey));
  return [...used, ...DEFAULT_METHODS.filter((method) => !usedKeys.has(nameKey(method)))];
}

/** Takes the names already in use, so a slip in capitals doesn't make a second client. */
export function incomeDraftToInput(
  draft: IncomeDraft,
  known: { clients: string[]; methods: string[]; works: string[] },
): IncomeInput {
  return {
    kind: draft.kind,
    amount: Number(draft.amount),
    client: knownSpelling(draft.client, known.clients) || KINDS[draft.kind].anyPayer || "",
    method: knownSpelling(draft.method, known.methods),
    work: knownSpelling(draft.work, known.works) || null,
    date: draft.date,
    note: draft.note.trim() || null,
  };
}
