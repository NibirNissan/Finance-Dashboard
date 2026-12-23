import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";

/** Counts from the previous amount to the new one. */
export function AnimatedMoney({
  value,
  format,
}: {
  value: number;
  format: (amount: number) => string;
}) {
  const [shown, setShown] = useState(value);
  const current = useRef(value);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (current.current === value) return;
    if (reduceMotion) {
      current.current = value;
      setShown(value);
      return;
    }
    const controls = animate(current.current, value, {
      duration: 0.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        current.current = latest;
        setShown(latest);
      },
    });
    return () => controls.stop();
  }, [value, reduceMotion]);

  return <>{format(shown)}</>;
}
