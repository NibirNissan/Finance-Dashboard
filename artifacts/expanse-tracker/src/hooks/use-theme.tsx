import { createContext, useContext, useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";

const THEME_KEY = "expanse-theme";

/**
 * Every look the app has. Light and dark are plain token sets in index.css;
 * a theme with a `className` builds on dark and is styled in themes.css.
 * `preview` draws the small sample in the menu: page, card, accent.
 */
export const THEMES = [
  { id: "light", label: "Light", className: null, preview: ["#f5f1ea", "#ffffff", "#253b4c"] },
  { id: "dark", label: "Dark", className: null, preview: ["#141d29", "#223044", "#f7c754"] },
  { id: "ember", label: "Ember", className: "theme-ember", preview: ["#1a1a1a", "#000000", "#fa6410"] },
  { id: "orchid", label: "Orchid", className: "theme-orchid", preview: ["#6b5569", "#0d0a0e", "#e6b0dc"] },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const PREMIUM_CLASSES = THEMES.flatMap(({ className }) => className ?? []);

function startingTheme(): ThemeId {
  const saved = window.localStorage.getItem(THEME_KEY);
  const known = THEMES.find(({ id }) => id === saved);
  if (known) return known.id;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function useThemeState() {
  const [theme, setTheme] = useState(startingTheme);

  // Layout effect, so the classes are in place before the browser captures the new look
  useLayoutEffect(() => {
    const { classList } = document.documentElement;
    const className = THEMES.find(({ id }) => id === theme)?.className;
    classList.toggle("dark", theme !== "light");
    classList.remove(...PREMIUM_CLASSES);
    if (className) classList.add(className);
    window.localStorage.setItem(THEME_KEY, theme);
    // The landing and sign-in pages have a look of their own
    return () => classList.remove(...PREMIUM_CLASSES);
  }, [theme]);

  /** The new look opens as a circle from the middle of `origin`. */
  const changeTheme = (next: ThemeId, origin: HTMLElement | null) => {
    if (next === theme) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm || !origin || !document.startViewTransition) {
      setTheme(next);
      return;
    }

    const root = document.documentElement;
    const button = origin.getBoundingClientRect();
    const x = button.left + button.width / 2;
    const y = button.top + button.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    root.style.setProperty("--theme-radius", `${radius}px`);

    const transition = document.startViewTransition(() => {
      // Without this, elements with their own color transition would lag behind the reveal
      root.classList.add("theme-switching");
      flushSync(() => setTheme(next));
      void root.offsetWidth;
      root.classList.remove("theme-switching");
    });
    // Rejects when a second choice cuts the animation short; the theme still changes
    transition.ready.catch(() => {});
  };

  return { theme, changeTheme };
}

const ThemeContext = createContext<ReturnType<typeof useThemeState> | null>(null);

/** Sits above the sign-in check, so the page is already the right color while it loads. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeContext.Provider value={useThemeState()}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error("useTheme needs a ThemeProvider above it");
  return theme;
}
