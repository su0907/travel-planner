import { useRouter } from 'expo-router';
import React, { createContext, useContext, useRef, type ReactNode } from 'react';

import { useItinerary } from '@/hooks/use-itinerary';
import { useTripStorage } from '@/hooks/use-trip-storage';

type Itinerary = ReturnType<typeof useItinerary>;

const TripContext = createContext<Itinerary | null>(null);

/** 일정 상태를 모든 화면이 함께 쓰도록 앱 맨 위에서 한 번만 만든다. */
export function TripProvider({ children }: { children: ReactNode }) {
  const itinerary = useItinerary();
  return <TripContext.Provider value={itinerary}>{children}</TripContext.Provider>;
}

export function useTrip(): Itinerary {
  const value = useContext(TripContext);
  if (value === null) {
    throw new Error('TripProvider 안에서만 쓸 수 있어요.');
  }
  return value;
}

/** 저장해 둔 여행을 불러오고, 성공하면 편집 화면으로 이동하는 함수를 돌려준다. */
export function useOpenTrip(): (id: number) => Promise<void> {
  const itinerary = useTrip();
  const storage = useTripStorage(itinerary);
  const router = useRouter();
  const busy = useRef(false);

  // 여행 카드를 연달아 눌러도 편집 화면이 한 번만 열리게 한다. 불러오는 동안과 이동 직후 잠깐 잠근다.
  return async (id: number) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const loaded = await storage.loadTrip(id);
      if (loaded) router.push('/trip/edit');
    } finally {
      setTimeout(() => {
        busy.current = false;
      }, 800);
    }
  };
}