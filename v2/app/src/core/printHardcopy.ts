// v2/app/src/core/printHardcopy.ts
// 대회 현장 오프라인 비상 대비 하드카피 4종 인쇄 생성기
// 1) A4 예선 조별리그 기록지 (2조/페이지, 3인 풀리그 매트릭스 + 경기 스코어·서명란)
// 2) 본선 토너먼트 벽보 대진표 (A3/A4 가로, 64강=2장 / 128강=4장 자동 분할 인쇄)
// 3) 동호회별 접수·체크인부 (A4 세로, 참가비·기념품·서명 체크박스)
// 4) 체육관 부착용 대형 QR 안내 포스터 (A4 1장)

import {
  buildMainBracket,
  computeGroupStandings,
  getGroupMatchPairs,
  type DaejeonTournamentDataset,
  type GroupMatchScore,
  type RawDivision,
} from './tournamentEngine';

function esc(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openPrintWindow(title: string, htmlBody: string, pageCss: string) {
  const win = window.open('', '_blank', 'width=1100,height=820');
  if (!win) {
    alert('팝업이 차단되었습니다. 브라우저 주소창 우측에서 팝업을 허용한 뒤 다시 눌러주세요.');
    return;
  }

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>${esc(title)}</title>
<style>
  ${pageCss}
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
    color: #0f172a;
    background: #e2e8f0;
  }
  .print-toolbar {
    position: sticky;
    top: 0;
    z-index: 100;
    background: #0f172a;
    color: #fff;
    padding: 10px 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
    font-weight: 700;
  }
  .print-toolbar button {
    background: #22c55e;
    color: #052e16;
    border: none;
    padding: 8px 16px;
    border-radius: 8px;
    font-weight: 900;
    font-size: 13px;
    cursor: pointer;
  }
  .print-toolbar button.close-btn {
    background: #334155;
    color: #fff;
    margin-left: 6px;
  }
  .sheet {
    background: #fff;
    margin: 14px auto;
    box-shadow: 0 4px 18px rgba(15, 23, 42, 0.14);
    page-break-after: always;
    break-after: page;
  }
  .sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  @media print {
    body { background: #fff; }
    .print-toolbar { display: none !important; }
    .sheet {
      margin: 0 !important;
      box-shadow: none !important;
    }
  }
</style>
</head>
<body>
  <div class="print-toolbar">
    <span>🖨️ ${esc(title)} — 인쇄 설정에서 "배경 그래픽"을 켜면 가장 선명하게 출력됩니다.</span>
    <div>
      <button onclick="window.print()">🖨️ 지금 인쇄 / PDF 저장</button>
      <button class="close-btn" onclick="window.close()">닫기</button>
    </div>
  </div>
  ${htmlBody}
</body>
</html>`);
  win.document.close();
}

// =============================================================================
// 1. 예선 조별리그 기록지 (A4 세로 2조/장 또는 A4 가로 2×2 4조/장 · 5판3선승/3판2선승 세트별 점수칸!)
// =============================================================================
export type PrintMatchFormat = 'bo5' | 'bo3';

export function printGroupScoresheets(
  tournamentTitle: string,
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>,
  includeCurrentScores: boolean,
  groupsPerPage: 2 | 4 = 2,
  matchFormat: PrintMatchFormat = 'bo5'
) {
  const pages: string[] = [];
  const groups = division.groups;
  const isFour = groupsPerPage === 4;
  const setCount = matchFormat === 'bo3' ? 3 : 5;
  const formatLabel = matchFormat === 'bo3' ? '3판 2선승' : '5판 3선승';

  for (let i = 0; i < groups.length; i += groupsPerPage) {
    const chunk = groups.slice(i, i + groupsPerPage);
    const cardsHtml = chunk
      .map((g) => {
        const pairs = getGroupMatchPairs(g);
        const stInfo = includeCurrentScores ? computeGroupStandings(g, groupScores) : null;
        const n = g.entries.length;

        const matrixRows = g.entries
          .map((e, rIdx) => {
            const rosterHtml =
              division.eventType === 'team' && e.roster?.length
                ? `<div style="font-size:${isFour ? '7px' : '8.5px'};color:#475569;margin-top:1px;">${esc(
                    e.roster.map((m) => `${m.name}${m.grade ? `(${m.grade.replace('부', '')})` : ''}`).join('·')
                  )}</div>`
                : `<div style="font-size:${isFour ? '7.5px' : '9px'};color:#475569;">${esc(e.club)}</div>`;

            const cells = g.entries
              .map((_, cIdx) => {
                if (rIdx === cIdx) {
                  return `<td style="background:#e2e8f0;text-align:center;color:#94a3b8;">╲</td>`;
                }
                let cellText = '';
                if (includeCurrentScores) {
                  const key = rIdx < cIdx ? `${g.groupNo}:${rIdx}-${cIdx}` : `${g.groupNo}:${cIdx}-${rIdx}`;
                  const sc = groupScores[key];
                  if (sc) {
                    const my = rIdx < cIdx ? sc.s1 : sc.s2;
                    const op = rIdx < cIdx ? sc.s2 : sc.s1;
                    cellText = `<b>${my}:${op}</b>`;
                  }
                }
                return `<td style="text-align:center;font-size:${isFour ? '9px' : '11.5px'};">${cellText}</td>`;
              })
              .join('');

            const st = stInfo?.standings.find((x) => x.entry.id === e.id);
            const wlText = st && st.played > 0 ? `${st.wins}승${st.losses}패` : '';
            const rankText = st?.rank ? `${st.rank}위` : '';

            return `
              <tr>
                <td style="text-align:center;font-weight:900;width:${isFour ? '16px' : '24px'};">${rIdx + 1}</td>
                <td style="padding:${isFour ? '1.5px 4px' : '3.5px 6px'};">
                  <div style="font-weight:900;font-size:${isFour ? '9.5px' : '12px'};line-height:1.15;">${esc(e.name)} <span style="font-size:${isFour ? '8px' : '10px'};color:#1d4ed8;">${esc(e.grade)}</span></div>
                  ${rosterHtml}
                </td>
                ${cells}
                <td style="text-align:center;width:${isFour ? '34px' : '52px'};font-weight:800;font-size:${isFour ? '8.5px' : '10.5px'};">${wlText}</td>
                <td style="text-align:center;width:${isFour ? '24px' : '40px'};font-weight:900;font-size:${isFour ? '9.5px' : '12px'};">${rankText}</td>
              </tr>`;
          })
          .join('');

        const setHeaders = Array.from(
          { length: setCount },
          (_, s) =>
            `<th style="padding:${isFour ? '1.5px 1px' : '2.5px 2px'};width:${
              isFour ? (setCount === 5 ? '30px' : '44px') : setCount === 5 ? '50px' : '74px'
            };">${s + 1}세트</th>`
        ).join('');

        const emptySetCells = Array.from(
          { length: setCount },
          () => `<td style="text-align:center;height:${isFour ? '13.5px' : '21px'};"></td>`
        ).join('');

        const matchRows = pairs
          .map((p, idx) => {
            const sc = includeCurrentScores ? groupScores[p.matchKey] : undefined;
            const sepBorder = idx < pairs.length - 1 ? 'border-bottom:1.8px solid #0f172a;' : '';
            const namePad = isFour ? '1px 4px' : '2.5px 6px';
            const nameFont = isFour ? '9px' : '11.5px';
            return `
              <tr>
                <td rowspan="2" style="text-align:center;font-weight:900;background:#f8fafc;width:${isFour ? '22px' : '36px'};${sepBorder}">${idx + 1}</td>
                <td style="padding:${namePad};font-weight:800;font-size:${nameFont};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${isFour ? '64px' : '105px'};">${esc(p.e1.name)}</td>
                ${emptySetCells}
                <td style="text-align:center;font-weight:900;font-size:${isFour ? '9.5px' : '12px'};width:${isFour ? '24px' : '38px'};background:#f8fafc;">${sc ? sc.s1 : ''}</td>
                <td rowspan="2" style="text-align:center;font-size:${isFour ? '7.5px' : '9.5px'};color:#94a3b8;width:${isFour ? '32px' : '54px'};${sepBorder}">(인)</td>
              </tr>
              <tr>
                <td style="padding:${namePad};font-weight:800;font-size:${nameFont};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:${isFour ? '64px' : '105px'};${sepBorder}">${esc(p.e2.name)}</td>
                ${Array.from(
                  { length: setCount },
                  () => `<td style="text-align:center;height:${isFour ? '13.5px' : '21px'};${sepBorder}"></td>`
                ).join('')}
                <td style="text-align:center;font-weight:900;font-size:${isFour ? '9.5px' : '12px'};background:#f8fafc;${sepBorder}">${sc ? sc.s2 : ''}</td>
              </tr>`;
          })
          .join('');

        return `
          <div style="border:${isFour ? '1.5px' : '2px'} solid #0f172a;border-radius:6px;padding:${isFour ? '5px 7px' : '10px 13px'};height:${isFour ? '94mm' : '132mm'};display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:${isFour ? '1.5px' : '2px'} solid #0f172a;padding-bottom:${isFour ? '2px' : '5px'};margin-bottom:${isFour ? '3.5px' : '7px'};">
                <div>
                  <div style="font-size:${isFour ? '7.5px' : '9.5px'};color:#475569;font-weight:700;">${esc(tournamentTitle)}</div>
                  <div style="font-size:${isFour ? '11px' : '14.5px'};font-weight:900;">${esc(division.title)} · <span style="background:#0f172a;color:#fff;padding:1px 6px;border-radius:4px;">${g.groupNo}조</span></div>
                </div>
                <div style="text-align:right;font-size:${isFour ? '8px' : '10.5px'};font-weight:800;">
                  <div>탁구대: 제 ___ 번</div>
                  <div style="font-size:${isFour ? '7px' : '9.5px'};color:#1d4ed8;margin-top:1px;">${formatLabel} · 상위 2${division.eventType === 'team' ? '팀' : '명'} 본선</div>
                </div>
              </div>

              <table style="width:100%;border-collapse:collapse;margin-bottom:${isFour ? '3.5px' : '7px'};font-size:${isFour ? '8.5px' : '10.5px'};" border="1">
                <thead>
                  <tr style="background:#f1f5f9;">
                    <th style="padding:${isFour ? '1.5px' : '3px'};">번</th>
                    <th style="padding:${isFour ? '1.5px 4px' : '3px 6px'};text-align:left;">${division.eventType === 'team' ? '팀명/명단' : '선수명/소속'}</th>
                    ${Array.from({ length: n }, (_, k) => `<th style="padding:${isFour ? '1.5px' : '3px'};width:${isFour ? '28px' : '48px'};">${k + 1}</th>`).join('')}
                    <th style="padding:${isFour ? '1.5px' : '3px'};">승패</th>
                    <th style="padding:${isFour ? '1.5px' : '3px'};">순위</th>
                  </tr>
                </thead>
                <tbody>${matrixRows}</tbody>
              </table>

              <table style="width:100%;border-collapse:collapse;font-size:${isFour ? '8px' : '10.5px'};" border="1">
                <thead>
                  <tr style="background:#f1f5f9;">
                    <th style="padding:${isFour ? '1.5px' : '2.5px'};">경기</th>
                    <th style="padding:${isFour ? '1.5px 4px' : '2.5px 6px'};text-align:left;">선수명</th>
                    ${setHeaders}
                    <th style="padding:${isFour ? '1.5px' : '2.5px'};">세트</th>
                    <th style="padding:${isFour ? '1.5px' : '2.5px'};">서명</th>
                  </tr>
                </thead>
                <tbody>${matchRows}</tbody>
              </table>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;font-size:${isFour ? '7px' : '9.5px'};color:#475569;border-top:1px dashed #94a3b8;padding-top:${isFour ? '2px' : '4px'};">
              <span>※ 동률 시: 승자승 → 세트득실률 → 점수득실률 (종료 후 본부석 제출)</span>
              <span style="font-weight:800;color:#0f172a;">본부석 확인: (인)</span>
            </div>
          </div>`;
      })
      .join(isFour ? '' : '<div style="height:6mm;"></div>');

    if (isFour) {
      pages.push(`
        <div class="sheet" style="width:297mm;height:210mm;padding:7mm 8mm;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:5mm;">
          ${cardsHtml}
        </div>`);
    } else {
      pages.push(`
        <div class="sheet" style="width:210mm;min-height:297mm;padding:10mm 11mm;">
          ${cardsHtml}
        </div>`);
    }
  }

  openPrintWindow(
    `${division.title} 예선 조별 기록지 (${groups.length}개조 · ${formatLabel} · ${groupsPerPage}조/장)`,
    pages.join(''),
    `@page { size: A4 ${isFour ? 'landscape' : 'portrait'}; margin: 0; } table, th, td { border: 1px solid #334155; }`
  );
}

