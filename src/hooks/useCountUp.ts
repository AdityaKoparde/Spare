import { useEffect, useRef, useState } from "react";

/**
 * Animates a numeric value toward `value`.
 * When `resetKey` changes (for example, a different month is loaded), the value is shown
 * immediately so one month never animates from another month's total.
 */
export function useCountUp(value: number, duration = 750, resetKey = "default"): number {
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);
  const resetRef = useRef(resetKey);
  const latestRef = useRef(value);
  latestRef.current = value;

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (resetRef.current !== resetKey) {
      resetRef.current = resetKey;
      previousRef.current = value;
      setDisplay(value);
      return;
    }

    if (reduceMotion || duration <= 0) {
      previousRef.current = value;
      setDisplay(value);
      return;
    }

    const from = previousRef.current;
    const difference = value - from;
    if (difference === 0) {
      setDisplay(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + difference * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        previousRef.current = latestRef.current;
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, resetKey]);

  return display;
}
