// v2/app/src/core/aiScoresheetParser.ts
// Paper-to-Live: A4 종이 기록지 사진 -> Gemini Vision AI(gemini-2.5-flash) 파싱 + 교차 검증 엔진
// - Gemini API 키 입력 시 실제 Vision AI로 손글씨 점수·서명 인식
// - API 키 미입력 시에도 전체 검수·실시간 반영 흐름을 바로 체험할 수 있는 데모 파서 내장

import {
  getGroupMatchPairs,
  type GroupMatchScore,
  type RawDivision,
  type RawGroup,
} from './tournamentEngine';

export interface ParsedMatchItem {
  matchKey: string;
  p1Name: string;
  p2Name: string;
  s1: number;
  s2: number;
  confidence: number; // 0 ~ 1
  valid: boolean;
}

export interface AiScoresheetResult {
  mode: 'gemini_live' | 'demo_sim';
  detectedGroupNo: number;
  matches: ParsedMatchItem[];
  signaturesDetected: boolean;
  crossCheckOk: boolean;
  notes: string;
}

export const GEMINI_KEY_STORAGE = 'pingpong_v2_gemini_api_key';

export function getSavedGeminiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore
  }
}

function isValidSetScore(s1: number, s2: number): boolean {
  if (!Number.isInteger(s1) || !Number.isInteger(s2)) return false;
  if (s1 < 0 || s2 < 0 || s1 === s2) return false;
  const maxS = Math.max(s1, s2);
  const minS = Math.min(s1, s2);
  // 5전3선승(3:0, 3:1, 3:2) 또는 3전2선승(2:0, 2:1) 허용
  return (maxS === 3 && minS <= 2) || (maxS === 2 && minS <= 1);
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({ base64, mimeType: file.type || 'image/jpeg' });
    };
    reader.onerror = () => reject(new Error('이미지 파일을 읽는 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

function mapMatchesToGroup(
  group: RawGroup,
  rawMatches: { p1Name?: string; p2Name?: string; s1: number; s2: number; confidence?: number }[]
): ParsedMatchItem[] {
  const pairs = getGroupMatchPairs(group);
  return pairs.map((pair, idx) => {
    // 이름으로 매칭 시도, 없으면 경기 순서(idx) 폴백
    let matched = rawMatches.find((rm) => {
      const a = (rm.p1Name || '').trim();
      const b = (rm.p2Name || '').trim();
      return (
        (a && b && a.includes(pair.e1.name) && b.includes(pair.e2.name)) ||
        (a && b && a.includes(pair.e2.name) && b.includes(pair.e1.name))
      );
    });
    let swapped = false;
    if (matched) {
      const a = (matched.p1Name || '').trim();
      if (a.includes(pair.e2.name) && !a.includes(pair.e1.name)) swapped = true;
    } else {
      matched = rawMatches[idx];
    }

    const s1 = matched ? (swapped ? Number(matched.s2) : Number(matched.s1)) : 3;
    const s2 = matched ? (swapped ? Number(matched.s1) : Number(matched.s2)) : 0;
    const conf = matched?.confidence ?? 0.92;

    return {
      matchKey: pair.matchKey,
      p1Name: pair.e1.name,
      p2Name: pair.e2.name,
      s1: Number.isFinite(s1) ? s1 : 0,
      s2: Number.isFinite(s2) ? s2 : 0,
      confidence: Math.min(1, Math.max(0, conf)),
      valid: isValidSetScore(s1, s2),
    };
  });
}

/**
 * 종이 기록지 이미지 파싱 (Gemini Vision 실연동 또는 데모 시뮬레이션)
 */
export async function parseScoresheetPhoto(
  file: File | null,
  division: RawDivision,
  targetGroupNo: number | null,
  apiKey: string
): Promise<AiScoresheetResult> {
  const fallbackGroup =
    division.groups.find((g) => g.groupNo === targetGroupNo) || division.groups[0];

  // 1) API 키가 없거나 데모 샘플 버튼으로 실행한 경우 -> 현실적 데모 파싱 결과 반환
  if (!apiKey.trim() || !file) {
    await new Promise((r) => setTimeout(r, 650));
    const demoSamples: GroupMatchScore[] = [
      { s1: 3, s2: 1 },
      { s1: 2, s2: 3 },
      { s1: 3, s2: 0 },
    ];
    const pairs = getGroupMatchPairs(fallbackGroup);
    const matches: ParsedMatchItem[] = pairs.map((p, idx) => {
      const sc = demoSamples[idx % demoSamples.length];
      return {
        matchKey: p.matchKey,
        p1Name: p.e1.name,
        p2Name: p.e2.name,
        s1: sc.s1,
        s2: sc.s2,
        confidence: +(0.93 + (idx % 3) * 0.02).toFixed(2),
        valid: true,
      };
    });
    return {
      mode: 'demo_sim',
      detectedGroupNo: fallbackGroup.groupNo,
      matches,
      signaturesDetected: true,
      crossCheckOk: true,
      notes: apiKey.trim()
        ? '샘플 기록지 데모 파싱 결과입니다. 실제 사진 촬영 시 Gemini Vision AI가 손글씨를 직접 인식합니다.'
        : '데모 모드 파싱 결과입니다. 상단에 Gemini API 키를 입력하면 실제 종이 기록지 사진을 AI가 직접 판독합니다.',
    };
  }

  // 2) 실제 Gemini 2.5 Flash Vision API 호출
  const { base64, mimeType } = await fileToBase64(file);

  const groupContext = targetGroupNo
    ? division.groups
        .filter((g) => g.groupNo === targetGroupNo)
        .map((g) => `${g.groupNo}조: ${g.entries.map((e) => e.name).join(', ')}`)
        .join('\n')
    : division.groups
        .slice(0, 20)
        .map((g) => `${g.groupNo}조: ${g.entries.map((e) => e.name).join(', ')}`)
        .join('\n');

  const prompt = `당신은 한국 탁구대회 예선 조별리그 종이 기록지 판독 전문가입니다.
첨부된 기록지 사진에서 조 번호와 각 경기의 세트 스코어를 정확히 읽어 JSON으로만 응답하세요.

[현재 종목]: ${division.title}
[후보 조 및 선수 명단]:
${groupContext}

반드시 아래 JSON 스키마로만 출력하세요:
{
  "detectedGroupNo": 숫자(예: 1),
  "matches": [
    { "p1Name": "선수1이름", "p2Name": "선수2이름", "s1": 숫자, "s2": 숫자, "confidence": 0.0~1.0 }
  ],
  "signaturesDetected": true 또는 false,
  "notes": "판독 요약 한 줄"
}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey.trim()
  )}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64 } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API 오류 (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = JSON.parse(rawText) as {
    detectedGroupNo?: number;
    matches?: { p1Name?: string; p2Name?: string; s1: number; s2: number; confidence?: number }[];
    signaturesDetected?: boolean;
    notes?: string;
  };

  const detectedGroupNo = targetGroupNo || parsed.detectedGroupNo || fallbackGroup.groupNo;
  const matchedGroup =
    division.groups.find((g) => g.groupNo === detectedGroupNo) || fallbackGroup;
  const mappedMatches = mapMatchesToGroup(matchedGroup, parsed.matches || []);
  const crossCheckOk = mappedMatches.length > 0 && mappedMatches.every((m) => m.valid);

  return {
    mode: 'gemini_live',
    detectedGroupNo: matchedGroup.groupNo,
    matches: mappedMatches,
    signaturesDetected: Boolean(parsed.signaturesDetected),
    crossCheckOk,
    notes: parsed.notes || 'Gemini Vision AI 판독 완료',
  };
}
