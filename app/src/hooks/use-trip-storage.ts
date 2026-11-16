import { useState } from 'react';
import { Alert } from 'react-native';

import { createTrip, getTrip, updateTrip, type Place, type SaveDay, type TripPlace } from '@/lib/api';
import type { Days } from '@/lib/days';
import { trimTime } from '@/lib/schedule';
import type { useItinerary } from '@/hooks/use-itinerary';

type Itinerary = ReturnType<typeof useItinerary>;

const DEFAULT_TITLE = '내 여행';

/** 서버가 채워 준 장소 정보를 앱의 Place 로 바꾼다. 정보를 가져오지 못한 장소는 null. */
function toPlace(tripPlace: TripPlace | null | undefined): Place | null {
  if (
    !tripPlace ||
    !tripPlace.name ||
    tripPlace.latitude === null ||
    tripPlace.longitude === null
  ) {
    return null;
  }
  return {
    placeId: tripPlace.placeId,
    name: tripPlace.name,
    address: tripPlace.address ?? '',
    latitude: tripPlace.latitude,
    longitude: tripPlace.longitude,
  };
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '알 수 없는 오류';
}

/** 일정 저장/불러오기 흐름(제목 입력, 서버 호출, 안내 창)을 담당한다. 모든 일차를 함께 저장한다. */
export function useTripStorage(itinerary: Itinerary) {
  const [saving, setSaving] = useState(false);

  const doSave = async (rawTitle?: string) => {
    const title = (rawTitle ?? '').trim();
    if (!title) {
      Alert.alert('제목을 입력해 주세요.');
      return;
    }

    const saveDays: SaveDay[] = itinerary.days.map((day, index) => ({
      stops: day.map((p) => ({ placeId: p.placeId, dwellMinutes: p.dwellMinutes ?? null })),
      lodgingPlaceId: itinerary.lodgings[index]?.placeId ?? null,
    }));
    const info = {
      destination: itinerary.destination,
      startDate: itinerary.startDate,
      arrivalTime: itinerary.arrivalTime,
      departureTime: itinerary.departureTime,
      airportPlaceId: itinerary.airport?.placeId ?? null,
    };
    setSaving(true);
    try {
      const saved =
        itinerary.tripId !== null
          ? await updateTrip(itinerary.tripId, title, saveDays, info)
          : await createTrip(title, saveDays, info);
      itinerary.markSaved(saved.id, saved.title);
      Alert.alert(
        '저장했어요',
        `"${saved.title}" (${saveDays.length}일 · ${itinerary.totalPlaces}곳)`,
      );
    } catch (e) {
      Alert.alert('저장하지 못했어요', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  /** 제목 입력창(iOS)을 띄우고 저장한다. 이미 저장한 일정이면 덮어쓴다. */
  const promptSave = () => {
    if (itinerary.totalPlaces === 0) {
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
      itinerary.tripTitle ?? itinerary.destination ?? DEFAULT_TITLE,
    );
  };

  /** 저장해 둔 일정을 불러온다. 모든 일차를 그대로 복원한다. 불러왔으면 true. */
  const loadTrip = async (id: number): Promise<boolean> => {
    try {
      const detail = await getTrip(id);

      const sortedDays = [...detail.days].sort((a, b) => a.dayNumber - b.dayNumber);
      const loaded: Days = [];
      let missing = 0;
      for (const day of sortedDays) {
        const places: Place[] = [];
        for (const { place, dwellMinutes } of [...day.stops].sort((a, b) => a.order - b.order)) {
          if (place.name && place.latitude !== null && place.longitude !== null) {
            places.push({
              placeId: place.placeId,
              name: place.name,
              address: place.address ?? '',
              latitude: place.latitude,
              longitude: place.longitude,
              ...(dwellMinutes ? { dwellMinutes } : {}),
            });
          } else {
            missing += 1;
          }
        }
        loaded.push(places);
      }

      itinerary.loadDays(
        loaded,
        detail.id,
        detail.title,
        {
          destination: detail.destination ?? null,
          startDate: detail.startDate ?? null,
          arrivalTime: trimTime(detail.arrivalTime),
          departureTime: trimTime(detail.departureTime),
          airportPlaceId: detail.airportPlace?.placeId ?? null,
        },
        {
          airport: toPlace(detail.airportPlace),
          lodgings: sortedDays.map((day) => toPlace(day.lodgingPlace)),
        },
      );

      if (missing > 0) {
        Alert.alert(
          '일부 장소를 불러오지 못했어요',
          `${missing}곳은 장소 정보를 가져올 수 없어 제외했습니다.`,
        );
      }
      return true;
    } catch (e) {
      Alert.alert('불러오지 못했어요', errorMessage(e));
      return false;
    }
  };

  return { saving, promptSave, loadTrip };
}