// =============================================================================
// 2. 본선 토너먼트 벽보 대진표 (A3/A4 가로 · 64강=2장 / 128강=4장 자동 분할)
// =============================================================================
export function printMainBracketWallSheet(
  tournamentTitle: string,
  division: RawDivision,
  groupScores: Record<string, GroupMatchScore>,
  bracketScores: Record<string, GroupMatchScore>,
  includeCurrentScores: boolean
) {
  const bracket = buildMainBracket(
    division,
    includeCurrentScores ? groupScores : {},
    includeCurrentScores ? bracketScores : {}
  );

  const B = bracket.bracketSize;
  // 32강 이하 = 1장, 64강 = 2장(각 32명), 128강 = 4장(각 32명)
  const chunkCount = B <= 32 ? 1 : B / 32;
  const r1PerChunk = bracket.rounds[0].matches.length / chunkCount;
  // 각 분할 장에 표시할 라운드 수 (최대 5라운드: 32->16->8->4->결승 또는 구역 우승자까지)
  const roundsPerChunk = Math.min(bracket.rounds.length, Math.log2(r1PerChunk * 2));

  const pages: string[] = [];

  for (let c = 0; c < chunkCount; c++) {
    const startIdx = c * r1PerChunk;
    const chunkLabel =
      chunkCount === 1
        ? `전체 본선 ${B}강`
        : `${B}강 — ${c + 1}/${chunkCount}구역 (${startIdx * 2 + 1}번 ~ ${(startIdx + r1PerChunk) * 2}번 시드)`;

    const CARD_W = 165;
    const CARD_H = 44;
    const UNIT_H = 52;
    const CONN_W = 24;
    const totalH = r1PerChunk * UNIT_H;
    const totalW = roundsPerChunk * (CARD_W + CONN_W) + 120;

    const getCy = (rIdx: number, localMIdx: number) =>
      (localMIdx + 0.5) * Math.pow(2, rIdx) * UNIT_H;
    const getX = (rIdx: number) => rIdx * (CARD_W + CONN_W);

    const svgPaths: string[] = [];
    const cardsHtml: string[] = [];
    const headersHtml: string[] = [];

    for (let rIdx = 0; rIdx < roundsPerChunk; rIdx++) {
      const round = bracket.rounds[rIdx];
      const mCount = r1PerChunk / Math.pow(2, rIdx);
      const mStart = c * mCount;

      headersHtml.push(
        `<div style="position:absolute;left:${getX(rIdx)}px;top:0;width:${CARD_W}px;height:24px;background:#0f172a;color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;border-radius:4px;">${esc(round.roundName)}</div>`
      );

      for (let localM = 0; localM < mCount; localM++) {
        const m = round.matches[mStart + localM];
        const cy = getCy(rIdx, localM);
        const top = 30 + cy - CARD_H / 2;
        const left = getX(rIdx);

        const s1Name = m.slot1.isBye
          ? 'BYE (부전승)'
          : m.slot1.entry
          ? `${m.slot1.entry.name} ${m.slot1.entry.grade}`
          : m.slot1.label;
        const s2Name = m.slot2.isBye
          ? 'BYE (부전승)'
          : m.slot2.entry
          ? `${m.slot2.entry.name} ${m.slot2.entry.grade}`
          : m.slot2.label;

        const sc1 = m.score ? String(m.score.s1) : '';
        const sc2 = m.score ? String(m.score.s2) : '';

        cardsHtml.push(`
          <div style="position:absolute;left:${left}px;top:${top}px;width:${CARD_W}px;height:${CARD_H}px;border:1.5px solid #0f172a;background:#fff;display:flex;flex-direction:column;justify-content:space-between;font-size:10.5px;">
            <div style="flex:1;padding:0 6px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #94a3b8;${m.winner === m.slot1 ? 'background:#fef3c7;font-weight:900;' : ''}">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s1Name)}</span>
              <span style="font-weight:900;margin-left:4px;">${esc(sc1)}</span>
            </div>
            <div style="flex:1;padding:0 6px;display:flex;align-items:center;justify-content:space-between;${m.winner === m.slot2 ? 'background:#fef3c7;font-weight:900;' : ''}">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(s2Name)}</span>
              <span style="font-weight:900;margin-left:4px;">${esc(sc2)}</span>
            </div>
          </div>`);
      }

      if (rIdx < roundsPerChunk - 1) {
        const nextCount = mCount / 2;
        const x1 = getX(rIdx) + CARD_W;
        const xMid = x1 + CONN_W / 2;
        const x2 = getX(rIdx + 1);
        for (let nm = 0; nm < nextCount; nm++) {
          const y1 = getCy(rIdx, nm * 2);
          const y2 = getCy(rIdx, nm * 2 + 1);
          const yMid = (y1 + y2) / 2;
          svgPaths.push(
            `<path d="M ${x1} ${y1} H ${xMid} V ${y2} H ${x1} M ${xMid} ${yMid} H ${x2}" fill="none" stroke="#334155" stroke-width="1.3" />`
          );
        }
      }
    }

    // 구역 우승자 / 최종 우승자 박스
    const lastCy = getCy(roundsPerChunk - 1, 0);
    const outX = getX(roundsPerChunk);
    const lx1 = getX(roundsPerChunk - 1) + CARD_W;
    svgPaths.push(`<line x1="${lx1}" y1="${lastCy}" x2="${outX}" y2="${lastCy}" stroke="#0f172a" stroke-width="1.6" />`);
    const outTitle = chunkCount === 1 ? '🏆 최종 우승' : `${c + 1}구역 대표`;
    headersHtml.push(
      `<div style="position:absolute;left:${outX}px;top:0;width:110px;height:24px;background:#d97706;color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;border-radius:4px;">${outTitle}</div>`
    );
    cardsHtml.push(
      `<div style="position:absolute;left:${outX}px;top:${30 + lastCy - 22}px;width:110px;height:44px;border:2px solid #0f172a;background:#fffbeb;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;">${
        chunkCount === 1 && bracket.champion?.entry ? esc(bracket.champion.entry.name) : ''
      }</div>`
    );

    const scale = Math.min(1, 1020 / totalW, 650 / (totalH + 34));

    pages.push(`
      <div class="sheet" style="width:297mm;height:210mm;padding:8mm 10mm;overflow:hidden;">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f172a;padding-bottom:5px;margin-bottom:8px;">
          <div>
            <div style="font-size:11px;color:#475569;font-weight:700;">${esc(tournamentTitle)}</div>
            <div style="font-size:17px;font-weight:900;">🏆 ${esc(division.title)} · ${esc(chunkLabel)}</div>
          </div>
          <div style="font-size:10.5px;color:#475569;font-weight:700;">ITTF 표준 시드 · 같은 조 결승 전 재대결 회피</div>
        </div>
        <div style="position:relative;width:${totalW * scale}px;height:${(totalH + 34) * scale}px;">
          <div style="position:relative;width:${totalW}px;height:${totalH + 34}px;transform:scale(${scale});transform-origin:top left;">
            ${headersHtml.join('')}
            <svg width="${totalW}" height="${totalH}" style="position:absolute;left:0;top:30px;">
              ${svgPaths.join('')}
            </svg>
            ${cardsHtml.join('')}
          </div>
        </div>
      </div>`);
  }

  openPrintWindow(
    `${division.title} 본선 ${B}강 벽보 대진표 (${chunkCount}장)`,
    pages.join(''),
    `@page { size: A4 landscape; margin: 0; }`
  );
}

