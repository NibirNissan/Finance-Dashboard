import { useEffect, useState } from "react";

const THEME_KEY = "expanse-theme";

/** Mounted once, in the app shell, so every page shares the same theme. */
export function useTheme() {
  const [dark, setDark] = useState(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  }, [dark]);

  return { dark, toggleTheme: () => setDark((enabled) => !enabled) };
}
