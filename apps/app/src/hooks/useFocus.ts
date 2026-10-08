import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

/** True while the screen is on top. Tab screens stay mounted, so use this to pause polling. */
export function useScreenFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused;
}

/** Re-renders on an interval so relative timers ("4 min") stay fresh. */
export function useNow(intervalMs = 20_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
