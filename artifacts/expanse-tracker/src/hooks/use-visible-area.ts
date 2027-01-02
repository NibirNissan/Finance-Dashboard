import { useEffect, useState } from "react";

/** Less than this is a browser bar sliding in or out, not a keyboard. */
const KEYBOARD_MIN = 100;

interface VisibleArea {
  /** Height of the part of the screen the keyboard leaves free. */
  height: number;
  /** How far the bottom of that part is above the bottom of the page. */
  bottom: number;
  keyboardOpen: boolean;
}

function measure(): VisibleArea | null {
  const view = window.visualViewport;
  // Zooming in shrinks the visible part too, but nothing is covering the page.
  if (!view || view.scale > 1.01) return null;
  return {
    height: view.height,
    bottom: Math.max(0, window.innerHeight - view.offsetTop - view.height),
    keyboardOpen: window.innerHeight - view.height > KEYBOARD_MIN,
  };
}

/** The part of the screen that is not behind the on-screen keyboard, or null when unknown. */
export function useVisibleArea(active: boolean): VisibleArea | null {
  const [area, setArea] = useState<VisibleArea | null>(null);

  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const update = () => setArea(measure());
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, [active]);

  return area;
}
