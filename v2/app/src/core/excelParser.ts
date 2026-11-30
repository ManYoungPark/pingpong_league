import * as XLSX from 'xlsx';
import type {
  DaejeonTournamentDataset,
  RawDivision,
  RawEntry,
  RosterMember,
} from './tournamentEngine';

function splitNameGrade(raw: string, defaultGrade = ''): [string, string] {
  const s = raw.trim();
  if (!s) return ['', defaultGrade];
  const m = s.match(/^(.+?)([sS]|[0-7]|희망)$/);
  if (m) {
    const nm = m[1].trim();
    const g = m[2].toUpperCase();
    if (g === 'S') return [nm, '선수부'];
    if (/^\d$/.test(g)) return [nm, `${g}부`];
    return [nm, g];
  }
  return [s, defaultGrade];
}

function inferDefaultGrade(divTitle: string): string {
  const m = divTitle.match(/(\d부|희망부|에이스)/);
  return m ? m[1] : '';
}

function cellStr(row: unknown[], idx: number): string {
  if (idx < 0 || idx >= row.length) return '';
  const v = row[idx];
  return v === null || v === undefined ? '' : String(v).trim();
}

export function parseTournamentExcel(
  buffer: ArrayBuffer,
  fileName: string
): DaejeonTournamentDataset {
  const wb = XLSX.read(buffer, { type: 'array' });
  const divisions: RawDivision[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    if (!rows.length) continue;

    const isTeamSheet = sheetName.includes('단체');
    const sheetGender: '남' | '여' = sheetName.includes('여') ? '여' : '남';

    if (isTeamSheet) {
      let curDiv: RawDivision | null = null;
      let r = 0;
      while (r < rows.length) {
        const row = rows[r] || [];
        // Check col 1 first (Daejeon standard), fallback to col 0
        const anchorIdx = cellStr(row, 1) ? 1 : 0;
        const label = cellStr(row, anchorIdx);

        if (label.includes('단체전') && label.includes('(')) {
          curDiv = {
            id: `upload-div-${divisions.length + 1}`,
            eventType: 'team',
            gender: label.includes('여자') || label.includes('여 ') ? '여' : '남',
            title: label,
            defaultGrade: inferDefaultGrade(label),
            groups: [],
          };
          divisions.push(curDiv);
          r += 1;
          continue;
        }

        const gm = label.match(/^(\d+)조$/);
        if (gm && curDiv) {
          const gno = Number(gm[1]);
          const nextRow = rows[r + 1] || [];
          const entries: RawEntry[] = [];
          for (let c = anchorIdx + 1; c < row.length; c++) {
            const teamName = cellStr(row, c);
            const rosterStr = cellStr(nextRow, c);
            if (teamName) {
              const roster: RosterMember[] = rosterStr
                .split(/\s+/)
                .filter(Boolean)
                .map((tok) => {
                  const [nm, gr] = splitNameGrade(tok, curDiv!.defaultGrade);
                  return { name: nm, grade: gr };
                })
                .filter((m) => Boolean(m.name));

              entries.push({
                id: `${curDiv.id}-g${gno}-t${entries.length + 1}`,
                name: teamName,
                club: teamName,
                grade: curDiv.defaultGrade,
                roster,
              });
            }
          }
          if (entries.length) {
            curDiv.groups.push({ groupNo: gno, entries });
          }
          r += 2;
          continue;
        }
        r += 1;
      }
    } else {
      let curDiv: RawDivision | null = null;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r] || [];
        const anchorIdx = cellStr(row, 1) ? 1 : 0;
        const label = cellStr(row, anchorIdx);
        if (!label) continue;

        // Division header row (e.g., "개인단식 남자 3~4부 (48명)")
        if (
          label.includes('개인단식') ||
          (label.includes('(') && label.includes('명') && !label.endsWith('조'))
        ) {
          curDiv = {
            id: `upload-div-${divisions.length + 1}`,
            eventType: 'singles',
            gender: label.includes('여자') || sheetGender === '여' ? '여' : '남',
            title: label,
            defaultGrade: inferDefaultGrade(label),
            groups: [],
          };
          divisions.push(curDiv);
          continue;
        }

        const gm = label.match(/^(\d+)조$/);
        if (gm) {
          // If a sheet has groups without an explicit header row, create one from sheet name
          if (!curDiv) {
            curDiv = {
              id: `upload-div-${divisions.length + 1}`,
              eventType: 'singles',
              gender: sheetGender,
              title: sheetName,
              defaultGrade: inferDefaultGrade(sheetName),
              groups: [],
            };
            divisions.push(curDiv);
          }
          const gno = Number(gm[1]);
          const entries: RawEntry[] = [];
          let c = anchorIdx + 1;
          while (c + 1 < row.length) {
            const club = cellStr(row, c);
            const pnameRaw = cellStr(row, c + 1);
            if (club || pnameRaw) {
              const [nm, gr] = splitNameGrade(pnameRaw, curDiv.defaultGrade);
              entries.push({
                id: `${curDiv.id}-g${gno}-p${entries.length + 1}`,
                name: nm || club,
                club,
                grade: gr,
              });
            }
            c += 2;
          }
          if (entries.length) {
            curDiv.groups.push({ groupNo: gno, entries });
          }
        }
      }
    }
  }

  const nonEmptyDivisions = divisions.filter((d) => d.groups.length > 0);
  if (nonEmptyDivisions.length === 0) {
    throw new Error(
      '조 편성 데이터(예: "1조", "2조" 형식)를 찾을 수 없습니다. 대전협회장배 형식의 대진표 엑셀 파일을 선택해 주세요.'
    );
  }

  const cleanTitle = fileName.replace(/\.(xlsx|xls)$/i, '').replace(/_/g, ' ');
  return {
    tournamentTitle: cleanTitle || '업로드된 탁구대회 대진표',
    matchDate: new Date().toISOString().slice(0, 10),
    location: '엑셀 업로드 데이터',
    divisions: nonEmptyDivisions,
  };
}
