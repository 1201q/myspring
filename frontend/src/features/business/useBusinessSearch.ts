import { useCallback, useEffect, useRef, useState } from "react";
import { searchBusinesses, type Business, type SearchBoundary } from "../../data/business";
import type { BBox } from "../../data/placeSearch";

const DEBOUNCE_MS = 250;
const PAGE_SIZE = 20;
const MAX_RESULTS = 200;
const LRU_MAX_ENTRIES = 40;

type CacheEntry = {
  items: Business[];
  nextCursor: string | null;
  hasMore: boolean;
  /** The last scan ran out of pages before filling one: only the user may continue. */
  scanPaused: boolean;
  anchorCenter: [number, number] | null;
};

const searchCache = new Map<string, CacheEntry>();

function getCached(key: string): CacheEntry | undefined {
  const entry = searchCache.get(key);
  if (!entry) return undefined;
  // Refresh LRU recency.
  searchCache.delete(key);
  searchCache.set(key, entry);
  return entry;
}

function setCached(key: string, entry: CacheEntry) {
  if (searchCache.has(key)) searchCache.delete(key);
  searchCache.set(key, entry);
  if (searchCache.size > LRU_MAX_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
}

type SearchState = {
  key: string;
  items: Business[];
  nextCursor: string | null;
  hasMore: boolean;
  scanPaused: boolean;
  loading: boolean;
  loadingMore: boolean;
  moreFailed?: boolean;
  error: string | null;
  anchorCenter: [number, number] | null;
};

const EMPTY_STATE: SearchState = {
  key: "",
  items: [],
  nextCursor: null,
  hasMore: false,
  scanPaused: false,
  loading: false,
  loadingMore: false,
  error: null,
  anchorCenter: null,
};

export function useBusinessSearch(options: {
  enabled: boolean;
  query: string;
  includeClosed: boolean;
  bbox: BBox | null;
  boundary?: SearchBoundary | null;
  getMapCenter?: () => [number, number] | null;
}) {
  const { enabled, query, includeClosed, bbox, getMapCenter } = options;
  const bboxKey = JSON.stringify([bbox, options.boundary?.id]);
  const requestKey = enabled ? `${query}|${includeClosed ? "1" : "0"}|${bboxKey}` : "";

  const [state, setState] = useState<SearchState>(EMPTY_STATE);
  const [retrySeq, setRetrySeq] = useState(0);
  const bboxRef = useRef<BBox | null>(bbox);
  const boundaryRef = useRef(options.boundary);
  const getCenterRef = useRef(getMapCenter);
  const loadMoreAbort = useRef<AbortController | null>(null);
  useEffect(() => () => loadMoreAbort.current?.abort(), []);

  useEffect(() => {
    bboxRef.current = bbox;
    boundaryRef.current = options.boundary;
  }, [bbox, options.boundary]);

  useEffect(() => {
    getCenterRef.current = getMapCenter;
  }, [getMapCenter]);

  useEffect(() => {
    loadMoreAbort.current?.abort();
    loadMoreAbort.current = null;
    if (!requestKey) {
      queueMicrotask(() => setState(EMPTY_STATE));
      return;
    }

    const anchorCenter = getCenterRef.current?.() ?? null;
    const cached = getCached(requestKey);
    if (cached && JSON.stringify(cached.anchorCenter) === JSON.stringify(anchorCenter)) {
      const micro = Promise.resolve().then(() => {
        setState({
          key: requestKey,
          items: cached.items,
          nextCursor: cached.nextCursor,
          hasMore: cached.hasMore,
          scanPaused: cached.scanPaused,
          loading: false,
          loadingMore: false,
          error: null,
          anchorCenter: cached.anchorCenter,
        });
      });
      void micro;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setState((prev) => ({
        ...prev,
        key: requestKey,
        items: prev.key === requestKey ? prev.items : [],
        nextCursor: null,
        hasMore: false,
        scanPaused: false,
        loading: true,
        loadingMore: false,
        error: null,
        anchorCenter,
      }));
      searchBusinesses({
        q: query,
        includeClosed,
        bbox: bboxRef.current,
        boundary: boundaryRef.current,
        lng: anchorCenter?.[0] ?? null,
        lat: anchorCenter?.[1] ?? null,
        limit: PAGE_SIZE,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          const entry: CacheEntry = {
            items: res.items,
            nextCursor: res.nextCursor,
            hasMore: res.hasMore,
            scanPaused: res.hasMore && res.items.length < PAGE_SIZE,
            anchorCenter,
          };
          setState({
            key: requestKey,
            ...entry,
            loading: false,
            loadingMore: false,
            error: null,
          });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setState({
            key: requestKey,
            items: [],
            nextCursor: null,
            hasMore: false,
            scanPaused: false,
            loading: false,
            loadingMore: false,
            error: err instanceof Error ? err.message : "가게 검색에 실패했습니다.",
            anchorCenter,
          });
        });
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, query, includeClosed, retrySeq]);

  // Only committed results may change the shared LRU, including appended pages.
  useEffect(() => {
    if (!state.key || state.key !== requestKey || state.loading || state.loadingMore || state.error) return;
    const { items, nextCursor, hasMore, scanPaused, anchorCenter } = state;
    setCached(state.key, { items, nextCursor, hasMore, scanPaused, anchorCenter });
  }, [state, requestKey]);

  const activeState = requestKey && state.key === requestKey ? state : null;
  const items = activeState?.items ?? [];
  const hasMore = activeState?.hasMore ?? false;
  const scanPaused = activeState?.scanPaused ?? false;
  const nextCursor = activeState?.nextCursor ?? null;
  const anchorCenter = activeState?.anchorCenter ?? null;
  const loading = Boolean(requestKey && (!activeState || activeState.loading));
  const loadingMore = Boolean(activeState?.loadingMore);
  const error = activeState?.error ?? null;
  const capped = hasMore && items.length >= MAX_RESULTS;

  const loadMore = useCallback(() => {
    if (!requestKey || loading || loadingMore || !hasMore || !nextCursor || items.length >= MAX_RESULTS)
      return;
    if (loadMoreAbort.current) return;
    const controller = new AbortController();
    loadMoreAbort.current = controller;
    setState((prev) => (prev.key === requestKey ? { ...prev, loadingMore: true, moreFailed: false } : prev));
    searchBusinesses({
      q: query,
      includeClosed,
      bbox: bboxRef.current,
      boundary: boundaryRef.current,
      lng: anchorCenter?.[0] ?? null,
      lat: anchorCenter?.[1] ?? null,
      limit: PAGE_SIZE,
      cursor: nextCursor,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState((prev) => {
          if (prev.key !== requestKey) return prev;
          const seen = new Set(prev.items.map((item) => item.id));
          const merged = [...prev.items];
          for (const item of res.items) {
            if (!seen.has(item.id)) merged.push(item);
          }
          const entry: CacheEntry = {
            items: merged,
            nextCursor: res.nextCursor,
            hasMore: res.hasMore,
            scanPaused: res.hasMore && res.items.length < PAGE_SIZE,
            anchorCenter: prev.anchorCenter,
          };
          return {
            ...prev,
            ...entry,
            loadingMore: false,
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState((prev) => (prev.key === requestKey ? { ...prev, loadingMore: false, moreFailed: true } : prev));
      })
      .finally(() => {
        if (loadMoreAbort.current === controller) loadMoreAbort.current = null;
      });
  }, [requestKey, loading, loadingMore, hasMore, nextCursor, items.length, query, includeClosed, anchorCenter]);

  const retry = useCallback(() => {
    if (requestKey) searchCache.delete(requestKey);
    setRetrySeq((n) => n + 1);
  }, [requestKey]);

  return {
    items,
    loading,
    loadingMore,
    hasMore,
    scanPaused,
    capped,
    error,
    loadMore: activeState?.moreFailed ? undefined : loadMore,
    retryMore: activeState?.moreFailed ? loadMore : undefined,
    retry,
  };
}
