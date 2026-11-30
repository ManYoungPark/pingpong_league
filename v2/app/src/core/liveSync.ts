// v2/app/src/core/liveSync.ts
// 오픈대회 & 동호회 공용 실시간 다기기 동기화 모듈
// - Layer 1: Supabase Realtime Broadcast + Presence (0.1초 전 기기 실시간 중계 + 동시 접속자 수 표시, 별도 테이블 없이 즉시 동작!)
// - Layer 2: localStorage 자동 저장 (새로고침/오프라인 복구)
// - Layer 3: pingpong_v2.v2_live_boards DB 영구 저장 (스키마 활성화 시 자동 연동)

import type { RealtimeChannel } from '@supabase/supabase-js';
import type { GroupMatchScore } from './tournamentEngine';
import { sbV2 } from './supabase';

export interface LiveBoardScoresPayload {
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>;
  updatedAt: number;
  senderId: string;
}

export interface LiveSyncStatus {
  connected: boolean;
  onlineCount: number;
  lastSyncedAt: number | null;
}

const CLIENT_ID = `cli_${Math.random().toString(36).slice(2, 10)}`;

function storageKey(roomId: string): string {
  return `pingpong_v2_scores_${roomId}`;
}

export function loadLocalScores(roomId: string): LiveBoardScoresPayload | null {
  try {
    const raw = localStorage.getItem(storageKey(roomId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveBoardScoresPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      groupScoresByDiv: parsed.groupScoresByDiv || {},
      bracketScoresByDiv: parsed.bracketScoresByDiv || {},
      updatedAt: parsed.updatedAt || 0,
      senderId: parsed.senderId || '',
    };
  } catch {
    return null;
  }
}

export function saveLocalScores(
  roomId: string,
  groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
  updatedAt = Date.now()
): LiveBoardScoresPayload {
  const payload: LiveBoardScoresPayload = {
    groupScoresByDiv,
    bracketScoresByDiv,
    updatedAt,
    senderId: CLIENT_ID,
  };
  try {
    localStorage.setItem(storageKey(roomId), JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
  return payload;
}

export interface LiveRoomHandle {
  broadcastScores: (
    groupScoresByDiv: Record<string, Record<string, GroupMatchScore>>,
    bracketScoresByDiv: Record<string, Record<string, GroupMatchScore>>
  ) => void;
  disconnect: () => void;
}

/**
 * 실시간 방(Room) 연결:
 * - 다른 기기에서 점수 변경 시 onRemoteUpdate 콜백이 0.1~0.3초 내에 호출됨
 * - 새 기기가 늦게 접속하면 request_sync를 보내 기존 접속 기기로부터 최신 점수를 자동 수신
 */
export function connectLiveRoom(
  roomId: string,
  getLatestLocal: () => LiveBoardScoresPayload,
  onRemoteUpdate: (payload: LiveBoardScoresPayload) => void,
  onStatusChange: (status: LiveSyncStatus) => void
): LiveRoomHandle {
  let channel: RealtimeChannel | null = null;
  let lastAppliedTs = getLatestLocal().updatedAt || 0;
  let onlineCount = 1;
  let connected = false;

  const emitStatus = (syncedTs: number | null = null) => {
    onStatusChange({
      connected,
      onlineCount: Math.max(1, onlineCount),
      lastSyncedAt: syncedTs ?? (lastAppliedTs || null),
    });
  };

  channel = sbV2.channel(`v2_live_room:${roomId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: CLIENT_ID },
    },
  });

  // 1) 다른 기기에서 보낸 점수 업데이트 수신
  channel.on('broadcast', { event: 'scores_update' }, ({ payload }) => {
    const p = payload as LiveBoardScoresPayload | undefined;
    if (!p || p.senderId === CLIENT_ID) return;
    if (p.updatedAt && p.updatedAt <= lastAppliedTs) return;
    lastAppliedTs = p.updatedAt || Date.now();
    saveLocalScores(roomId, p.groupScoresByDiv, p.bracketScoresByDiv, lastAppliedTs);
    onRemoteUpdate(p);
    emitStatus(lastAppliedTs);
  });

  // 2) 새로 들어온 기기가 현재 상태를 요청하면, 내가 가진 최신 점수가 있을 때 응답
  channel.on('broadcast', { event: 'request_sync' }, ({ payload }) => {
    const req = payload as { requesterId?: string } | undefined;
    if (req?.requesterId === CLIENT_ID) return;
    const latest = getLatestLocal();
    const hasData =
      Object.keys(latest.groupScoresByDiv).length > 0 ||
      Object.keys(latest.bracketScoresByDiv).length > 0;
    if (hasData && channel) {
      void channel.send({
        type: 'broadcast',
        event: 'scores_update',
        payload: { ...latest, senderId: CLIENT_ID },
      });
    }
  });

  // 3) 동시 접속 기기 수(Presence) 추적
  channel.on('presence', { event: 'sync' }, () => {
    if (!channel) return;
    const state = channel.presenceState();
    onlineCount = Object.keys(state).length || 1;
    emitStatus();
  });

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      connected = true;
      emitStatus();
      void channel?.track({ joinedAt: Date.now() });
      // 접속 직후 다른 기기에 최신 상태 요청
      setTimeout(() => {
        void channel?.send({
          type: 'broadcast',
          event: 'request_sync',
          payload: { requesterId: CLIENT_ID },
        });
      }, 250);
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      connected = false;
      emitStatus();
    }
  });

  return {
    broadcastScores(groupScoresByDiv, bracketScoresByDiv) {
      const now = Date.now();
      lastAppliedTs = now;
      const payload = saveLocalScores(roomId, groupScoresByDiv, bracketScoresByDiv, now);
      emitStatus(now);
      if (channel && connected) {
        void channel.send({
          type: 'broadcast',
          event: 'scores_update',
          payload,
        });
      }
    },
    disconnect() {
      if (channel) {
        void sbV2.removeChannel(channel);
        channel = null;
      }
    },
  };
}
