import { useState } from 'react';
import { Alert } from 'react-native';

import { createTrip, getTrip, updateTrip, type Place } from '@/lib/api';
import type { useItinerary } from '@/hooks/use-itinerary';

type Itinerary = ReturnType<typeof useItinerary>;

const DEFAULT_TITLE = '오키나와 여행';

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/** 일정 저장/불러오기 흐름(제목 입력, 서버 호출, 안내 창)을 담당한다. */
export function useTripStorage(itinerary: Itinerary) {
  const [saving, setSaving] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  const openList = () => setListOpen(true);
  const closeList = () => setListOpen(false);

  const doSave = async (rawTitle?: string) => {
    const title = (rawTitle ?? '').trim();
    if (!title) {
      Alert.alert('제목을 입력해 주세요.');
      return;
    }

    const placeIds = itinerary.places.map((p) => p.placeId);
    setSaving(true);
    try {
      const saved =
        itinerary.tripId !== null
          ? await updateTrip(itinerary.tripId, title, placeIds)
          : await createTrip(title, placeIds);
      itinerary.markSaved(saved.id, saved.title);
      Alert.alert('저장했어요', `"${saved.title}" (${placeIds.length}곳)`);
    } catch (e) {
      Alert.alert('저장하지 못했어요', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  /** 제목 입력창(iOS)을 띄우고 저장한다. 이미 저장한 일정이면 덮어쓴다. */
  const promptSave = () => {
    if (itinerary.places.length === 0) {
      Alert.alert('저장할 장소가 없어요', '먼저 장소를 담아 주세요.');
      return;
    }

    Alert.prompt(
      '일정 저장',
      itinerary.tripId !== null
        ? '저장해 둔 일정을 덮어씁니다. 제목을 바꿀 수도 있어요.'
        : '일정 제목을 입력해 주세요.',
      [
        { text: '취소', style: 'cancel' },
        { text: '저장', onPress: (text?: string) => void doSave(text) },
      ],
      'plain-text',
      itinerary.tripTitle ?? DEFAULT_TITLE,
    );
  };

  /** 저장해 둔 일정을 불러온다. (지금은 1일차만 사용) */
  const loadTrip = async (id: number) => {
    try {
      const detail = await getTrip(id);
      const stops = detail.days[0]?.stops ?? [];

      const loaded: Place[] = [];
      let missing = 0;
      for (const { place } of stops) {
        if (place.name && place.latitude !== null && place.longitude !== null) {
          loaded.push({
            placeId: place.placeId,
            name: place.name,
            address: place.address ?? '',
            latitude: place.latitude,
            longitude: place.longitude,
          });
        } else {
          missing += 1;
        }
      }

      itinerary.loadPlaces(loaded, detail.id, detail.title);
      closeList();

      if (missing > 0) {
        Alert.alert(
          '일부 장소를 불러오지 못했어요',
          `${missing}곳은 장소 정보를 가져올 수 없어 제외했습니다.`,
        );
      }
    } catch (e) {
      Alert.alert('불러오지 못했어요', errorMessage(e));
    }
  };

  return { saving, listOpen, openList, closeList, promptSave, loadTrip };
}