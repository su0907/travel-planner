import { useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';

type PushTarget = Parameters<ReturnType<typeof useRouter>['push']>[0];

/** 화면 이동 버튼을 연달아 눌러도 한 번만 이동하게 하는 push. 이동 애니메이션이 끝날 때까지 잠근다. */
export function usePushOnce(): (target: PushTarget) => void {
  const router = useRouter();
  const busy = useRef(false);

  return useCallback(
    (target: PushTarget) => {
      if (busy.current) return;
      busy.current = true;
      router.push(target);
      setTimeout(() => {
        busy.current = false;
      }, 800);
    },
    [router],
  );
}
