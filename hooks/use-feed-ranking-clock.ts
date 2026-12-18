import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

// Sample time outside ranking renders. Refresh while focused so a tab left open
// still ages listings, without running background timers on the other tabs.
export function useFeedRankingClock() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useFocusEffect(useCallback(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []));
  return nowMs;
}
