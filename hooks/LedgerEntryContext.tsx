import React, { createContext, useContext, useMemo, useRef, type ReactNode } from "react";

type OpenLedger = (trigger: unknown) => void;
type LedgerEntry = {
  open: OpenLedger;
  connect: (listener: OpenLedger) => () => void;
};
const LedgerEntryContext = createContext<LedgerEntry | null>(null);

export function LedgerEntryProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const listener = useRef<OpenLedger | null>(null);
  const entry = useMemo<LedgerEntry>(() => ({
    open: (trigger) => listener.current?.(trigger),
    connect: (next) => {
      listener.current = next;
      return () => { if (listener.current === next) listener.current = null; };
    },
  }), []);
  return <LedgerEntryContext.Provider value={enabled ? entry : null}>{children}</LedgerEntryContext.Provider>;
}

export function useLedgerEntry() {
  return useContext(LedgerEntryContext);
}
