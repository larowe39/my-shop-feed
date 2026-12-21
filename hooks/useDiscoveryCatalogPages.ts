import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createDiscoveryPageFlow } from "../lib/discoveryCatalogPageFlow";
import { makeDiscoveryPageReader } from "../lib/discoveryCatalogPageAdapter";
import type { CatalogReference } from "../lib/discoveryCatalogCursor";
import { supabase } from "../lib/supabase";

type State<Row> = Readonly<{ owner: string | null; rows: readonly Row[]; more: boolean; loading: boolean; unavailable: boolean }>;

export function useDiscoveryCatalogPages<Row extends CatalogReference>(options: {
  enabled: boolean; ownerId?: string; canShow: (row: Row) => boolean;
}) {
  const owner = options.enabled ? options.ownerId ?? null : null;
  const show = useRef(options.canShow);
  useLayoutEffect(() => { show.current = options.canShow; }, [options.canShow]);
  const first = useCallback((): State<Row> => ({owner,rows:[],more:!!owner,loading:false,unavailable:false}),[owner]);
  const [state,setState] = useState(first);
  const flow = useMemo(() => {
    const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
    const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (!owner || !url || !key) return null;
    try {
      const read = makeDiscoveryPageReader<Row>(url,key,owner,{
        readSession: async () => {
          const { data, error } = await supabase.auth.getSession();
          const session = data.session;
          return !error && session ? {viewerId:session.user.id,token:session.access_token} : null;
        },
      });
      return createDiscoveryPageFlow<Row>(read,(row) => show.current(row));
    } catch { return null; }
  }, [owner]);
  const life = useRef(0);
  const request = useRef<object | null>(null);
  useLayoutEffect(() => {
    life.current++;
    request.current = null;
    flow?.reset(owner);
    setState(first());
    return () => { life.current++; flow?.reset(null); request.current = null; };
  }, [owner, flow, first]);
  const loadMore = useCallback(async () => {
    if (!owner || !flow || state.owner !== owner || !state.more || request.current) return;
    const currentLife = life.current;
    const value = {};
    request.current = value;
    setState((prior) => prior.owner===owner ? {...prior,loading:true,unavailable:false}:prior);
    try {
      const page = await flow.next(owner);
      if (life.current !== currentLife || request.current !== value) return;
      setState((prior) => {
        if (prior.owner!==owner) return prior;
        if (page.status==="merged") return {...prior,rows:[...prior.rows,...page.rows],more:page.more,loading:false};
        return {...prior,loading:false,unavailable:page.status==="retry"};
      });
    } finally {
      if (request.current===value) request.current=null;
    }
  }, [flow,owner,state.more,state.owner]);
  useEffect(() => { if (owner && !flow) setState((prior) => prior.owner===owner ? {...prior,more:false,unavailable:true} : prior); },[flow,owner]);
  if (state.owner!==owner) return { ...first(), loadMore };
  // Visibility changes (moderation or seller blocks) apply on every render, not
  // just when a page first arrives. Returning to the old account re-reads it.
  return { ...state, rows:state.rows.filter(options.canShow), loadMore };
}
