// v2/app/src/components/tournament/usePinchZoom.ts
// 사진 앱 스타일 두 손가락 핀치 줌 커스텀 훅 (트리 대진표·조별표 등 모바일 확대/축소 공용)

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

interface UsePinchZoomOptions {
  scrollRef: RefObject<HTMLDivElement | null>;
  zoom: number;
  setZoom: (next: number) => void;
  minZoom?: number;
  maxZoom?: number;
  deps?: unknown[];
}

export function usePinchZoom({
  scrollRef,
  zoom,
  setZoom,
  minZoom = 0.35,
  maxZoom = 1.5,
  deps = [],
}: UsePinchZoomOptions) {
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let pinch: {
      startDist: number;
      startZoom: number;
      contentX: number;
      contentY: number;
    } | null = null;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        const curZoom = zoomRef.current;
        pinch = {
          startDist: Math.max(10, getTouchDist(t1, t2)),
          startZoom: curZoom,
          contentX: (el.scrollLeft + midX) / curZoom,
          contentY: (el.scrollTop + midY) / curZoom,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = getTouchDist(t1, t2);
        const rawZoom = pinch.startZoom * (dist / pinch.startDist);
        const nextZoom = Math.min(maxZoom, Math.max(minZoom, Math.round(rawZoom * 100) / 100));

        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        const cx = pinch.contentX;
        const cy = pinch.contentY;

        zoomRef.current = nextZoom;
        setZoom(nextZoom);

        requestAnimationFrame(() => {
          el.scrollLeft = Math.max(0, cx * nextZoom - midX);
          el.scrollTop = Math.max(0, cy * nextZoom - midY);
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinch = null;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRef, minZoom, maxZoom, setZoom, ...deps]);
}
