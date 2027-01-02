import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { getGetFamilyQueryKey, useGetFamily } from "@workspace/api-client-react";
import type { Book, Expense, Family } from "@workspace/api-client-react";
import { useLocalUser } from "@/hooks/use-local-user";

const STORAGE_KEY = "expanse-book";

/** The book to open next time on this device. */
export function rememberBook(book: Book) {
  try {
    localStorage.setItem(STORAGE_KEY, book);
  } catch {
    /* Private browsing: the app just opens on the personal book next time. */
  }
}

function rememberedBook(): Book {
  try {
    return localStorage.getItem(STORAGE_KEY) === "family" ? "family" : "personal";
  } catch {
    return "personal";
  }
}

/** Query params for a book. None for the personal one, which is the server's default. */
export const bookParams = (book: Book) => (book === "family" ? { book } : undefined);

function useBookState() {
  const { user } = useLocalUser();
  const [chosen, setChosen] = useState(rememberedBook);
  const { data } = useGetFamily({ query: { queryKey: getGetFamilyQueryKey() } });
  /** Undefined until the server has answered. */
  const family: Family | null | undefined = data?.family;
  // Until it is known, trust the choice: showing the other book first would flash wrong totals
  const book: Book = family === null ? "personal" : chosen;

  return {
    book,
    /** The family book without a paid plan: everyone can look, nobody can change it. */
    readOnly: book === "family" && family?.open === false,
    family,
    setBook: (next: Book) => {
      rememberBook(next);
      setChosen(next);
    },
    /** Same rule as the server: your own entries, or all of them for the family's owner. */
    canChange: (expense: Expense) =>
      !expense.addedBy || (family?.open !== false && (expense.addedBy.id === user?.id || family?.role === "owner")),
  };
}

const BookContext = createContext<ReturnType<typeof useBookState> | null>(null);

/** Which book of expenses is open: the person's own, or the one their family shares. */
export function BookProvider({ children }: { children: ReactNode }) {
  return <BookContext.Provider value={useBookState()}>{children}</BookContext.Provider>;
}

export function useBook() {
  const book = useContext(BookContext);
  if (!book) throw new Error("useBook needs a BookProvider above it");
  return book;
}
