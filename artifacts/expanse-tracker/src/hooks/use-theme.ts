import { useLayoutEffect, useState } from "react";
import type { MouseEvent } from "react";
import { flushSync } from "react-dom";

const THEME_KEY = "expanse-theme";

/** Mounted once, in the app shell, so every page shares the same theme. */
export function useTheme() {
  const [dark, setDark] = useState(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  });

  // Layout effect, so the class is in place before the browser captures the new look
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    window.localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  }, [dark]);

  const toggleTheme = (event: MouseEvent<HTMLElement>) => {
    const flip = () => setDark((enabled) => !enabled);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !document.startViewTransition) {
      flip();
      return;
    }

    const root = document.documentElement;
    const button = event.currentTarget.getBoundingClientRect();
    const x = button.left + button.width / 2;
    const y = button.top + button.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    root.style.setProperty("--theme-radius", `${radius}px`);

    const transition = document.startViewTransition(() => {
      // Without this, elements with their own color transition would lag behind the reveal
      root.classList.add("theme-switching");
      flushSync(flip);
      void root.offsetWidth;
      root.classList.remove("theme-switching");
    });
    // Rejects when a second click cuts the animation short; the theme still changes
    transition.ready.catch(() => {});
  };

  return { dark, toggleTheme };
}
