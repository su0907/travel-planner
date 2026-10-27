import { useCallback, useState } from 'react';

import { searchPlaces, type Place } from '@/lib/api';

export function usePlaceSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const search = useCallback(async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    try {
      setResults(await searchPlaces(q));
      setSearched(true);
    } catch (e) {
      setResults([]);
      setError(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      setSearching(false);
    }
  }, [query]);

  const clearResults = useCallback(() => {
    setResults([]);
    setSearched(false);
    setError(null);
  }, []);

  /** 검색어와 결과를 모두 비운다(장소를 담은 뒤 호출). */
  const reset = useCallback(() => {
    setQuery('');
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
    clearResults,
    reset,
  };
}