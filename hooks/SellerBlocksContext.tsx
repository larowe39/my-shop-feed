import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { canShowSellerListing, type SellerBlockStatus } from "../lib/sellerListingVisibility";
import { supabase } from "../lib/supabase";

const EMPTY_IDS: ReadonlySet<string> = new Set<string>();
const BLOCK_PAGE_SIZE = 200;

type Snapshot = {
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
  const [pending, setPending] = useState<Mutation | null>(null);
  const pendingRef = useRef<Mutation | null>(null);

  useEffect(() => {
    if (!viewerId || authLoading) {
      setSnapshot(null);
      return;
    }

    let current = true;
    const ownerId = viewerId;
    setSnapshot({ viewerId: ownerId, status: "loading", ids: EMPTY_IDS });

    async function load() {
      try {
        const ids = new Set<string>();
        let after: string | undefined;
        while (current) {
          let request = supabase
            .from("seller_blocks")
            .select("seller_id")
            .eq("viewer_id", ownerId)
            .order("seller_id")
            .limit(BLOCK_PAGE_SIZE);
          if (after) request = request.gt("seller_id", after);
          const { data, error } = await request;
          if (error) throw error;
          for (const { seller_id } of data ?? []) ids.add(seller_id);
          if (!data || data.length < BLOCK_PAGE_SIZE) break;
          after = data[data.length - 1].seller_id;
        }
        if (current) setSnapshot({ viewerId: ownerId, status: "ready", ids });
      } catch {
        if (current) setSnapshot({ viewerId: ownerId, status: "error", ids: EMPTY_IDS });
      }
    }

    void load();
    return () => { current = false; };
  }, [attempt, authLoading, viewerId]);

  const status: SellerBlockStatus = authLoading ? "loading"
    : !viewerId ? "signed_out"
    : snapshot?.viewerId === viewerId ? snapshot.status : "loading";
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
        if (previous?.viewerId !== viewerId || previous.status !== "ready") return previous;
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
  }, [status, viewerId]);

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
