import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';

import { searchPlaces, type Place } from '@/lib/api';

/** 입력을 멈추고 이 시간(ms)이 지나면 자동으로 검색한다. 검색은 요금이 드는 호출이라 너무 짧게 하지 않는다. */
const DEBOUNCE_MS = 600;
/** 자동 검색을 시작하는 최소 글자 수 */
const MIN_AUTO_LENGTH = 2;
/** 기억해 둘 최근 검색어 수 */
const MAX_RECENT = 8;
const RECENT_KEY = 'recent_place_searches';
/** 같은 검색어의 결과를 기억해 둘 개수(이번 실행에서만) */
const MAX_CACHED = 30;

/**
 * 장소 검색 상태.
 * - 입력을 멈추면 자동으로 검색한다(글자가 2자 이상일 때). 검색 버튼·엔터는 바로 검색한다.
 * - 같은 검색어는 이미 받은 결과를 다시 쓴다(요금이 드는 호출을 아끼기 위해).
 * - 최근 검색어를 기기에 기억한다.
 */
export function usePlaceSearch() {
  const [query, setQueryRaw] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  const requestId = useRef(0);
  const cache = useRef(new Map<string, Place[]>());

  // 최근 검색어 불러오기(실패해도 검색은 된다)
  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(RECENT_KEY)
      .then((value) => {
        if (!alive || value === null) return;
        const parsed: unknown = JSON.parse(value);
        if (Array.isArray(parsed)) {
          setRecent(parsed.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENT));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const saveRecent = useCallback((next: string[]) => {
    setRecent(next);
    SecureStore.setItemAsync(RECENT_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const rememberQuery = useCallback(
    (q: string) => {
      setRecent((prev) => {
        const next = [q, ...prev.filter((item) => item !== q)].slice(0, MAX_RECENT);
        SecureStore.setItemAsync(RECENT_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [],
  );

  const removeRecent = useCallback(
    (q: string) => saveRecent(recent.filter((item) => item !== q)),
    [recent, saveRecent],
  );
  const clearRecent = useCallback(() => saveRecent([]), [saveRecent]);

  const run = useCallback(
    async (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      const id = ++requestId.current;

      const cached = cache.current.get(q);
      if (cached) {
        setResults(cached);
        setSearched(true);
        setError(null);
        setSearching(false);
        rememberQuery(q);
        return;
      }

      setSearching(true);
      setError(null);
      try {
        const found = await searchPlaces(q);
        if (id !== requestId.current) return;
        if (cache.current.size >= MAX_CACHED) {
          const oldest = cache.current.keys().next().value;
          if (oldest !== undefined) cache.current.delete(oldest);
        }
        cache.current.set(q, found);
        setResults(found);
        setSearched(true);
        rememberQuery(q);
      } catch (e) {
        if (id !== requestId.current) return;
        setResults([]);
        setError(e instanceof Error ? e.message : '알 수 없는 오류');
      } finally {
        if (id === requestId.current) setSearching(false);
      }
    },
    [rememberQuery],
  );

  const clearResults = useCallback(() => {
    requestId.current += 1; // 진행 중이던 검색 결과는 버린다
    setResults([]);
    setSearched(false);
    setError(null);
    setSearching(false);
  }, []);

  /** 검색어를 바꾼다. 비우면 결과도 함께 비운다. */
  const setQuery = useCallback(
    (text: string) => {
      setQueryRaw(text);
      if (text.trim().length === 0) clearResults();
    },
    [clearResults],
  );

  // 입력을 멈추면 자동으로 검색한다.
  useEffect(() => {
    const q = query.trim();
    if (q.length < MIN_AUTO_LENGTH) return;
    const timer = setTimeout(() => void run(q), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, run]);

  /** 지금 검색어로 바로 검색한다(검색 버튼·엔터). */
  const search = useCallback(() => {
    void run(query);
  }, [query, run]);

  /** 검색어를 이 글자로 바꾸고 바로 검색한다(최근 검색어·분류 칩). */
  const searchFor = useCallback(
    (text: string) => {
      setQueryRaw(text);
      void run(text);
    },
    [run],
  );

  /** 검색어와 결과를 모두 비운다. */
  const reset = useCallback(() => {
    setQueryRaw('');
    clearResults();
  }, [clearResults]);

  return {
    query,
    setQuery,
    results,
    searching,
    error,
    searched,
    search,
    searchFor,
    clearResults,
    reset,
    recent,
    removeRecent,
    clearRecent,
  };
}
