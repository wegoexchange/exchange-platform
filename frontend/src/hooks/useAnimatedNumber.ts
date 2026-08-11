import { useEffect, useState } from "react";

export function useAnimatedNumber(value: number | string, duration = 400) {
  const [displayValue, setDisplayValue] = useState(value);

  useEffect(() => {
    const start = Number(displayValue) || 0;
    const end = Number(value) || 0;

    const startTime = performance.now();

    const animate = (time: number) => {
      const progress = Math.min((time - startTime) / duration, 1);

      const current = start + (end - start) * progress;
      setDisplayValue(Number(current.toFixed(6)));

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [value]);

  return displayValue;
}