// =============================================================================
// 3. 동호회별 접수·체크인부 (A4 세로 · 참가비/기념품/서명)
// =============================================================================
export function printClubCheckinList(dataset: DaejeonTournamentDataset) {
  interface CheckRow {
    club: string;
    division: string;
    groupNo: number;
    name: string;
    grade: string;
    type: string;
  }

  const rows: CheckRow[] = [];
  for (const div of dataset.divisions) {
    for (const g of div.groups) {
      for (const e of g.entries) {
        const club =
          div.eventType === 'singles'
            ? e.club || '무소속'
            : e.name.replace(/[A-Za-z0-9]+$/, '').trim() || e.name;
        rows.push({
          club,
          division: div.title,
          groupNo: g.groupNo,
          name:
            div.eventType === 'team' && e.roster?.length
              ? `${e.name} (${e.roster.map((m) => m.name).join(', ')})`
              : e.name,
          grade: e.grade,
          type: div.eventType === 'team' ? '단체' : '단식',
        });
      }
    }
  }

  rows.sort((a, b) => a.club.localeCompare(b.club, 'ko') || a.name.localeCompare(b.name, 'ko'));

  const trs = rows
    .map(
      (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="font-weight:800;">${esc(r.club)}</td>
        <td>${esc(r.type)} · ${esc(r.division)}</td>
        <td style="text-align:center;font-weight:800;">${r.groupNo}조</td>
        <td style="font-weight:800;">${esc(r.name)}</td>
        <td style="text-align:center;">${esc(r.grade)}</td>
        <td style="text-align:center;">☐</td>
        <td style="text-align:center;">☐</td>
        <td></td>
      </tr>`
    )
    .join('');

  const html = `
    <div class="sheet" style="width:210mm;padding:10mm 10mm;page-break-after:auto;">
      <div style="border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">
        <div>
          <div style="font-size:11px;color:#475569;font-weight:700;">${esc(dataset.tournamentTitle)}</div>
          <div style="font-size:17px;font-weight:900;">📋 접수 데스크용 동호회별 체크인부 (총 ${rows.length.toLocaleString()}건)</div>
        </div>
        <div style="font-size:11px;color:#475569;font-weight:700;">동호회 가나다순 정렬</div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="width:32px;padding:5px;">No</th>
            <th style="width:110px;padding:5px;text-align:left;">동호회명</th>
            <th style="padding:5px;text-align:left;">참가 종목</th>
            <th style="width:40px;padding:5px;">조</th>
            <th style="padding:5px;text-align:left;">선수명 / 팀명</th>
            <th style="width:42px;padding:5px;">부수</th>
            <th style="width:42px;padding:5px;">참가비</th>
            <th style="width:42px;padding:5px;">기념품</th>
            <th style="width:54px;padding:5px;">서명</th>
          </tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
    </div>`;

  openPrintWindow(
    `${dataset.tournamentTitle} 동호회별 체크인부`,
    html,
    `@page { size: A4 portrait; margin: 10mm; }
     table, th, td { border: 1px solid #475569; }
     td { padding: 4px 5px; }
     thead { display: table-header-group; }
     tr { page-break-inside: avoid; }`
  );
}

// =============================================================================
// 4. 체육관 부착용 대형 QR 안내 포스터 (A4 1장)
// =============================================================================
export function printVenueQrPoster(tournamentTitle: string, liveUrl: string) {
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=12&data=${encodeURIComponent(
    liveUrl
  )}`;

  const html = `
    <div class="sheet" style="width:210mm;height:297mm;padding:18mm 16mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;">
      <div>
        <div style="display:inline-block;background:#0f172a;color:#fff;padding:6px 18px;border-radius:999px;font-size:15px;font-weight:900;margin-bottom:14px;">
          🏓 실시간 대진표 &amp; 경기 결과 안내
        </div>
        <h1 style="font-size:30px;font-weight:900;margin:0 0 10px 0;line-height:1.25;">${esc(tournamentTitle)}</h1>
        <p style="font-size:18px;color:#334155;font-weight:800;margin:0;">
          스마트폰으로 <span style="color:#2563eb;">내 조 번호 · 실시간 점수 · 본선 대진표</span>를 바로 확인하세요!
        </p>
      </div>

      <div style="border:4px solid #0f172a;border-radius:20px;padding:20px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.08);">
        <img src="${qrSrc}" alt="실시간 대진표 QR코드" style="width:290px;height:290px;display:block;" />
      </div>

      <div style="width:100%;background:#f8fafc;border:2px solid #cbd5e1;border-radius:16px;padding:18px 22px;text-align:left;">
        <div style="font-size:17px;font-weight:900;margin-bottom:10px;color:#0f172a;">📱 이용 방법 (설치 · 로그인 불필요)</div>
        <div style="font-size:15px;line-height:1.8;font-weight:700;color:#334155;">
          1. 스마트폰 <b>기본 카메라</b>로 위 QR코드를 비춰주세요.<br/>
          2. 상단 검색창에 <b>본인 이름 또는 동호회명</b>을 입력하면 배정 조로 바로 이동합니다.<br/>
          3. 본선 진출 여부와 대진표는 <b>실시간 자동 업데이트</b>됩니다.
        </div>
        <div style="margin-top:12px;padding-top:10px;border-top:1px dashed #94a3b8;font-size:12px;color:#64748b;word-break:break-all;">
          직접 접속 주소: <b>${esc(liveUrl)}</b>
        </div>
      </div>
    </div>`;

  openPrintWindow(
    `${tournamentTitle} 체육관 QR 포스터`,
    html,
    `@page { size: A4 portrait; margin: 0; }`
  );
}
