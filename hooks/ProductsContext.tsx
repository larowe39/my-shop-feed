import { REQUIRE_APP_ACCOUNT } from "../lib/requireAppAccount";
import { PHOTO_POST_CAPTION_ENABLED } from "../lib/photoPostCaption";
import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import { confirmListingEditWrite } from "../lib/listingEditWrite";
import { catalogReadWithDeadline } from "../lib/catalogReadDeadline";
import { optionalCatalogRead } from "../lib/optionalCatalogRead";
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext";
import { useSellerBlocks } from "./SellerBlocksContext";
import { supabase } from "../lib/supabase";
import type { ProductModeration } from "../lib/moderation";
import {
  loadTasteAffinities,
  type TasteAffinityLookup,
  type TasteAffinityStore,
} from "../lib/tasteAffinities";

export type Product = {
  id: string;
  title: string;
  caption?: string | null;
  brand: string | null;
  price: string | null;
  url: string | null;
  category: string;
  catalog_product_id?: string | null;
  catalog_variant_id?: string | null;
  catalog_search_terms?: string[];
  user_id?: string | null;
  image_url?: string | null;
  created_at?: string;
  moderation?: ProductModeration | null;
};

type EditableListing = Pick<Product, "title" | "brand" | "category" | "price" | "url" | "caption">;
type EditableListingExpected = EditableListing & Pick<Product, "catalog_product_id" | "catalog_variant_id">;
type EditableListingPatch = Partial<EditableListing> & { catalog_product_id?: string | null; catalog_variant_id?: null };

export type SellerProfile = {
  user_id: string;
  display_name: string;
  avatar_url?: string | null;
  bio?: string | null;
};

type ProductReaction = "like" | "save";
export type ReactionReadStatus = "signed_out" | "loading" | "ready" | "error";
export type SavedReadStatus = ReactionReadStatus;
type SignedInReactionReads = Record<ProductReaction, Exclude<ReactionReadStatus, "signed_out">>;
const unknownReactions: SignedInReactionReads = { like: "loading", save: "loading" };
type FollowsStatus = "signed_out" | "loading" | "error" | "ready";
type ToggleReactionResult = "updated" | "pending" | "auth_required" | "unconfirmed" | "error";
type PendingReactionSets = Record<ProductReaction, Set<string>>;
type PendingReactionValues = Record<ProductReaction, Map<string, boolean>>;
const EMPTY_IDS: string[] = [];

type ProductsContextType = {
  products: Product[];
  /** IDs already known to be withheld. Do not re-request them as unknown photos. */
  withheldCatalogProductIds: ReadonlySet<string>;
  sellerProfiles: Record<string, SellerProfile>;
  likedIds: string[];
  savedIds: string[];
  savedReadStatus: SavedReadStatus;
  likesReadStatus: ReactionReadStatus;
  refreshReactions: (only?: ProductReaction) => Promise<void>;
  followingIds: string[];
  followsStatus: FollowsStatus;
  // Resolved Taste Graph affinities for the signed-in user (PR #36). Null
  // when signed out, not loaded yet, empty, or failed — callers fall back to
  // V1 ranking. Read-only; affinities are never written from the client.
  affinityLookup: TasteAffinityLookup | null;
  // Freshness metadata for the persisted snapshot (latest updated_at), if any.
  affinitySnapshotAt: string | null;
  isLikePending: (id: string) => boolean;
  isSavePending: (id: string) => boolean;
  isFollowPending: (sellerId: string) => boolean;
  toggleLike: (id: string) => Promise<ToggleReactionResult>;
  setProductLiked: (id: string) => Promise<ToggleReactionResult>;
  toggleSave: (id: string) => Promise<ToggleReactionResult>;
  setProductSaved: (id: string, saved: boolean) => Promise<ToggleReactionResult>;
  toggleFollow: (sellerId: string) => Promise<ToggleReactionResult>;
  addProduct: (input: Omit<Product, "id" | "created_at">) => Promise<void>;
  updateProduct: (
    id: string,
    input: EditableListingPatch,
    expected: EditableListingExpected,
  ) => Promise<"saved" | "changed" | "unconfirmed">;
  loading: boolean;
  error: string | null;
  catalogErrorCode: string | null;
  catalogSearchIncomplete: boolean;
  reactionError: string | null;
  refresh: () => Promise<void>;
  refreshFollows: () => Promise<void>;
};

type ProductReactionRow = {
  product_id: string;
};

type UserFollowRow = {
  following_id: string;
};

const ProductsContext = createContext<ProductsContextType | undefined>(undefined);

