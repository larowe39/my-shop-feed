/** Accumulate only active intervals, without counting overlapping lifecycle events. */
export function createForegroundDuration(now: () => number = () => Date.now()) {
  let activeSince: number | null = null;
  let total = 0;

  function setActive(active: boolean) {
    if (active && activeSince === null) activeSince = now();
    else if (!active && activeSince !== null) {
      total += Math.max(0, now() - activeSince);
      activeSince = null;
    }
  }

  return {
    setActive,
    finish() {
      setActive(false);
      return total;
    },
  };
}
