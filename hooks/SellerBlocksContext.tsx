import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { canShowSellerListing, type SellerBlockStatus } from "../lib/sellerListingVisibility";
import { readSellerBlockSnapshot, SELLER_BLOCK_PAGE_SIZE } from "../lib/sellerBlocksRead";
import { supabase } from "../lib/supabase";

const EMPTY_IDS: ReadonlySet<string> = new Set<string>();

type Snapshot = {
  scope: object;
  viewerId: string;
  status: Exclude<SellerBlockStatus, "signed_out">;
  ids: ReadonlySet<string>;
};
type Mutation = { viewerId: string; sellerId: string };
type MutationResult = "updated" | "unavailable" | "error";
type BlocksContext = {
  status: SellerBlockStatus;
  blockedSellerIds: ReadonlySet<string>;
  pendingSellerId: string | null;
  canShowSeller: (sellerId?: string | null) => boolean;
  retry: () => void;
  setSellerBlocked: (sellerId: string, blocked: boolean) => Promise<MutationResult>;
};

const Context = createContext<BlocksContext | null>(null);

export function SellerBlocksProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const viewerId = user?.id ?? null;
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [attempt, setAttempt] = useState(0);
  const scope = useMemo(() => ({ viewerId, authLoading, attempt }), [viewerId, authLoading, attempt]);
  const [pending, setPending] = useState<Mutation | null>(null);
  const pendingRef = useRef<Mutation | null>(null);

  useEffect(() => {
    if (!viewerId || authLoading) return;

    const controller = new AbortController();
    const ownerId = viewerId;

    void readSellerBlockSnapshot(async (after, signal) => {
      let request = supabase
        .from("seller_blocks")
        .select("seller_id")
        .eq("viewer_id", ownerId)
        .order("seller_id")
        .limit(SELLER_BLOCK_PAGE_SIZE)
        .abortSignal(signal);
      if (after) request = request.gt("seller_id", after);
      const { data, error } = await request;
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Seller block list was unavailable.");
      return data.map(({ seller_id }) => seller_id);
    }, controller.signal).then((ids) => {
      if (!controller.signal.aborted) {
        setSnapshot({ scope, viewerId: ownerId, status: ids ? "ready" : "error", ids: ids ?? EMPTY_IDS });
      }
    });
    return () => controller.abort();
  }, [scope, authLoading, viewerId]);

  const status: SellerBlockStatus = authLoading ? "loading"
    : !viewerId ? "signed_out"
    : snapshot?.scope === scope && snapshot.viewerId === viewerId ? snapshot.status : "loading";
  const blockedSellerIds = status === "ready" ? snapshot?.ids ?? EMPTY_IDS : EMPTY_IDS;
  const pendingSellerId = pending?.viewerId === viewerId ? pending?.sellerId ?? null : null;
  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  const canShowSeller = useCallback((sellerId?: string | null) => (
    canShowSellerListing(sellerId, viewerId, status, blockedSellerIds)
  ), [blockedSellerIds, status, viewerId]);

  const setSellerBlocked = useCallback(async (sellerId: string, blocked: boolean): Promise<MutationResult> => {
    if (!viewerId || !sellerId || sellerId === viewerId || status !== "ready" ||
        pendingRef.current?.viewerId === viewerId) return "unavailable";

    const operation = { viewerId, sellerId };
    pendingRef.current = operation;
    setPending(operation);

    try {
      const { error } = blocked
        ? await supabase.from("seller_blocks").insert({ viewer_id: viewerId, seller_id: sellerId })
        : await supabase.from("seller_blocks").delete().eq("viewer_id", viewerId).eq("seller_id", sellerId);
      if (error && !(blocked && error.code === "23505")) return "error";

      setSnapshot((previous) => {
        if (previous?.scope !== scope || previous.viewerId !== viewerId || previous.status !== "ready") return previous;
        const ids = new Set(previous.ids);
        if (blocked) ids.add(sellerId);
        else ids.delete(sellerId);
        return { ...previous, ids };
      });
      return "updated";
    } catch {
      return "error";
    } finally {
      if (pendingRef.current === operation) {
        pendingRef.current = null;
        setPending(null);
      }
    }
  }, [scope, status, viewerId]);

  const value = useMemo(() => ({
    status, blockedSellerIds, pendingSellerId, canShowSeller, retry, setSellerBlocked,
  }), [status, blockedSellerIds, pendingSellerId, canShowSeller, retry, setSellerBlocked]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSellerBlocks() {
  const context = useContext(Context);
  if (!context) throw new Error("useSellerBlocks must be used inside SellerBlocksProvider");
  return context;
}
