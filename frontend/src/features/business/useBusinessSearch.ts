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
    if (!requestKey) return;

    const cached = getCached(requestKey);
    if (cached && retrySeq === 0) {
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
      const anchorCenter = getCenterRef.current?.() ?? null;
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
          setCached(requestKey, entry);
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

  const activeState = requestKey && state.key === requestKey ? state : null;
  const cachedImmediate = requestKey && !activeState ? getCached(requestKey) : undefined;

  const items = activeState?.items ?? cachedImmediate?.items ?? [];
  const hasMore = activeState?.hasMore ?? cachedImmediate?.hasMore ?? false;
  const scanPaused = activeState?.scanPaused ?? cachedImmediate?.scanPaused ?? false;
  const nextCursor = activeState?.nextCursor ?? cachedImmediate?.nextCursor ?? null;
  const anchorCenter = activeState?.anchorCenter ?? cachedImmediate?.anchorCenter ?? null;
  const loading = Boolean(requestKey && !cachedImmediate && (!activeState || activeState.loading));
  const loadingMore = Boolean(activeState?.loadingMore);
  const error = activeState?.error ?? null;
  const capped = hasMore && items.length >= MAX_RESULTS;

  const loadMore = useCallback(() => {
    if (!requestKey || loading || loadingMore || !hasMore || !nextCursor || items.length >= MAX_RESULTS)
      return;
    loadMoreAbort.current?.abort();
    const controller = new AbortController();
    loadMoreAbort.current = controller;
    setState((prev) => (prev.key === requestKey ? { ...prev, loadingMore: true } : prev));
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
          setCached(requestKey, entry);
          return {
            ...prev,
            ...entry,
            loadingMore: false,
          };
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setState((prev) => (prev.key === requestKey ? { ...prev, loadingMore: false } : prev));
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
    loadMore,
    retry,
  };
}