// TasteAffinityStore (lib/tasteAffinities.ts) over the real Supabase client.
// Exactly TWO batched queries per load — never per-affinity entity queries:
//   1. user_taste_affinities rows for the current user (RLS: own rows only)
//   2. taste_entities for ALL referenced ids via ONE batched .in() query
// Read-only: no client write policies exist on either table.
const tasteAffinityStore: TasteAffinityStore = {
  async fetchUserAffinities(userId, signal) {
    const { data, error } = await supabase
      .from("user_taste_affinities")
      .select(
        "taste_entity_id, recent_score, long_term_score, positive_signal_count, negative_signal_count, last_interaction_at, updated_at"
      )
      .eq("user_id", userId).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  },
  async fetchTasteEntities(ids, signal) {
    if (ids.length === 0) return [];
    const { data, error } = await supabase
      .from("taste_entities")
      .select("id, entity_type, entity_key, display_name")
      .in("id", ids).abortSignal(signal);
    if (error) throw error;
    return data ?? [];
  },
};

function makePendingReactionSets(): PendingReactionSets {
  return { like: new Set<string>(), save: new Set<string>() };
}

function makePendingReactionValues(): PendingReactionValues {
  return { like: new Map<string, boolean>(), save: new Map<string, boolean>() };
}

export function ProductsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const viewerId = user?.id;
  const viewerRef = useRef(viewerId);
  const viewerSessionRef = useRef(0);
  const { canShowSeller } = useSellerBlocks();
  const [products, setProducts] = useState<Product[]>([]);
  const [moderationHiddenProductIds, setModerationHiddenProductIds] = useState<ReadonlySet<string>>(() => new Set());
  const [sellerProfiles, setSellerProfiles] = useState<Record<string, SellerProfile>>({});
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [reactionHealth, setReactionHealth] = useState<SignedInReactionReads>(unknownReactions);
  const reactionHealthRef = useRef(unknownReactions);
  const [reactionOwner, setReactionOwner] = useState<string>();
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [followsLoad, setFollowsLoad] = useState<{ viewerId: string; status: Exclude<FollowsStatus, "signed_out"> } | null>(null);
  const followsLoadRef = useRef<typeof followsLoad>(null);
  const followsStatus: FollowsStatus = !viewerId ? "signed_out" : followsLoad?.viewerId === viewerId ? followsLoad.status : "loading";
  const [affinityLookup, setAffinityLookup] = useState<TasteAffinityLookup | null>(null);
  const [affinitySnapshotAt, setAffinitySnapshotAt] = useState<string | null>(null);
  const [pendingReactions, setPendingReactions] = useState<PendingReactionSets>(
    makePendingReactionSets
  );
  const [pendingFollows, setPendingFollows] = useState<Set<string>>(new Set<string>());

  // Refs keep rapid toggles and refresh reconciliation in sync with the latest
  // optimistic reaction state before React finishes committing visible updates.
  const pendingReactionsRef = useRef<PendingReactionSets>(makePendingReactionSets());
  const pendingReactionValuesRef = useRef<PendingReactionValues>(
    makePendingReactionValues()
  );
  // Account-scoped membership checks that must survive a failed Saved read.
  const unconfirmedSavedIdsRef = useRef<Set<string>>(new Set<string>());
  const pendingFollowsRef = useRef<Set<string>>(new Set<string>());
  const pendingFollowValuesRef = useRef<Map<string, boolean>>(new Map<string, boolean>());

  const refreshRequestIdRef = useRef(0);
  const reactionLoadRequestIdRef = useRef<Record<ProductReaction, number>>({ like: 0, save: 0 });
  const followLoadRequestIdRef = useRef(0);
  const affinityLoadRequestIdRef = useRef(0);

  // These refs mirror the rendered arrays so async mutations and
  // refreshes can always read the latest intended reaction state.
  const likedIdsRef = useRef<string[]>([]);
  const savedIdsRef = useRef<string[]>([]);
  const followingIdsRef = useRef<string[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [catalogErrorCode, setCatalogErrorCode] = useState<string | null>(null);
  const [catalogSearchIncomplete, setCatalogSearchIncomplete] = useState(false);

  useLayoutEffect(() => {
    viewerRef.current = viewerId;
    likedIdsRef.current = [];
    savedIdsRef.current = [];
    pendingReactionsRef.current = makePendingReactionSets();
    pendingReactionValuesRef.current = makePendingReactionValues();
    unconfirmedSavedIdsRef.current.clear();
    setLikedIds([]);
    setSavedIds([]);
    reactionHealthRef.current = unknownReactions;
    setReactionHealth(unknownReactions);
    setReactionOwner(viewerId);
    setPendingReactions(makePendingReactionSets());
    followingIdsRef.current = [];
    pendingFollowsRef.current.clear();
    pendingFollowValuesRef.current.clear();
    setPendingFollows(new Set());
    setFollowingIds([]);
    followsLoadRef.current = null;
    setFollowsLoad(null);
    return () => {
      viewerRef.current = undefined;
      viewerSessionRef.current += 1;
      reactionLoadRequestIdRef.current.like += 1;
      reactionLoadRequestIdRef.current.save += 1;
      followLoadRequestIdRef.current += 1;
    };
  }, [viewerId]);

  const loadProducts = useCallback(async (): Promise<{ rows: Product[]; hiddenIds: ReadonlySet<string>; searchIncomplete: boolean }> => {
    type CatalogProductRow = Product & { product_moderation?: ProductModeration | ProductModeration[] | null };
    const columns = "id, title, brand, price, url, category, image_url, user_id, created_at, catalog_product_id, catalog_variant_id, product_moderation(product_id, status, is_blurred, is_hidden)";
    const result = await catalogReadWithDeadline(async (signal) => {
      const loadCatalog = (withCaption: boolean) => supabase.from("products")
        .select(withCaption ? `${columns},caption` : columns)
        .order("created_at", { ascending: false })
        .abortSignal(signal)
        .overrideTypes<CatalogProductRow[], { merge: false }>();
      const response = await loadCatalog(PHOTO_POST_CAPTION_ENABLED);
      // Only the known missing caption column permits the compatibility read.
      // Both reads share the same signal and total time budget.
      if (!signal.aborted && PHOTO_POST_CAPTION_ENABLED && response.error?.code === "42703" &&
        /(?:column (?:products\.)?caption does not exist)/i.test(response.error.message)) {
        return loadCatalog(false);
      }
      return response;
    }, 8_000);
    const { data, error: productsError } = result;

    if (productsError) {
      throw productsError;
    }

    const mapped = (data ?? []).map(({ product_moderation, ...product }) => ({
        ...product,
        catalog_product_id: product.catalog_product_id ?? null,
        catalog_variant_id: product.catalog_variant_id ?? null,
        moderation: Array.isArray(product_moderation) ? product_moderation[0] ?? null : product_moderation ?? null,
    }));
    const hiddenIds = new Set(mapped.filter((product) => listingMediaPolicy(product.moderation) === "hidden")
      .map((product) => product.id));
    const rows = mapped.filter((product) => !hiddenIds.has(product.id));
    const catalogProductIds = Array.from(
      new Set(rows.map((product) => product.catalog_product_id).filter(Boolean))
    ) as string[];
    if (!catalogProductIds.length) return { rows, hiddenIds, searchIncomplete: false };

    // Optional search metadata comes from two independent sources. Keep the
    // verified listings and any terms that arrived when just one read fails.
    const [productTerms, aliasTerms] = await Promise.all([
      optionalCatalogRead((signal) => supabase
        .from("catalog_products")
        .select("id, name, model_number")
        .in("id", catalogProductIds)
        .abortSignal(signal)),
      optionalCatalogRead((signal) => supabase
        .from("catalog_aliases")
        .select("entity_id, alias")
        .eq("entity_type", "product")
        .in("entity_id", catalogProductIds)
        .abortSignal(signal)),
    ]);

    const catalogProducts = productTerms && !productTerms.error ? productTerms.data : null;
    const catalogAliases = aliasTerms && !aliasTerms.error ? aliasTerms.data : null;
    const searchIncomplete = catalogProducts === null || catalogAliases === null;
    if (catalogProducts === null && catalogAliases === null) return { rows, hiddenIds, searchIncomplete };

    const termsByProduct = new Map<string, string[]>();
    for (const product of (catalogProducts as { id: string; name: string; model_number: string | null }[] | null) ?? []) {
      termsByProduct.set(product.id, [product.name, product.model_number ?? ""]);
    }
    for (const alias of (catalogAliases as { entity_id: string; alias: string }[] | null) ?? []) {
      termsByProduct.set(alias.entity_id, [
        ...(termsByProduct.get(alias.entity_id) ?? []),
        alias.alias,
      ]);
    }

    return { hiddenIds, searchIncomplete, rows: rows.map((product) => ({
      ...product,
      catalog_search_terms: product.catalog_product_id
        ? termsByProduct.get(product.catalog_product_id) ?? []
        : [],
    })) };
  }, []);

  const loadUserReactions = useCallback(async (userId: string, only?: ProductReaction, checkProductId?: string) => {
    if (viewerRef.current !== userId) return;
    const actorSession = viewerSessionRef.current;

    const markStatus = (reaction: ProductReaction, status: SignedInReactionReads[ProductReaction]) => {
      const next = { ...reactionHealthRef.current, [reaction]: status };
      reactionHealthRef.current = next;
      setReactionHealth(next);
    };
    const readOne = async (reaction: ProductReaction) => {
      const requestId = ++reactionLoadRequestIdRef.current[reaction];
      if (reactionHealthRef.current[reaction] !== "ready") markStatus(reaction, "loading");
      const isCurrent = () => viewerRef.current === userId && viewerSessionRef.current === actorSession &&
        requestId === reactionLoadRequestIdRef.current[reaction];
      try {
        // A held read fails independently like any other unavailable reaction
        // lookup. It must not leak a count or make the opposite action stale.
        const targets = reaction === "save" ? [...unconfirmedSavedIdsRef.current] : [];
        const ids = await catalogReadWithDeadline(async (signal) => {
          const result = new Set<string>();
          if (reaction === "like") {
            const { data, error } = await supabase.from("product_likes").select("product_id")
              .eq("user_id", userId).abortSignal(signal);
            if (error || !Array.isArray(data)) throw error ?? new Error("No liked rows");
            for (const row of data as ProductReactionRow[]) result.add(row.product_id);
          } else {
            // Return all known membership or leave the previous collection
            // intact. An incomplete load is not an empty or complete list.
            const size = 128;
            const maxPages = 32;
            let offset = 0;
            let expectedCount: number | null = null;
            let finished = false;
            for (let page = 0; page < maxPages && isCurrent() && !signal.aborted; page++) {
              const { data, error, count } = await supabase.from("product_saves")
                .select("product_id", page === 0 ? { count: "exact" } : undefined)
                .eq("user_id", userId)
                .order("created_at", { ascending: false }).order("product_id", { ascending: true })
                .range(offset, offset + size - 1).abortSignal(signal);
              if (error || !Array.isArray(data) || data.length > size) throw error ?? new Error("No usable Saved page");
              if (!isCurrent() || signal.aborted) break;
              if (page === 0 && typeof count === "number" && count >= 0) expectedCount = count;
              for (const row of data as ProductReactionRow[]) {
                if (result.has(row.product_id)) throw new Error("Saved pages changed during the read");
                result.add(row.product_id);
              }
              offset += data.length;
              if (expectedCount === null ? data.length < size : offset === expectedCount) {
                finished = true;
                break;
              }
              if (data.length === 0 || (expectedCount !== null && offset > expectedCount)) {
                throw new Error("Saved page count changed during the read");
              }
            }
            if (!finished) throw new Error("Saved read exceeded its page budget");
          }
          const unresolved = targets.filter((id) => !result.has(id));
          if (unresolved.length && isCurrent()) {
            // A list page can omit an existing row. Confirm only the
            // uncertain products, within the same deadline and actor.
            // Chunk requests so the query string stays bounded.
            for (let offset = 0; offset < unresolved.length; offset += 24) {
              if (!isCurrent()) break;
              const chunk = unresolved.slice(offset, offset + 24);
              const point = supabase.from("product_saves").select("product_id")
                .eq("user_id", userId).abortSignal(signal);
              const exact = await (chunk.length === 1
                ? point.eq("product_id", chunk[0]).limit(1)
                : point.in("product_id", chunk).limit(chunk.length));
              if (exact.error || !Array.isArray(exact.data)) throw exact.error ?? new Error("No verified Saved rows");
              for (const row of exact.data as ProductReactionRow[]) {
                if (chunk.includes(row.product_id)) result.add(row.product_id);
              }
            }
          }
          return result;
        }, 8_000);
        if (!isCurrent()) return;
        for (const id of targets) unconfirmedSavedIdsRef.current.delete(id);
        // Snapshot the requested product's actual row before merging local
        // optimistic operations for this and any other pending products.
        const confirmed = checkProductId === undefined ? undefined : ids.has(checkProductId);
        const newSaves: string[] = [];
        for (const [productId, isActive] of pendingReactionValuesRef.current[reaction].entries()) {
          if (!isActive) ids.delete(productId);
          else if (reaction === "save" && !ids.has(productId)) newSaves.push(productId);
          else ids.add(productId);
        }
        const orderedIds = [...newSaves.reverse(), ...ids];
        if (reaction === "like") {
          likedIdsRef.current = orderedIds;
          setLikedIds(orderedIds);
        } else {
          savedIdsRef.current = orderedIds;
          setSavedIds(orderedIds);
        }
        markStatus(reaction, "ready");
        return confirmed;
      } catch {
        if (!isCurrent()) return;
        markStatus(reaction, "error");
        return null;
      }
    };
    if (only) return readOne(only);
    await Promise.all([readOne("like"), readOne("save")]);
  }, []);

  const refreshReactions = useCallback(async (only?: ProductReaction) => {
    if (viewerId) await loadUserReactions(viewerId, only);
  }, [viewerId, loadUserReactions]);

  const loadUserFollows = useCallback(async (userId: string) => {
    if (viewerRef.current !== userId) return;
    const requestId = ++followLoadRequestIdRef.current;
    const isCurrent = () => viewerRef.current === userId && requestId === followLoadRequestIdRef.current;
    // Keep a known feed visible during routine refresh.
    const previous = followsLoadRef.current;
    if (previous?.viewerId !== userId || previous.status !== "ready") {
      const loading = { viewerId: userId, status: "loading" } as const;
      followsLoadRef.current = loading;
      setFollowsLoad(loading);
    }

    try {
      const { data: followsData, error: followsError } = await catalogReadWithDeadline((signal) => supabase
        .from("user_follows")
        .select("following_id")
        .eq("follower_id", userId)
        .abortSignal(signal), 8_000);

      if (!isCurrent()) return;
      if (followsError) throw followsError;
      const nextIds = new Set(((followsData as UserFollowRow[] | null) ?? [])
        .map((row) => row.following_id).filter(Boolean));
      for (const [sellerId, isActive] of pendingFollowValuesRef.current.entries()) {
        if (isActive) nextIds.add(sellerId);
        else nextIds.delete(sellerId);
      }

      const nextFollowingIds = [...nextIds];
      followingIdsRef.current = nextFollowingIds;
      setFollowingIds(nextFollowingIds);
      const ready = { viewerId: userId, status: "ready" } as const;
      followsLoadRef.current = ready;
      setFollowsLoad(ready);
    } catch {
      if (isCurrent()) {
        const failed = { viewerId: userId, status: "error" } as const;
        followsLoadRef.current = failed;
        setFollowsLoad(failed);
      }
    }
  }, []);

  // Best-effort Taste Graph load (PR #36). Race-safe across auth changes via
  // a request id; any failure resolves to null (V1 fallback) and never breaks
  // the feed. Zero writes.
  const loadUserTasteAffinities = useCallback(async (userId: string) => {
    if (viewerRef.current !== userId) return;
    const sessionId = viewerSessionRef.current;
    const requestId = ++affinityLoadRequestIdRef.current;
    const snapshot = await loadTasteAffinities(tasteAffinityStore, userId);
    if (viewerRef.current !== userId || sessionId !== viewerSessionRef.current ||
      requestId !== affinityLoadRequestIdRef.current) return;
    setAffinityLookup(snapshot?.lookup ?? null);
    setAffinitySnapshotAt(snapshot?.latestUpdatedAt ?? null);
  }, []);

  const loadSellerProfiles = useCallback(async (rows: Product[]): Promise<Record<string, SellerProfile>> => {
    const userIds = Array.from(
      new Set(
        rows
          .map((row) => (typeof row.user_id === "string" ? row.user_id : null))
          .filter((row): row is string => !!row)
      )
    );

    if (!userIds.length) return {};

    const { data, error: profilesError } = await supabase
      .from("user_profiles")
      .select("user_id, display_name, avatar_url, bio")
      .in("user_id", userIds);

    if (profilesError) {
      throw profilesError;
    }

    const nextProfiles: Record<string, SellerProfile> = {};
    for (const row of (data as SellerProfile[] | null) ?? []) {
      if (!row.user_id) continue;
      nextProfiles[row.user_id] = row;
    }

    return nextProfiles;
  }, []);

  const refresh = useCallback(async () => {
    if (viewerRef.current !== user?.id) return;
    const actorSession = viewerSessionRef.current;
    const requestId = ++refreshRequestIdRef.current;
    const isCurrent = () => actorSession === viewerSessionRef.current && requestId === refreshRequestIdRef.current;
    setLoading(true);
    setError(null);
    setCatalogErrorCode(null);

    // A catalog outage must not prevent account-specific reads, and a slow
    // account read must not keep already loaded listings in a loading state.
    if (user?.id) {
      void loadUserReactions(user.id);
      void loadUserFollows(user.id);
      void loadUserTasteAffinities(user.id).catch((affinityError) => {
        if (isCurrent()) console.log("Error loading taste affinities", affinityError);
      });
    } else {
      affinityLoadRequestIdRef.current += 1;
      setAffinityLookup(null);
      setAffinitySnapshotAt(null);
      if (REQUIRE_APP_ACCOUNT) {
        setProducts([]);
        setSellerProfiles({});
        setModerationHiddenProductIds(new Set());
        setCatalogSearchIncomplete(false);
        setLoading(false);
        return;
      }
    }

    try {
      const { rows, hiddenIds, searchIncomplete } = await loadProducts();
      if (!isCurrent()) return;
      setProducts(rows);
      setCatalogSearchIncomplete(searchIncomplete);
      setModerationHiddenProductIds(hiddenIds);
      // The cards can already display their listing brand. Seller name and
      // avatar arrive independently and must not hold the Feed in loading.
      void loadSellerProfiles(rows).then((profiles) => {
        if (isCurrent()) setSellerProfiles(profiles);
      }).catch((profilesError: unknown) => {
        if (!isCurrent()) return;
        if (__DEV__) console.warn("Error loading seller profiles", profilesError);
        setSellerProfiles({});
      });
    } catch (refreshError: any) {
      if (!isCurrent()) return;
      console.log("Error loading products", refreshError);
      setError(refreshError?.message ?? "Failed to load products.");
      setCatalogErrorCode(typeof refreshError?.code === "string" ? refreshError.code : null);
      // A failed request is not an empty, healthy catalog. A demo card here
      // would hide the Feed's recovery state and look like a real listing.
      setProducts([]);
      setCatalogSearchIncomplete(false);
      setModerationHiddenProductIds(new Set());
      setSellerProfiles({});
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [loadProducts, loadSellerProfiles, loadUserReactions, loadUserFollows, loadUserTasteAffinities, user?.id]);

  const refreshFollows = useCallback(async () => {
    if (user?.id) await loadUserFollows(user.id);
  }, [loadUserFollows, user?.id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const updateReactionIds = useCallback(
    (
      reaction: ProductReaction,
      updater: (prev: string[]) => string[]
    ) => {
      const ref = reaction === "like" ? likedIdsRef : savedIdsRef;
      const setIds = reaction === "like" ? setLikedIds : setSavedIds;
      const nextIds = updater(ref.current);
      ref.current = nextIds;
      setIds(nextIds);
      return nextIds;
    },
    []
  );

  const setReactionActive = useCallback(
    (reaction: ProductReaction, productId: string, active: boolean, originalPosition = 0) => {
      updateReactionIds(reaction, (prev) => {
        const hasProduct = prev.includes(productId);
        if (active && !hasProduct) {
          return reaction === "save" ? [...prev.slice(0, originalPosition), productId, ...prev.slice(originalPosition)]
            : [...prev, productId];
        }
        if (!active && hasProduct) {
          return prev.filter((id) => id !== productId);
        }
        return prev;
      });
    },
    [updateReactionIds]
  );

  // Keep both a ref and state in sync: the ref prevents rapid double-taps from
  // bypassing the pending guard before React commits, while state drives the UI.
  const setPending = useCallback(
    (reaction: ProductReaction, productId: string, pending: boolean) => {
      if (pending) {
        pendingReactionsRef.current[reaction].add(productId);
      } else {
        pendingReactionsRef.current[reaction].delete(productId);
      }

      setPendingReactions((prev) => {
        const next = {
          like: new Set(prev.like),
          save: new Set(prev.save),
        };

        if (pending) {
          next[reaction].add(productId);
        } else {
          next[reaction].delete(productId);
        }

        return next;
      });
    },
    []
  );

  const toggleReaction = useCallback(
    async (
      productId: string,
      reaction: ProductReaction,
      desiredActive?: boolean,
    ): Promise<ToggleReactionResult> => {
      if (!viewerId || viewerRef.current !== viewerId) {
        return "auth_required";
      }

      if (reactionHealthRef.current[reaction] !== "ready") return "error";

      if (pendingReactionsRef.current[reaction].has(productId)) {
        return "pending";
      }

      const actorSession = viewerSessionRef.current;
      const sameActor = () => viewerRef.current === viewerId && viewerSessionRef.current === actorSession;
      const table = reaction === "like" ? "product_likes" : "product_saves";
      const idsRef = reaction === "like" ? likedIdsRef : savedIdsRef;
      const originalPosition = idsRef.current.indexOf(productId);
      const wasActive = originalPosition >= 0;
      const nextActive = desiredActive ?? !wasActive;

      setPending(reaction, productId, true);
      pendingReactionValuesRef.current[reaction].set(productId, nextActive);
      setReactionActive(reaction, productId, nextActive);

      let checkedUnconfirmedWrite = false;
      try {
        const record = { user_id: viewerId, product_id: productId };
        const response = !nextActive
          ? await supabase.from(table).delete().eq("user_id", viewerId).eq("product_id", productId)
          // Restoring a saved item is an explicit, idempotent add. An item
          // saved on another device is not removed by choosing Restore.
          : desiredActive === true
            ? await supabase.from(table).upsert(record, { onConflict: "user_id,product_id", ignoreDuplicates: true })
            : await supabase.from(table).insert(record);

        if (!sameActor()) return "auth_required";
        if (reaction === "save" && response.error && response.status === 0) {
          // A transport failure has no write receipt. Keep the action lock,
          // but let an authoritative read verify this product without its
          // optimistic override. Never resend the original operation.
          checkedUnconfirmedWrite = true;
          unconfirmedSavedIdsRef.current.add(productId);
          pendingReactionValuesRef.current.save.delete(productId);
          const actual = await loadUserReactions(viewerId, "save", productId);
          if (!sameActor()) return "auth_required";
          if (actual === null) setReactionActive(reaction, productId, wasActive, Math.max(0, originalPosition));
          if (actual == null) return "unconfirmed";
          return actual === nextActive ? "updated" : "error";
        }
        if (response.error) throw response.error;

        return "updated";
      } catch (mutationError) {
        if (!sameActor()) return "auth_required";
        console.log(`Error toggling ${reaction}`, mutationError);
        setReactionActive(reaction, productId, wasActive, Math.max(0, originalPosition));
        pendingReactionValuesRef.current[reaction].set(productId, wasActive);
        return "error";
      } finally {
        if (sameActor()) {
          try {
            if (!checkedUnconfirmedWrite) await loadUserReactions(viewerId, reaction);
          } catch (reactionsError) {
            if (sameActor()) console.log("Error reloading product reactions", reactionsError);
          }
          if (sameActor()) {
            pendingReactionValuesRef.current[reaction].delete(productId);
            setPending(reaction, productId, false);
          }
        }
      }
    },
    [loadUserReactions, setPending, setReactionActive, viewerId]
  );

  const toggleLike = useCallback(
    (id: string) => toggleReaction(id, "like"),
    [toggleReaction]
  );

  const setProductLiked = useCallback((id: string) => toggleReaction(id, "like", true), [toggleReaction]);

  const toggleSave = useCallback(
    (id: string) => toggleReaction(id, "save"),
    [toggleReaction]
  );

  const setProductSaved = useCallback(
    (id: string, saved: boolean) => toggleReaction(id, "save", saved),
    [toggleReaction]
  );

  const toggleFollow = useCallback(
    async (sellerId: string): Promise<ToggleReactionResult> => {
      if (!user?.id) {
        return "auth_required";
      }

      if (!sellerId || user.id === sellerId || viewerRef.current !== user.id) {
        return "error";
      }

      const followState = followsLoadRef.current;
      if (followState?.viewerId !== user.id || followState.status !== "ready") return "error";

      if (pendingFollowsRef.current.has(sellerId)) {
        return "pending";
      }

      const actorSession = viewerSessionRef.current;
      const sameActor = () => viewerRef.current === user.id && viewerSessionRef.current === actorSession;
      const wasFollowing = followingIdsRef.current.includes(sellerId);
      const nextFollowing = !wasFollowing;

      pendingFollowsRef.current.add(sellerId);
      setPendingFollows(new Set(pendingFollowsRef.current));
      pendingFollowValuesRef.current.set(sellerId, nextFollowing);

      const nextFollowingIds = nextFollowing
        ? [...followingIdsRef.current.filter((id) => id !== sellerId), sellerId]
        : followingIdsRef.current.filter((id) => id !== sellerId);

      followingIdsRef.current = nextFollowingIds;
      setFollowingIds(nextFollowingIds);

      try {
        if (wasFollowing) {
          const { error: deleteError } = await supabase
            .from("user_follows")
            .delete()
            .eq("follower_id", user.id)
            .eq("following_id", sellerId);

          if (deleteError) throw deleteError;
        } else {
          const { error: insertError } = await supabase
            .from("user_follows")
            .insert({
              follower_id: user.id,
              following_id: sellerId,
            });

          if (insertError) throw insertError;
        }

        return sameActor() ? "updated" : "error";
      } catch (mutationError) {
        if (!sameActor()) return "error";
        console.log("Error toggling follow", mutationError);
        const rollbackIds = wasFollowing
          ? [...followingIdsRef.current.filter((id) => id !== sellerId), sellerId]
          : followingIdsRef.current.filter((id) => id !== sellerId);
        followingIdsRef.current = rollbackIds;
        setFollowingIds(rollbackIds);
        pendingFollowValuesRef.current.set(sellerId, wasFollowing);
        return "error";
      } finally {
        if (sameActor()) await loadUserFollows(user.id);
        if (sameActor()) {
          pendingFollowValuesRef.current.delete(sellerId);
          pendingFollowsRef.current.delete(sellerId);
          setPendingFollows(new Set(pendingFollowsRef.current));
        }
      }
    },
    [loadUserFollows, user?.id]
  );

  const addProduct = async (
    input: Omit<Product, "id" | "created_at">
  ): Promise<void> => {
    const { data, error: insertError } = await supabase
      .from("products")
      .insert({
        title: input.title,
        brand: input.brand,
        price: input.price,
        url: input.url,
        category: input.category,
        image_url: input.image_url ?? null,
        user_id: input.user_id ?? null,
        catalog_product_id: input.catalog_product_id ?? null,
        catalog_variant_id: input.catalog_variant_id ?? null,
      })
      .select()
      .single();

    if (insertError) {
      console.log("Error adding product", insertError);
      throw insertError;
    }

    if (data) {
      setProducts((prev) => [data as Product, ...prev]);
    }
  };

  const updateProduct = async (
    id: string,
    input: EditableListingPatch,
    expected: EditableListingExpected,
  ): Promise<"saved" | "changed" | "unconfirmed"> => {
    const owner = user?.id;
    if (!owner || viewerRef.current !== owner) {
      throw new Error("Not signed in");
    }
    const actorSession = viewerSessionRef.current;
    const sameActor = () => viewerRef.current === owner && viewerSessionRef.current === actorSession;

    const fields = (["title", "brand", "category", "price", "url", "caption", "catalog_product_id", "catalog_variant_id"] as const)
      .filter((field) => input[field] !== undefined);
    if (!fields.length) return "saved";
    const patch = Object.fromEntries(fields.map((field) => [field, input[field]])) as EditableListingPatch;
    let update = supabase.from("products").update(patch).eq("id", id).eq("user_id", owner);
    // Compare only the fields being edited, so unrelated seller changes
    // don't block this save. These predicates and the write are one query.
    for (const field of fields) {
      const previous = expected[field];
      update = previous == null ? update.is(field, null) : update.eq(field, previous);
    }
    if (fields.includes("brand") && !fields.includes("catalog_product_id") &&
        Object.hasOwn(expected, "catalog_product_id")) {
      // A brand edit must not race with a tag attached after the form read.
      // Leave the tag alone, but compare the same previously seen tag fields.
      for (const field of ["catalog_product_id", "catalog_variant_id"] as const) {
        const previous = expected[field];
        update = previous == null ? update.is(field, null) : update.eq(field, previous);
      }
    }
    const confirmed = await confirmListingEditWrite((signal) => update.abortSignal(signal).select().maybeSingle(), id, owner).catch((error: unknown) => {
      if (!sameActor()) throw new Error("Listing edit session changed");
      throw error;
    });
    if (!sameActor()) throw new Error("Listing edit session changed");
    if (confirmed.outcome !== "saved") return confirmed.outcome;
    const row = confirmed.row as Product;
    if (patch.catalog_product_id !== undefined &&
        (row.catalog_product_id !== patch.catalog_product_id || row.catalog_variant_id !== null)) return "unconfirmed";

    setProducts((prev) =>
      !sameActor() ? prev : prev.map((product) =>
        product.id === id ? ({
          ...product,
          ...row,
          ...(patch.catalog_product_id !== undefined ? { catalog_search_terms: [] } : {}),
        } as Product) : product
      )
    );
    return "saved";
  };

  const { visibleProducts, withheldCatalogProductIds } = useMemo(() => {
    const withheld = new Set(moderationHiddenProductIds);
    const visible = products.filter((product) => {
      if (canShowSeller(product.user_id)) return true;
      // Keep only the ID. No blocked seller photo or other listing fields
      // are exposed to screens that need to distinguish absent from withheld.
      withheld.add(product.id);
      return false;
    });
    return { visibleProducts: visible, withheldCatalogProductIds: withheld };
  }, [products, canShowSeller, moderationHiddenProductIds]);

  const reactionError = reactionHealth.like === "error" && reactionHealth.save === "error"
    ? "We couldn’t load your likes or saves right now."
    : reactionHealth.like === "error" ? "We couldn’t load your likes right now."
    : reactionHealth.save === "error" ? "We couldn’t load your saves right now." : null;

  const value = useMemo<ProductsContextType>(
    () => ({
      products: visibleProducts,
      withheldCatalogProductIds,
      sellerProfiles,
      likedIds: viewerId && reactionOwner === viewerId ? likedIds : EMPTY_IDS,
      savedIds: viewerId && reactionOwner === viewerId ? savedIds : EMPTY_IDS,
      savedReadStatus: !viewerId ? "signed_out" : reactionOwner === viewerId ? reactionHealth.save : "loading",
      likesReadStatus: !viewerId ? "signed_out" : reactionOwner === viewerId ? reactionHealth.like : "loading",
      refreshReactions,
      followingIds: viewerId && followsLoad?.viewerId === viewerId ? followingIds : EMPTY_IDS,
      followsStatus,
      affinityLookup,
      affinitySnapshotAt,
      isLikePending: (id: string) => Boolean(viewerId && reactionOwner === viewerId && pendingReactions.like.has(id)),
      isSavePending: (id: string) => Boolean(viewerId && reactionOwner === viewerId && pendingReactions.save.has(id)),
      isFollowPending: (sellerId: string) => pendingFollows.has(sellerId),
      toggleLike,
      setProductLiked,
      toggleSave,
      setProductSaved,
      toggleFollow,
      addProduct,
      updateProduct,
      loading,
      error,
      catalogErrorCode,
      catalogSearchIncomplete,
      reactionError: viewerId && reactionOwner === viewerId ? reactionError : null,
      refresh,
      refreshFollows,
    }),
    [
      visibleProducts,
      withheldCatalogProductIds,
      sellerProfiles,
      likedIds,
      savedIds,
      reactionHealth,
      refreshReactions,
      reactionOwner,
      followingIds,
      viewerId,
      followsLoad,
      followsStatus,
      affinityLookup,
      affinitySnapshotAt,
      pendingReactions,
      pendingFollows,
      toggleLike,
      setProductLiked,
      toggleSave,
      setProductSaved,
      toggleFollow,
      addProduct,
      updateProduct,
      loading,
      error,
      catalogErrorCode, catalogSearchIncomplete,
      reactionError,
      refresh,
      refreshFollows,
    ]
  );

  return (
    <ProductsContext.Provider value={value}>
      {children}
    </ProductsContext.Provider>
  );
}

export function useProducts() {
  const ctx = useContext(ProductsContext);
  if (!ctx) throw new Error("useProducts must be used inside ProductsProvider");
  return ctx;
}
