import { ActionSheetIOS, Alert } from 'react-native';

import type { useItinerary } from '@/hooks/use-itinerary';
import { MAX_DAYS, suggestDayCount } from '@/lib/days';

type Itinerary = ReturnType<typeof useItinerary>;

/** 일차와 관련된 확인창·선택창(일차 나누기, 일차 이동, 일차 삭제, 전체 삭제)을 담당한다. */
export function useDayActions(itinerary: Itinerary) {
  /** 며칠로 나눌지 묻고, 담은 장소 전체를 가까운 것끼리 묶어 일차를 새로 만든다. */
  const promptSplit = () => {
    const total = itinerary.totalPlaces;
    if (total < 2) {
      Alert.alert('장소가 부족해요', '일차를 나누려면 장소를 2곳 이상 담아 주세요.');
      return;
    }

    const maxDays = Math.min(MAX_DAYS, total);
    Alert.prompt(
      '일차 나누기',
      `담은 ${total}곳을 며칠로 나눌까요? (1~${maxDays}일)\n가까운 장소끼리 묶어 일차를 새로 구성하며, 지금의 일차 구성은 바뀝니다.`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '나누기',
          onPress: (text?: string) => {
            const days = Number.parseInt(text ?? '', 10);
            if (!Number.isInteger(days) || days < 1 || days > maxDays) {
              Alert.alert('일수를 확인해 주세요', `1 ~ ${maxDays} 사이의 숫자를 입력해 주세요.`);
              return;
            }
            void itinerary.splitIntoDays(days);
          },
        },
      ],
      'plain-text',
      String(suggestDayCount(total, itinerary.dayCount)),
      'number-pad',
    );
  };

  /** 지금 일차의 장소를 다른 일차로 옮길 곳을 고르게 한다. */
  const promptMoveToDay = (placeId: string) => {
    const targets = itinerary.days
      .map((_, index) => index)
      .filter((index) => index !== itinerary.activeDay);

    if (targets.length === 0) {
      Alert.alert('옮길 일차가 없어요', '일차 탭의 "＋ 일차 추가"로 먼저 일차를 만들어 주세요.');
      return;
    }

    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: '다른 일차로 이동',
        options: [...targets.map((index) => `${index + 1}일차로 이동`), '취소'],
        cancelButtonIndex: targets.length,
      },
      (buttonIndex: number) => {
        if (buttonIndex < targets.length) {
          itinerary.moveToDay(placeId, targets[buttonIndex]);
        }
      },
    );
  };

  /** 일차 삭제 확인. 그 일차에 담은 장소도 함께 사라진다. */
  const confirmRemoveDay = (index: number) => {
    if (itinerary.dayCount <= 1) {
      Alert.alert('삭제할 수 없어요', '마지막 일차는 삭제할 수 없어요.');
      return;
    }

    const count = itinerary.days[index]?.length ?? 0;
    Alert.alert(
      `${index + 1}일차 삭제`,
      count > 0
        ? `이 일차에 담은 ${count}곳도 함께 삭제됩니다.`
        : '이 일차를 삭제할까요?',
      [
        { text: '취소', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: () => itinerary.removeDay(index) },
      ],
    );
  };

  /** 전체 삭제 확인. 저장해 둔 일정은 그대로 남는다. */
  const confirmClear = () => {
    if (itinerary.totalPlaces === 0 && itinerary.dayCount <= 1) return;

    Alert.alert(
      '전체 삭제',
      `모든 일차(${itinerary.dayCount}일 · ${itinerary.totalPlaces}곳)를 비울까요?\n저장해 둔 일정은 그대로 남아요.`,
      [
        { text: '취소', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: itinerary.clearAll },
      ],
    );
  };

  return { promptSplit, promptMoveToDay, confirmRemoveDay, confirmClear };
}