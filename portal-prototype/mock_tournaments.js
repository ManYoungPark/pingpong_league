// portal-prototype/mock_tournaments.js
// 시·구 오픈대회 + 동호회 리그 통합 모바일 포털 프로토타입용 리얼 데이터

window.PORTAL_MOCK = {
    tournaments: [
        {
            id: "yuseong-15",
            status: "live", // live | open | finished
            category: "시·구 오픈대회",
            title: "제15회 대전 유성구청장배 생활체육 오픈탁구대회",
            date: "2026-11-30",
            location: "대전 유성종합스포츠센터",
            participants: 248,
            tablesTotal: 24,
            tablesActive: 21,
            progressPct: 76,
            progressLabel: "예선 완료 · 본선 16강/8강 진행 중",
            events: ["singles", "doubles", "mixed", "team"],
            fee: { singles: 20000, doubles: 30000, team: 60000 }
        },
        {
            id: "daedeok-43",
            status: "live",
            category: "동호회 리그",
            title: "대덕밸리 탁구동호회 제43회 금요리그",
            date: "2026-11-27",
            location: "대덕밸리 탁구장",
            participants: 20,
            tablesTotal: 6,
            tablesActive: 5,
            progressPct: 88,
            progressLabel: "상·하위 토너먼트 4강 진행 중",
            events: ["singles"],
            fee: { singles: 5000 }
        },
        {
            id: "daejeon-mayor-2026",
            status: "open",
            category: "시 대회",
            title: "2026 대전광역시장배 생활체육 탁구대회",
            date: "2026-12-13",
            location: "대전 한밭체육관",
            participants: 312,
            maxParticipants: 400,
            deadline: "2026-12-06 (D-6)",
            events: ["singles", "doubles", "mixed", "team"],
            fee: { singles: 25000, doubles: 40000, team: 80000 }
        },
        {
            id: "chungcheong-7",
            status: "open",
            category: "연합 오픈대회",
            title: "제7회 충청권 탁구장 연합 오픈대회",
            date: "2026-12-20",
            location: "세종 시민체육관",
            participants: 128,
            maxParticipants: 250,
            deadline: "2026-12-14 (D-14)",
            events: ["singles", "doubles", "team"],
            fee: { singles: 20000, doubles: 30000, team: 60000 }
        },
        {
            id: "daedeok-42",
            status: "finished",
            category: "동호회 리그",
            title: "대덕밸리 탁구동호회 제42회 금요리그",
            date: "2026-11-20",
            location: "대덕밸리 탁구장",
            participants: 15,
            summary: {
                upperWinner: "서상국 (대덕밸리)",
                upperRunnerUp: "박만영 (대덕밸리)",
                lowerWinner: "김홍석 (대덕밸리)"
            }
        },
        {
            id: "seogu-2026",
            status: "finished",
            category: "시·구 오픈대회",
            title: "2026 대전 서구청장배 생활체육 탁구대회",
            date: "2026-09-20",
            location: "대전 도솔다목적체육관",
            participants: 294,
            summary: {
                upperWinner: "유호성 (대덕밸리)",
                upperRunnerUp: "김진수 (둔산에이스)",
                teamWinner: "유성탁구클럽 A"
            }
        },
        {
            id: "yuseong-14",
            status: "finished",
            category: "시·구 오픈대회",
            title: "제14회 대전 유성구청장배 오픈탁구대회",
            date: "2026-06-14",
            location: "대전 유성종합스포츠센터",
            participants: 226,
            summary: {
                upperWinner: "박병재 (대덕밸리)",
                upperRunnerUp: "이영기 (대덕밸리)",
                teamWinner: "대덕밸리 A"
            }
        }
    ],

    // 선수 DB (검색·즐겨찾기·소속별 모아보기용)
    players: [
        {
            name: "박만영", club: "대덕밸리", grade: "1부", gender: "남",
            liveStatus: "calling", // playing | calling | waiting | eliminated | champion
            currentEvent: "남자 1~3부 단식 8강",
            tableNo: 12,
            nextMatch: "vs 김진수 (둔산에이스 · 1부)",
            handicap: "핸디 없음 (동부수)",
            waitInfo: "지금 12번 테이블로 입장해 주세요!",
            groupRecord: "예선 1조 2승 0패 (1위)",
            entries: ["남자 1~3부 단식 (8강)", "개인복식 · 파트너 서상국 (4강)", "단체전 대덕밸리A (8강)"],
            career: { tourneys: 42, winRate: "68.4%", titles: 5 }
        },
        {
            name: "서상국", club: "대덕밸리", grade: "3부", gender: "남",
            liveStatus: "playing",
            currentEvent: "남자 1~3부 단식 8강",
            tableNo: 7,
            nextMatch: "vs 정민호 (유성탁구클럽 · 2부)",
            handicap: "서상국 +1점 핸디",
            waitInfo: "7번 테이블 경기 진행 중 (현재 1:1)",
            groupRecord: "예선 3조 2승 1패 (2위)",
            entries: ["남자 1~3부 단식 (8강 진행 중)", "개인복식 · 파트너 박만영 (4강)", "단체전 대덕밸리A (8강)"],
            career: { tourneys: 41, winRate: "71.2%", titles: 8 }
        },
        {
            name: "유호성", club: "대덕밸리", grade: "1부", gender: "남",
            liveStatus: "waiting",
            currentEvent: "남자 1~3부 단식 4강 확정",
            tableNo: 3,
            nextMatch: "8강 승자 대기 중",
            handicap: "추후 확정",
            waitInfo: "약 15분 뒤 3번 테이블 예정",
            groupRecord: "예선 2조 2승 0패 (1위)",
            entries: ["남자 1~3부 단식 (4강 진출)", "단체전 대덕밸리A (8강)"],
            career: { tourneys: 38, winRate: "74.1%", titles: 6 }
        },
        {
            name: "이영기", club: "대덕밸리", grade: "3부", gender: "남",
            liveStatus: "playing",
            currentEvent: "혼합복식 8강",
            tableNo: 15,
            nextMatch: "vs 최동현·한지민 (세종스매시)",
            handicap: "합 7부 vs 합 9부 (상대 +2점)",
            waitInfo: "15번 테이블 경기 진행 중",
            groupRecord: "예선 4조 2승 0패 (1위)",
            entries: ["남자 1~3부 단식 (16강 탈락)", "혼합복식 · 파트너 이영숙 (8강 진행 중)", "단체전 대덕밸리A (8강)"],
            career: { tourneys: 35, winRate: "64.8%", titles: 3 }
        },
        {
            name: "이영숙", club: "대덕밸리", grade: "4부", gender: "여",
            liveStatus: "playing",
            currentEvent: "혼합복식 8강",
            tableNo: 15,
            nextMatch: "vs 최동현·한지민 (세종스매시)",
            handicap: "합 7부 vs 합 9부 (상대 +2점)",
            waitInfo: "15번 테이블 경기 진행 중",
            groupRecord: "여자 4~5부 예선 1조 1위",
            entries: ["여자 4~5부 단식 (4강 진출)", "혼합복식 · 파트너 이영기 (8강 진행 중)"],
            career: { tourneys: 40, winRate: "66.5%", titles: 7 }
        },
        {
            name: "박병재", club: "대덕밸리", grade: "1부", gender: "남",
            liveStatus: "waiting",
            currentEvent: "단체전 8강 대기",
            tableNo: 19,
            nextMatch: "대덕밸리A vs 유성탁구클럽A",
            handicap: "단체전 2단 1복",
            waitInfo: "전자 오더지 제출 대기 중",
            groupRecord: "단식 16강 진출",
            entries: ["남자 1~3부 단식 (16강)", "단체전 대덕밸리A (8강)"],
            career: { tourneys: 39, winRate: "62.0%", titles: 2 }
        },
        {
            name: "김홍석", club: "대덕밸리", grade: "6부", gender: "남",
            liveStatus: "calling",
            currentEvent: "남자 6~7부 단식 4강",
            tableNo: 21,
            nextMatch: "vs 오승환 (노은핑퐁 · 6부)",
            handicap: "핸디 없음 (동부수)",
            waitInfo: "지금 21번 테이블로 입장해 주세요!",
            groupRecord: "예선 6조 3승 0패 (1위)",
            entries: ["남자 6~7부 단식 (4강)"],
            career: { tourneys: 36, winRate: "54.2%", titles: 2 }
        },
        {
            name: "류계열", club: "대덕밸리", grade: "4부", gender: "남",
            liveStatus: "eliminated",
            currentEvent: "남자 4~5부 단식 16강 종료",
            tableNo: null,
            nextMatch: "단체전 B팀 응원 중",
            handicap: "-",
            waitInfo: "개인전 일정 종료",
            groupRecord: "예선 2조 2승 1패 (2위)",
            entries: ["남자 4~5부 단식 (16강)"],
            career: { tourneys: 33, winRate: "51.5%", titles: 1 }
        },
        {
            name: "김진수", club: "둔산에이스", grade: "1부", gender: "남",
            liveStatus: "calling",
            currentEvent: "남자 1~3부 단식 8강",
            tableNo: 12,
            nextMatch: "vs 박만영 (대덕밸리 · 1부)",
            handicap: "핸디 없음 (동부수)",
            waitInfo: "지금 12번 테이블로 입장해 주세요!",
            groupRecord: "예선 5조 2승 0패 (1위)",
            entries: ["남자 1~3부 단식 (8강)", "단체전 둔산에이스A (8강)"],
            career: { tourneys: 18, winRate: "72.0%", titles: 4 }
        },
        {
            name: "정민호", club: "유성탁구클럽", grade: "2부", gender: "남",
            liveStatus: "playing",
            currentEvent: "남자 1~3부 단식 8강",
            tableNo: 7,
            nextMatch: "vs 서상국 (대덕밸리 · 3부)",
            handicap: "서상국 +1점 핸디",
            waitInfo: "7번 테이블 경기 진행 중",
            groupRecord: "예선 7조 2승 0패 (1위)",
            entries: ["남자 1~3부 단식 (8강)", "단체전 유성탁구클럽A (8강)"],
            career: { tourneys: 24, winRate: "65.3%", titles: 2 }
        },
        {
            name: "강태훈", club: "유성탁구클럽", grade: "1부", gender: "남",
            liveStatus: "waiting",
            currentEvent: "단체전 8강 대기",
            tableNo: 19,
            nextMatch: "유성탁구클럽A vs 대덕밸리A",
            handicap: "단체전 2단 1복",
            waitInfo: "전자 오더지 제출 완료",
            groupRecord: "단식 8강 진출",
            entries: ["남자 1~3부 단식 (8강)", "단체전 유성탁구클럽A (8강)"],
            career: { tourneys: 29, winRate: "69.0%", titles: 3 }
        },
        {
            name: "오승환", club: "노은핑퐁", grade: "6부", gender: "남",
            liveStatus: "calling",
            currentEvent: "남자 6~7부 단식 4강",
            tableNo: 21,
            nextMatch: "vs 김홍석 (대덕밸리 · 6부)",
            handicap: "핸디 없음 (동부수)",
            waitInfo: "지금 21번 테이블로 입장해 주세요!",
            groupRecord: "예선 8조 2승 1패 (2위)",
            entries: ["남자 6~7부 단식 (4강)"],
            career: { tourneys: 12, winRate: "58.1%", titles: 1 }
        }
    ],

    // 단식 라운드별 매치 카드 (핀치 줌 없는 모바일 세로 카드)
    singlesMatches: {
        "예선": [
            { id: "S-G1-1", group: "1조", table: 1, status: "done", p1: "박만영", c1: "대덕밸리", g1: "1부", p2: "최성민", c2: "탄방탁구장", g2: "3부", score: "3 - 1", handicap: "최성민 +2점", winner: 1 },
            { id: "S-G1-2", group: "1조", table: 1, status: "done", p1: "박만영", c1: "대덕밸리", g1: "1부", p2: "이준호", c2: "노은핑퐁", g2: "2부", score: "3 - 0", handicap: "이준호 +1점", winner: 1 },
            { id: "S-G2-1", group: "2조", table: 3, status: "done", p1: "유호성", c1: "대덕밸리", g1: "1부", p2: "한상우", c2: "세종스매시", g2: "2부", score: "3 - 1", handicap: "한상우 +1점", winner: 1 },
            { id: "S-G3-1", group: "3조", table: 7, status: "done", p1: "서상국", c1: "대덕밸리", g1: "3부", p2: "윤재석", c2: "둔산에이스", g2: "2부", score: "3 - 2", handicap: "서상국 +1점", winner: 1 }
        ],
        "16강": [
            { id: "S-16-1", table: 4, status: "done", p1: "박만영", c1: "대덕밸리", g1: "1부", p2: "조현우", c2: "세종스매시", g2: "3부", score: "3 - 1", handicap: "조현우 +2점", winner: 1 },
            { id: "S-16-2", table: 5, status: "done", p1: "김진수", c1: "둔산에이스", g1: "1부", p2: "이영기", c2: "대덕밸리", g2: "3부", score: "3 - 2", handicap: "이영기 +2점", winner: 1 },
            { id: "S-16-3", table: 6, status: "done", p1: "서상국", c1: "대덕밸리", g1: "3부", p2: "박태수", c2: "노은핑퐁", g2: "2부", score: "3 - 1", handicap: "서상국 +1점", winner: 1 },
            { id: "S-16-4", table: 8, status: "done", p1: "유호성", c1: "대덕밸리", g1: "1부", p2: "신동엽", c2: "탄방탁구장", g2: "2부", score: "3 - 0", handicap: "신동엽 +1점", winner: 1 }
        ],
        "8강": [
            { id: "S-8-1", table: 12, status: "calling", p1: "박만영", c1: "대덕밸리", g1: "1부", p2: "김진수", c2: "둔산에이스", g2: "1부", score: "호출 중", handicap: "동부수 (0점)", winner: 0 },
            { id: "S-8-2", table: 7, status: "playing", p1: "서상국", c1: "대덕밸리", g1: "3부", p2: "정민호", c2: "유성탁구클럽", g2: "2부", score: "1 - 1", handicap: "서상국 +1점", winner: 0 },
            { id: "S-8-3", table: 3, status: "done", p1: "유호성", c1: "대덕밸리", g1: "1부", p2: "송기훈", c2: "세종스매시", g2: "2부", score: "3 - 1", handicap: "송기훈 +1점", winner: 1 },
            { id: "S-8-4", table: 9, status: "playing", p1: "강태훈", c1: "유성탁구클럽", g1: "1부", p2: "윤재석", c2: "둔산에이스", g2: "2부", score: "2 - 1", handicap: "윤재석 +1점", winner: 0 }
        ],
        "4강": [
            { id: "S-4-1", table: null, status: "waiting", p1: "8강 1경기 승자", c1: "-", g1: "", p2: "8강 2경기 승자", c2: "-", g2: "", score: "대기", handicap: "-", winner: 0 },
            { id: "S-4-2", table: 3, status: "waiting", p1: "유호성", c1: "대덕밸리", g1: "1부", p2: "8강 4경기 승자", c2: "-", g2: "", score: "대기", handicap: "-", winner: 0 }
        ],
        "결승": [
            { id: "S-F-1", table: 1, status: "waiting", p1: "4강 1경기 승자", c1: "-", g1: "", p2: "4강 2경기 승자", c2: "-", g2: "", score: "16:30 예정", handicap: "-", winner: 0 }
        ]
    },

    // 복식 매치 (합부수 & 핸디캡 자동 계산 시연)
    doublesMatches: [
        {
            id: "D-4-1", round: "4강", table: 14, status: "calling",
            t1: "박만영 · 서상국", c1: "대덕밸리", sum1: "합 4부 (1+3)",
            t2: "김진수 · 윤재석", c2: "둔산에이스", sum2: "합 3부 (1+2)",
            handicap: "대덕밸리 +1점 핸디", score: "호출 중", winner: 0
        },
        {
            id: "D-4-2", round: "4강", table: 16, status: "playing",
            t1: "강태훈 · 정민호", c1: "유성탁구클럽", sum1: "합 3부 (1+2)",
            t2: "최성민 · 신동엽", c2: "탄방탁구장", sum2: "합 5부 (3+2)",
            handicap: "탄방탁구장 +2점 핸디", score: "2 - 1", winner: 0
        },
        {
            id: "D-8-1", round: "8강", table: 15, status: "playing",
            t1: "이영기 · 이영숙", c1: "대덕밸리 (혼복)", sum1: "합 7부 (3+4)",
            t2: "최동현 · 한지민", c2: "세종스매시 (혼복)", sum2: "합 9부 (4+5)",
            handicap: "세종스매시 +2점 핸디", score: "1 - 1", winner: 0
        }
    ],

    // 단체전 데이터 (2단 1복 · 모바일 블라인드 전자 오더지 시연용)
    teamMatches: [
        {
            id: "T-8-1",
            round: "8강",
            format: "2단 1복 (3판 2선승)",
            table: 19,
            teamA: {
                name: "대덕밸리 A",
                roster: [
                    { name: "박만영", grade: "1부" },
                    { name: "유호성", grade: "1부" },
                    { name: "박병재", grade: "1부" },
                    { name: "서상국", grade: "3부" },
                    { name: "이영기", grade: "3부" }
                ]
            },
            teamB: {
                name: "유성탁구클럽 A",
                orderSubmitted: true, // 상대팀은 이미 블라인드 제출 완료 상태!
                order: {
                    m1: "강태훈 (1부)",
                    m2: "정민호 (2부) · 김도윤 (3부)",
                    m3: "정민호 (2부)"
                }
            }
        },
        {
            id: "T-8-2",
            round: "8강",
            format: "2단 1복 (3판 2선승)",
            table: 20,
            status: "done",
            teamAName: "둔산에이스 A",
            teamBName: "세종스매시 A",
            score: "2 - 1",
            details: [
                "1단식: 김진수(1부) 3-1 송기훈(2부)",
                "2복식: 윤재석·박철(합5부) 2-3 최동현·한상우(합6부)",
                "3단식: 윤재석(2부) 3-0 한상우(2부)"
            ]
        }
    ],

    // 24개 탁구대 실시간 현황 (코트 배정 & TV 전광판용)
    tables: Array.from({ length: 24 }, (_, i) => {
        const no = i + 1;
        if (no === 12) return { no, status: "calling", match: "단식 8강 · 박만영 vs 김진수", elapsed: "호출 1분" };
        if (no === 21) return { no, status: "calling", match: "6~7부 4강 · 김홍석 vs 오승환", elapsed: "호출 2분" };
        if (no === 14) return { no, status: "calling", match: "복식 4강 · 박만영·서상국 vs 김진수·윤재석", elapsed: "호출 중" };
        if (no === 7) return { no, status: "playing", match: "단식 8강 · 서상국 vs 정민호 (1:1)", elapsed: "12분" };
        if (no === 15) return { no, status: "playing", match: "혼복 8강 · 이영기·이영숙 vs 최동현·한지민", elapsed: "9분" };
        if (no === 19) return { no, status: "waiting", match: "단체 8강 · 대덕밸리A vs 유성A (오더 대기)", elapsed: "-" };
        if (no === 4 || no === 11 || no === 24) return { no, status: "free", match: "비어 있음 (다음 경기 자동 배정 가능)", elapsed: "-" };
        return { no, status: "playing", match: `부수별 본선 16강/8강 진행 중`, elapsed: `${(no * 3) % 14 + 4}분` };
    })
};
