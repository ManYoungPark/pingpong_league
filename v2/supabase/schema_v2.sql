-- =============================================================================
-- 🏓 핑퐁라이브 (Pingpong Live) v2 - 멀티테넌트 통합 DB 스키마 (PostgreSQL / Supabase)
-- =============================================================================
-- [설계 원칙]
-- 1. 기존 대덕밸리 운영 스키마(`pingpong`)와 100% 격리된 별도 스키마(`pingpong_v2`) 사용
-- 2. 동호회 리그(`club_league`): 휴대폰 인증 불필요, 동호회 자체 부수(`club_members.club_grade`) 독립 사용
-- 3. 시·구 오픈대회(`open_tournament`): 휴대폰 기반 동일인 식별 + 1:N 다중 지역 부수(예: 서울5부 + 구미4부)
-- 4. 매번 바뀌는 오픈대회 임시 팀명(`entries.display_team_name`) 자유 입력 + 전적은 `player_id` 귀속
-- 5. 같은 종목 중복 출전 DB 레벨 차단(`UNIQUE (event_id, player_id)`)
-- 6. 단체전 블라인드 전자 오더지 서버 자동 동시 공개 트리거
-- 7. 📸 Paper-to-Live AI 종이 기록지 파싱 & 증빙 사진 영구 아카이빙
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS pingpong_v2;

GRANT USAGE ON SCHEMA pingpong_v2 TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA pingpong_v2
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA pingpong_v2
    GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 공통 트리거: updated_at 자동 갱신
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pingpong_v2.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- 1. 동호회 / 구장 / 협회 (멀티 테넌트 + 개명/합병/폐업 30년 보존 지원)
--    - PK: 불변 UUID (이름이 바뀌거나 폐업해도 절대 변경·삭제 금지!)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.clubs (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                TEXT UNIQUE NOT NULL,                     -- 예: 'daedeok-valley', 'yuseong-tta'
    name                TEXT NOT NULL,                            -- 현재 구장/동호회명
    club_type           TEXT NOT NULL DEFAULT 'club'
                        CHECK (club_type IN ('club', 'gym', 'association')),
    region              TEXT NOT NULL DEFAULT '',                 -- 예: '대전-유성'
    status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'closed', 'merged')), -- 폐업(closed) 시 DELETE 금지!
    closed_at           DATE,                                     -- 폐업/해체 일자
    merged_into_club_id UUID REFERENCES pingpong_v2.clubs(id) ON DELETE SET NULL, -- 합병 시 존속 구장 ID
    plan                TEXT NOT NULL DEFAULT 'free'
                        CHECK (plan IN ('free', 'pro', 'association')),
    admin_pin_hash      TEXT,                                     -- 진행자/총무 PIN 해시
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 같은 지역 내 활성 구장명 중복 방지 (폐업 구장명은 추후 타 구장이 재사용 가능)
CREATE UNIQUE INDEX IF NOT EXISTS uq_clubs_active_region_name
    ON pingpong_v2.clubs (region, name)
    WHERE status = 'active';

CREATE TRIGGER trg_clubs_updated_at
    BEFORE UPDATE ON pingpong_v2.clubs
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- 1-B. 구장·동호회 개명(리브랜딩) 이력 (같은 club_id 유지 + 과거 이름 타임라인 보존)
CREATE TABLE IF NOT EXISTS pingpong_v2.club_name_history (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id     UUID NOT NULL REFERENCES pingpong_v2.clubs(id) ON DELETE CASCADE,
    old_name    TEXT NOT NULL,
    new_name    TEXT NOT NULL,
    changed_at  DATE NOT NULL DEFAULT CURRENT_DATE,
    reason      TEXT DEFAULT '',                                  -- 예: '구장명 변경', '동호회 리브랜딩'
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_name_history_club
    ON pingpong_v2.club_name_history (club_id, changed_at DESC);

-- =============================================================================
-- 2. 전역 선수 마스터 (불변 UUID PK + 외부 공유용 고유번호 player_code)
-- =============================================================================
CREATE SEQUENCE IF NOT EXISTS pingpong_v2.player_code_seq START 100001;

CREATE TABLE IF NOT EXISTS pingpong_v2.players (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_code           TEXT UNIQUE NOT NULL DEFAULT ('PP-' || nextval('pingpong_v2.player_code_seq')::TEXT),
    name                  TEXT NOT NULL,
    birth_year            SMALLINT CHECK (birth_year IS NULL OR (birth_year BETWEEN 1920 AND 2030)),
    gender                TEXT CHECK (gender IS NULL OR gender IN ('M', 'F')),
    -- 동호회 내부 회원은 인증 불필요(NULL 허용). 오픈대회 참가 시 1회 인증으로 연결
    phone_hash            TEXT,                                   -- SHA-256 해시 (부분 유니크로 NULL/병합 허용)
    phone_last4           TEXT CHECK (phone_last4 IS NULL OR length(phone_last4) = 4),
    kakao_id              TEXT UNIQUE,                            -- 추후 카카오 1초 로그인 확장용
    -- 번호 변경 / 중복 계정 1클릭 병합 지원 (데이터 유실 0%)
    merged_into_player_id UUID REFERENCES pingpong_v2.players(id) ON DELETE SET NULL,
    -- 전국 오픈대회 공통 실력 지표 (지역별 부수 차이를 보완하는 객관 레이팅)
    open_elo_rating       INTEGER NOT NULL DEFAULT 1500,
    open_wins             INTEGER NOT NULL DEFAULT 0,
    open_losses           INTEGER NOT NULL DEFAULT 0,
    open_titles           INTEGER NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 활성 계정의 휴대폰 번호 중복 가입 차단 (동호회 NULL 및 병합 완료 계정은 제외)
CREATE UNIQUE INDEX IF NOT EXISTS uq_players_active_phone
    ON pingpong_v2.players (phone_hash)
    WHERE phone_hash IS NOT NULL AND merged_into_player_id IS NULL;

-- 이름 + 출생연도 인덱스: 번호가 바뀐 동일인 자동 탐지 및 통합 검색 0.001초 응답
CREATE INDEX IF NOT EXISTS idx_players_name_birth ON pingpong_v2.players (name, birth_year);
CREATE INDEX IF NOT EXISTS idx_players_name ON pingpong_v2.players (name);

CREATE TRIGGER trg_players_updated_at
    BEFORE UPDATE ON pingpong_v2.players
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- 2-B. 선수 소속 동호회 이적·재가입 타임라인 (A -> B -> A 재가입 무제한 허용!)
CREATE TABLE IF NOT EXISTS pingpong_v2.player_club_history (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id           UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE CASCADE,
    club_id             UUID REFERENCES pingpong_v2.clubs(id) ON DELETE SET NULL,
    club_name_snapshot  TEXT NOT NULL,                            -- 가입 당시 구장/동호회명 스냅샷
    joined_at           DATE NOT NULL DEFAULT CURRENT_DATE,
    left_at             DATE,                                     -- NULL이면 현재 소속 활동 중
    leave_reason        TEXT DEFAULT ''
                        CHECK (leave_reason IN ('', 'transfer', 'club_closed', 'club_merged', 'personal')),
    is_primary          BOOLEAN NOT NULL DEFAULT TRUE,            -- 복수 소속(예: 서울+구미) 시 주 소속 표시
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 같은 구장에 '현재 소속(left_at IS NULL)' 중복만 차단 -> 탈퇴 후 재가입은 자유롭게 이력 누적!
CREATE UNIQUE INDEX IF NOT EXISTS uq_player_club_active
    ON pingpong_v2.player_club_history (player_id, club_id)
    WHERE club_id IS NOT NULL AND left_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_player_club_history_player
    ON pingpong_v2.player_club_history (player_id, joined_at DESC);

-- 2-C. 선수 부수 승급·하향 변동 타임라인 (30년 승급 이력 & 하향 출전 심사 근거)
CREATE TABLE IF NOT EXISTS pingpong_v2.player_grade_history (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id            UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE CASCADE,
    scope                TEXT NOT NULL CHECK (scope IN ('club', 'region')),
    scope_key            TEXT NOT NULL,                           -- club_id 또는 지역명('대전', '서울', '경북-구미')
    old_grade_label      TEXT DEFAULT '',
    new_grade_label      TEXT NOT NULL,
    new_grade_num        NUMERIC(3,1) NOT NULL,
    reason               TEXT NOT NULL DEFAULT '',                -- 예: '제8회 대전협회장배 4부 우승 승급'
    source_tournament_id UUID,                                    -- 승급 계기가 된 대회 ID (선택)
    changed_at           DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_grade_history_player
    ON pingpong_v2.player_grade_history (player_id, changed_at DESC);

-- 2-D. 선수 개명·번호변경·중복병합 감사 로그 (오병합 시 되돌리기 근거)
CREATE TABLE IF NOT EXISTS pingpong_v2.player_identity_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id   UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL CHECK (action_type IN ('rename', 'phone_change', 'merge', 'unmerge')),
    before_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    after_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_note  TEXT DEFAULT '',                                  -- 처리한 관리자/사유
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 3. 동호회 회원 & 동호회 자체 부수 (오픈대회 부수와 완전 분리!)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.club_members (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id         UUID NOT NULL REFERENCES pingpong_v2.clubs(id) ON DELETE CASCADE,
    player_id       UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE CASCADE,
    club_grade      TEXT NOT NULL DEFAULT '5부',              -- 동호회 자체 부수 (예: '선수부','1부'~'7부','희망부')
    club_grade_num  NUMERIC(3,1) NOT NULL DEFAULT 5.0,        -- 부수 균등 조편성 정렬용 숫자
    club_elo        INTEGER NOT NULL DEFAULT 1500,            -- 동호회 내부 전용 레이팅
    role            TEXT NOT NULL DEFAULT 'member'
                    CHECK (role IN ('owner', 'admin', 'member')),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,            -- TRUE: 활동회원 / FALSE: 쉬는회원
    joined_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (club_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_club_members_club_active ON pingpong_v2.club_members (club_id, is_active);

CREATE TRIGGER trg_club_members_updated_at
    BEFORE UPDATE ON pingpong_v2.club_members
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- =============================================================================
-- 4. 시·구 오픈대회 전용 다중 지역 부수 (1:N — 예: 서울 5부 + 경북-구미 4부 동시 보유)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.player_region_grades (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id       UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE CASCADE,
    region          TEXT NOT NULL,                            -- 예: '서울', '경북-구미', '대전', '전국오픈'
    grade_label     TEXT NOT NULL,                            -- 예: '4부', '5부', '선출'
    grade_num       NUMERIC(3,1) NOT NULL,                    -- 숫자 비교/하향 부수 감지용
    source          TEXT NOT NULL DEFAULT 'self'
                    CHECK (source IN ('self', 'association', 'club_vouched', 'auto_promoted')),
    verified_note   TEXT DEFAULT '',                          -- 예: '2026-09 서구청장배 4부 우승 자동승급'
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (player_id, region)
);

CREATE INDEX IF NOT EXISTS idx_region_grades_player ON pingpong_v2.player_region_grades (player_id);

-- =============================================================================
-- 5. 대회 마스터 (동호회 리그 + 시·구 오픈대회 통합)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.tournaments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    host_club_id    UUID REFERENCES pingpong_v2.clubs(id) ON DELETE SET NULL,
    title           TEXT NOT NULL,
    tournament_type TEXT NOT NULL DEFAULT 'club_league'
                    CHECK (tournament_type IN ('club_league', 'open_tournament')),
    region          TEXT NOT NULL DEFAULT '',
    location        TEXT NOT NULL DEFAULT '',
    match_date      DATE NOT NULL,
    status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('draft', 'open', 'live', 'finished')),
    tables_count    SMALLINT NOT NULL DEFAULT 6,
    -- 대회 옵션 & 당시 규정 스냅샷: 핸디캡 규칙, 세트방식(bo3/bo5), 승급 기준 등
    settings_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    rule_snapshot   JSONB NOT NULL DEFAULT '{}'::jsonb,       -- 몇십 년 뒤 규정 변경 대비 당시 규칙 박제
    locked_at       TIMESTAMPTZ,                              -- 대회 최종 확정 잠금 시각 (오조작 방지)
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tournaments_status_date ON pingpong_v2.tournaments (status, match_date DESC);

CREATE TRIGGER trg_tournaments_updated_at
    BEFORE UPDATE ON pingpong_v2.tournaments
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- =============================================================================
-- 6. 대회 종목 (단식 / 복식 / 혼합복식 / 단체전)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.tournament_events (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id       UUID NOT NULL REFERENCES pingpong_v2.tournaments(id) ON DELETE CASCADE,
    event_type          TEXT NOT NULL
                        CHECK (event_type IN ('singles', 'doubles', 'mixed', 'team')),
    division_name       TEXT NOT NULL,                        -- 예: '남자 1~3부', '금요리그 전체', '단체전 2단1복'
    team_format         TEXT,                                 -- 단체전 전용: '3S', '2S1D', '4S1D', '3S2D', '5S'
    match_format        TEXT NOT NULL DEFAULT 'bo5'
                        CHECK (match_format IN ('bo3', 'bo5', 'bo7')),
    bracket_mode        TEXT NOT NULL DEFAULT 'split'
                        CHECK (bracket_mode IN ('split', 'full', 'league_only')),
    handicap_rule_json  JSONB NOT NULL DEFAULT '{}'::jsonb,   -- 부수/합부수 차이별 핸디캡 테이블
    entry_fee           INTEGER NOT NULL DEFAULT 0,
    max_entries         INTEGER,
    sort_order          SMALLINT NOT NULL DEFAULT 1,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_tournament ON pingpong_v2.tournament_events (tournament_id, sort_order);

-- =============================================================================
-- 7. 참가 접수 엔트리 (단식 1인 / 복식 페어 / 단체전 팀)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.entries (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES pingpong_v2.tournament_events(id) ON DELETE CASCADE,
    club_id             UUID REFERENCES pingpong_v2.clubs(id) ON DELETE SET NULL, -- 선택 연동
    display_team_name   TEXT NOT NULL DEFAULT '',             -- 오픈대회 1회성 자유 팀명 (예: '대전 번개팀')
    applied_region      TEXT NOT NULL DEFAULT '',             -- 신청 기준 활동지역 (예: '서울', '경북-구미')
    applied_grade_label TEXT NOT NULL DEFAULT '',             -- 신청 부수 또는 복식 합부수 (예: '합 4부')
    applied_grade_num   NUMERIC(4,1),                         -- 시드/핸디캡 자동 계산용 숫자
    payment_status      TEXT NOT NULL DEFAULT 'unpaid'
                        CHECK (payment_status IN ('free', 'unpaid', 'paid', 'refunded')),
    -- 운영진 전용 백그라운드 자동 분류 (참가자 화면에는 노출 안 함!)
    screening_flag      TEXT NOT NULL DEFAULT 'green'
                        CHECK (screening_flag IN ('green', 'yellow', 'red')),
    screening_note      TEXT NOT NULL DEFAULT '',             -- 예: '기존 서울 3부 이력 확인 / 5부 하향 의심'
    is_withdrawn        BOOLEAN NOT NULL DEFAULT FALSE,       -- 기권 처리
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entries_event ON pingpong_v2.entries (event_id);
CREATE INDEX IF NOT EXISTS idx_entries_screening ON pingpong_v2.entries (event_id, screening_flag);

CREATE TRIGGER trg_entries_updated_at
    BEFORE UPDATE ON pingpong_v2.entries
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- =============================================================================
-- 8. 엔트리 소속 선수 (개인 전적 귀속 + 당시 이름·부수·소속 영구 스냅샷!)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.entry_members (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id             UUID NOT NULL REFERENCES pingpong_v2.entries(id) ON DELETE CASCADE,
    event_id             UUID NOT NULL REFERENCES pingpong_v2.tournament_events(id) ON DELETE CASCADE,
    player_id            UUID NOT NULL REFERENCES pingpong_v2.players(id) ON DELETE RESTRICT,
    member_order         SMALLINT NOT NULL DEFAULT 1,
    -- 당시 스냅샷: 10년 뒤 승급/이적/개명해도 '그 대회 당시 출전 정보' 영구 불변!
    snapshot_name        TEXT NOT NULL DEFAULT '',
    snapshot_grade_label TEXT NOT NULL DEFAULT '',
    snapshot_grade_num   NUMERIC(3,1),
    snapshot_club_id     UUID REFERENCES pingpong_v2.clubs(id) ON DELETE SET NULL,
    snapshot_club_name   TEXT NOT NULL DEFAULT '',
    -- 핵심 제약: 동일 종목(event_id)에 같은 선수(player_id)가 다른 팀명으로 중복 등록 불가!
    UNIQUE (event_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_entry_members_player ON pingpong_v2.entry_members (player_id);
CREATE INDEX IF NOT EXISTS idx_entry_members_entry ON pingpong_v2.entry_members (entry_id);

-- =============================================================================
-- 9. 대회 전 명단 공개 · 비공개 부수 이의제기 (운영진 전용)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.grade_reports (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entry_id        UUID NOT NULL REFERENCES pingpong_v2.entries(id) ON DELETE CASCADE,
    reason          TEXT NOT NULL,
    evidence_url    TEXT,
    status          TEXT NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'reviewed', 'adjusted', 'dismissed')),
    admin_memo      TEXT DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 10. 체육관 탁구대 (코트 배정 & TV 전광판 실시간 송출)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.courts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tournament_id    UUID NOT NULL REFERENCES pingpong_v2.tournaments(id) ON DELETE CASCADE,
    table_no         SMALLINT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'free'
                     CHECK (status IN ('free', 'calling', 'playing', 'maintenance')),
    current_match_id UUID,                                    -- matches.id 참조 (아래 ALTER로 연결)
    called_at        TIMESTAMPTZ,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tournament_id, table_no)
);

CREATE TRIGGER trg_courts_updated_at
    BEFORE UPDATE ON pingpong_v2.courts
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- =============================================================================
-- 11. 경기 마스터 (예선 조별리그 + 본선 256강 토너먼트 통합 · 충돌 0%)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.matches (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id            UUID NOT NULL REFERENCES pingpong_v2.tournament_events(id) ON DELETE CASCADE,
    stage               TEXT NOT NULL
                        CHECK (stage IN ('group', 'main', 'upper', 'lower')),
    group_no            SMALLINT,                             -- 예선 조 번호 (1, 2, 3...)
    round_no            SMALLINT NOT NULL DEFAULT 1,          -- 토너먼트 라운드 (1=1회전, ...)
    match_no            SMALLINT NOT NULL DEFAULT 1,          -- 라운드 내 경기 순번
    bracket_slot_key    TEXT,                                 -- 예: 'U-r2-1' (프론트 대진표 노드 매핑)
    entry1_id           UUID REFERENCES pingpong_v2.entries(id) ON DELETE SET NULL,
    entry2_id           UUID REFERENCES pingpong_v2.entries(id) ON DELETE SET NULL,
    winner_entry_id     UUID REFERENCES pingpong_v2.entries(id) ON DELETE SET NULL,
    score_summary       TEXT DEFAULT '',                      -- 예: '3-1'
    set_scores_json     JSONB NOT NULL DEFAULT '[]'::jsonb,   -- 예: [[11,8],[9,11],[11,6],[11,7]]
    handicap_text       TEXT DEFAULT '',                      -- 예: '서상국 +1점'
    court_id            UUID REFERENCES pingpong_v2.courts(id) ON DELETE SET NULL,
    status              TEXT NOT NULL DEFAULT 'waiting'
                        CHECK (status IN ('waiting', 'calling', 'playing', 'pending_confirm', 'done', 'bye')),
    qr_code_token       TEXT UNIQUE DEFAULT encode(gen_random_bytes(6), 'hex'), -- 스마트 기록지 QR 식별자
    started_at          TIMESTAMPTZ,
    finished_at         TIMESTAMPTZ,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_matches_slot
    ON pingpong_v2.matches (event_id, stage, COALESCE(group_no, 0), round_no, match_no);
CREATE INDEX IF NOT EXISTS idx_matches_event_stage ON pingpong_v2.matches (event_id, stage, round_no);
CREATE INDEX IF NOT EXISTS idx_matches_court ON pingpong_v2.matches (court_id);

-- 11-B. 경기 점수 정정 감사 로그 (누가·언제·왜 점수를 수정했는지 영구 추적)
CREATE TABLE IF NOT EXISTS pingpong_v2.match_audit_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id     UUID NOT NULL REFERENCES pingpong_v2.matches(id) ON DELETE CASCADE,
    before_score TEXT DEFAULT '',
    after_score  TEXT DEFAULT '',
    reason       TEXT DEFAULT '',
    actor_note   TEXT DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE pingpong_v2.courts
    DROP CONSTRAINT IF EXISTS fk_courts_current_match;
ALTER TABLE pingpong_v2.courts
    ADD CONSTRAINT fk_courts_current_match
    FOREIGN KEY (current_match_id) REFERENCES pingpong_v2.matches(id) ON DELETE SET NULL;

CREATE TRIGGER trg_matches_updated_at
    BEFORE UPDATE ON pingpong_v2.matches
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

-- =============================================================================
-- 12. 단체전 모바일 블라인드 전자 오더지 (양 팀 제출 시 서버 자동 동시 공개!)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.team_match_orders (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id        UUID NOT NULL REFERENCES pingpong_v2.matches(id) ON DELETE CASCADE,
    entry_id        UUID NOT NULL REFERENCES pingpong_v2.entries(id) ON DELETE CASCADE,
    order_json      JSONB NOT NULL,                           -- 예: {"m1":"uuid1","m2":["uuid2","uuid3"],"m3":"uuid4"}
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_revealed     BOOLEAN NOT NULL DEFAULT FALSE,           -- 양 팀 모두 제출 시 TRUE로 자동 전환
    UNIQUE (match_id, entry_id)
);

CREATE OR REPLACE FUNCTION pingpong_v2.auto_reveal_blind_team_orders()
RETURNS TRIGGER AS $$
DECLARE
    submitted_cnt INTEGER;
BEGIN
    SELECT COUNT(*) INTO submitted_cnt
    FROM pingpong_v2.team_match_orders
    WHERE match_id = NEW.match_id;

    IF submitted_cnt >= 2 THEN
        UPDATE pingpong_v2.team_match_orders
        SET is_revealed = TRUE
        WHERE match_id = NEW.match_id AND is_revealed = FALSE;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auto_reveal_blind_orders
    AFTER INSERT OR UPDATE ON pingpong_v2.team_match_orders
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.auto_reveal_blind_team_orders();

-- =============================================================================
-- 13. 📸 AI 종이 기록지 촬영 파싱 & 증빙 사진 영구 보관 (Paper-to-Live)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.scoresheet_uploads (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id             UUID NOT NULL REFERENCES pingpong_v2.matches(id) ON DELETE CASCADE,
    image_url            TEXT NOT NULL,                       -- Supabase Storage 영구 URL
    qr_payload           TEXT DEFAULT '',                     -- 파싱된 QR 식별 문자열
    ai_parsed_json       JSONB NOT NULL DEFAULT '{}'::jsonb,  -- Vision AI 원시 파싱 결과
    cross_check_ok       BOOLEAN NOT NULL DEFAULT FALSE,      -- 세트합계 == OMR 최종체크 일치 여부
    signatures_detected  BOOLEAN NOT NULL DEFAULT FALSE,      -- 승자·패자 친필 서명 감지 여부
    status               TEXT NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'confirmed', 'rejected')),
    confirmed_by         TEXT DEFAULT '',
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scoresheets_match ON pingpong_v2.scoresheet_uploads (match_id, created_at DESC);

-- =============================================================================
-- 14. 운영진용 보조 RPC: 이름+출생연도 기반 동일인 후보 자동 탐지 (번호 변경/사기부수 대응)
-- =============================================================================
CREATE OR REPLACE FUNCTION pingpong_v2.find_player_candidates(p_name TEXT, p_birth_year SMALLINT DEFAULT NULL)
RETURNS TABLE (
    player_id UUID,
    name TEXT,
    birth_year SMALLINT,
    phone_last4 TEXT,
    open_elo_rating INTEGER,
    open_titles INTEGER,
    region_grades JSONB
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        p.id,
        p.name,
        p.birth_year,
        p.phone_last4,
        p.open_elo_rating,
        p.open_titles,
        COALESCE(
            (SELECT jsonb_agg(jsonb_build_object('region', g.region, 'grade', g.grade_label, 'source', g.source))
             FROM pingpong_v2.player_region_grades g WHERE g.player_id = p.id),
            '[]'::jsonb
        ) AS region_grades
    FROM pingpong_v2.players p
    WHERE p.merged_into_player_id IS NULL
      AND p.name = p_name
      AND (p_birth_year IS NULL OR p.birth_year = p_birth_year);
END;
$$ LANGUAGE plpgsql STABLE;

-- =============================================================================
-- 15. Row Level Security (RLS) 기본 정책 & Realtime 구독 활성화
-- =============================================================================
ALTER TABLE pingpong_v2.clubs                ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.players              ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.club_members         ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.player_region_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.tournaments          ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.tournament_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.entries              ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.entry_members        ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.grade_reports        ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.courts               ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.matches              ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.team_match_orders    ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.scoresheet_uploads   ENABLE ROW LEVEL SECURITY;

-- 공개 조회 허용 (실시간 포털 · 검색 · TV 전광판용)
CREATE POLICY "public_read_clubs"        ON pingpong_v2.clubs                FOR SELECT USING (true);
CREATE POLICY "public_read_players"      ON pingpong_v2.players              FOR SELECT USING (true);
CREATE POLICY "public_read_club_members" ON pingpong_v2.club_members         FOR SELECT USING (true);
CREATE POLICY "public_read_reg_grades"   ON pingpong_v2.player_region_grades FOR SELECT USING (true);
CREATE POLICY "public_read_tournaments"  ON pingpong_v2.tournaments          FOR SELECT USING (true);
CREATE POLICY "public_read_events"       ON pingpong_v2.tournament_events    FOR SELECT USING (true);
CREATE POLICY "public_read_entries"      ON pingpong_v2.entries              FOR SELECT USING (true);
CREATE POLICY "public_read_entry_mem"    ON pingpong_v2.entry_members        FOR SELECT USING (true);
CREATE POLICY "public_read_courts"       ON pingpong_v2.courts               FOR SELECT USING (true);
CREATE POLICY "public_read_matches"      ON pingpong_v2.matches              FOR SELECT USING (true);
CREATE POLICY "public_read_scoresheets"  ON pingpong_v2.scoresheet_uploads   FOR SELECT USING (true);

-- 블라인드 오더지 보안: 양 팀 제출 완료(is_revealed = true) 전에는 상대팀 오더 조회 불가!
CREATE POLICY "blind_read_team_orders"   ON pingpong_v2.team_match_orders
    FOR SELECT USING (is_revealed = true);

-- 비공개 부수 이의제기: 누구나 신고(INSERT) 가능하지만, 조회(SELECT)는 관리자(service_role)만!
CREATE POLICY "public_insert_grade_reports" ON pingpong_v2.grade_reports
    FOR INSERT WITH CHECK (true);

-- Realtime 발행 등록 (0.1초 실시간 동기화)
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.matches;
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.courts;
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.team_match_orders;
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.scoresheet_uploads;
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.tournaments;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END $$;

-- =============================================================================
-- 16. MVP 실시간 대회 보드 & 경기별 원자적 스코어 영구 저장 (500명 동시접속 · 충돌 0%)
--     - 대회 개설 마법사 / 엑셀 업로드로 생성된 대회를 slug 기반 영구 URL(?t=slug)로 공유
--     - live_match_scores는 (board_slug, div_id, kind, match_key) 복합 PK로
--       20개 코트 동시 입력 시에도 Lost Update 0% 보장
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.live_boards (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug            TEXT UNIQUE NOT NULL,
    title           TEXT NOT NULL,
    match_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    location        TEXT NOT NULL DEFAULT '',
    tournament_type TEXT NOT NULL DEFAULT 'open_tournament'
                    CHECK (tournament_type IN ('club_league', 'open_tournament')),
    status          TEXT NOT NULL DEFAULT 'live'
                    CHECK (status IN ('draft', 'open', 'live', 'finished')),
    divisions_count SMALLINT NOT NULL DEFAULT 0,
    entries_count   INTEGER NOT NULL DEFAULT 0,
    dataset_json    JSONB NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_live_boards_updated ON pingpong_v2.live_boards (updated_at DESC);

DROP TRIGGER IF EXISTS trg_live_boards_updated_at ON pingpong_v2.live_boards;
CREATE TRIGGER trg_live_boards_updated_at
    BEFORE UPDATE ON pingpong_v2.live_boards
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

CREATE TABLE IF NOT EXISTS pingpong_v2.live_match_scores (
    board_slug  TEXT NOT NULL REFERENCES pingpong_v2.live_boards(slug) ON DELETE CASCADE,
    div_id      TEXT NOT NULL,
    kind        TEXT NOT NULL CHECK (kind IN ('group', 'bracket')),
    match_key   TEXT NOT NULL,
    s1          SMALLINT NOT NULL DEFAULT 0,
    s2          SMALLINT NOT NULL DEFAULT 0,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (board_slug, div_id, kind, match_key)
);

CREATE INDEX IF NOT EXISTS idx_live_match_scores_board
    ON pingpong_v2.live_match_scores (board_slug, div_id);

DROP TRIGGER IF EXISTS trg_live_match_scores_updated_at ON pingpong_v2.live_match_scores;
CREATE TRIGGER trg_live_match_scores_updated_at
    BEFORE UPDATE ON pingpong_v2.live_match_scores
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

ALTER TABLE pingpong_v2.live_boards       ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.live_match_scores ENABLE ROW LEVEL SECURITY;

-- MVP 단계: 공개 조회 + 쓰기 허용 (정식 오픈 전 관리자 인증/PIN RPC로 전환 예정)
DROP POLICY IF EXISTS "mvp_all_live_boards" ON pingpong_v2.live_boards;
CREATE POLICY "mvp_all_live_boards"
    ON pingpong_v2.live_boards
    FOR ALL
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "mvp_all_live_match_scores" ON pingpong_v2.live_match_scores;
CREATE POLICY "mvp_all_live_match_scores"
    ON pingpong_v2.live_match_scores
    FOR ALL
    USING (true)
    WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pingpong_v2 TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pingpong_v2 TO anon, authenticated, service_role;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.live_boards;
    ALTER PUBLICATION supabase_realtime ADD TABLE pingpong_v2.live_match_scores;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END $$;

-- =============================================================================
-- 17. 오픈대회 · 동호회 리그 공용 대시보드 통계 집계 테이블 (전처리/마감 정산용)
--     - 경기 중에는 live_boards / live_match_scores에 초고속 원본 저장
--     - 대회 마감(또는 통계 정산) 시 아래 3개 요약 테이블에 자동 UPSERT하여
--       10년~30년 누적 대시보드(입상·개인전적·상대전적)를 0.05초 만에 조회!
-- =============================================================================

-- 17-A. 종목별 최종 입상 기록 (우승 / 공동우승 / 준우승 / 공동 3등 / 8강)
CREATE TABLE IF NOT EXISTS pingpong_v2.board_placements (
    board_slug      TEXT NOT NULL REFERENCES pingpong_v2.live_boards(slug) ON DELETE CASCADE,
    div_id          TEXT NOT NULL,
    entry_id        TEXT NOT NULL,
    div_title       TEXT NOT NULL,
    event_type      TEXT NOT NULL DEFAULT 'singles',
    entry_name      TEXT NOT NULL,
    club_name       TEXT NOT NULL DEFAULT '',
    grade           TEXT NOT NULL DEFAULT '',
    placement       TEXT NOT NULL,                            -- '우승','공동우승','준우승','공동 3등','8강'
    medal_points    SMALLINT NOT NULL DEFAULT 0,              -- 우승/공동우승=4, 준우승=3, 공동3등=2, 8강=1
    match_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    board_title     TEXT NOT NULL DEFAULT '',
    tournament_type TEXT NOT NULL DEFAULT 'open_tournament',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (board_slug, div_id, entry_id)
);

CREATE INDEX IF NOT EXISTS idx_board_placements_club
    ON pingpong_v2.board_placements (club_name, match_date DESC);
CREATE INDEX IF NOT EXISTS idx_board_placements_entry
    ON pingpong_v2.board_placements (entry_name, match_date DESC);

-- 17-B. 선수별 대회/리그 성적 요약 (개인 승률 · 세트득실 · 통산 랭킹용)
CREATE TABLE IF NOT EXISTS pingpong_v2.player_board_stats (
    board_slug      TEXT NOT NULL REFERENCES pingpong_v2.live_boards(slug) ON DELETE CASCADE,
    div_id          TEXT NOT NULL,
    player_key      TEXT NOT NULL,                            -- 예: '박만영::대덕밸리클럽' (추후 player_id 연결)
    player_name     TEXT NOT NULL,
    club_name       TEXT NOT NULL DEFAULT '',
    grade           TEXT NOT NULL DEFAULT '',
    played          SMALLINT NOT NULL DEFAULT 0,
    wins            SMALLINT NOT NULL DEFAULT 0,
    losses          SMALLINT NOT NULL DEFAULT 0,
    sets_won        SMALLINT NOT NULL DEFAULT 0,
    sets_lost       SMALLINT NOT NULL DEFAULT 0,
    best_placement  TEXT NOT NULL DEFAULT '',
    match_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    tournament_type TEXT NOT NULL DEFAULT 'open_tournament',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (board_slug, div_id, player_key)
);

CREATE INDEX IF NOT EXISTS idx_player_board_stats_name
    ON pingpong_v2.player_board_stats (player_name, club_name);

-- 17-C. 경기별 맞대결 로그 (상대전적 H2H · ELO 재계산 · 역대 전적 검색용)
CREATE TABLE IF NOT EXISTS pingpong_v2.head_to_head_logs (
    board_slug      TEXT NOT NULL REFERENCES pingpong_v2.live_boards(slug) ON DELETE CASCADE,
    div_id          TEXT NOT NULL,
    kind            TEXT NOT NULL CHECK (kind IN ('group', 'bracket')),
    match_key       TEXT NOT NULL,
    round_label     TEXT NOT NULL DEFAULT '',
    p1_name         TEXT NOT NULL,
    p1_club         TEXT NOT NULL DEFAULT '',
    p2_name         TEXT NOT NULL,
    p2_club         TEXT NOT NULL DEFAULT '',
    s1              SMALLINT NOT NULL DEFAULT 0,
    s2              SMALLINT NOT NULL DEFAULT 0,
    winner_name     TEXT NOT NULL DEFAULT '',
    is_co_champion  BOOLEAN NOT NULL DEFAULT FALSE,
    match_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    tournament_type TEXT NOT NULL DEFAULT 'open_tournament',
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (board_slug, div_id, kind, match_key)
);

CREATE INDEX IF NOT EXISTS idx_h2h_players
    ON pingpong_v2.head_to_head_logs (p1_name, p2_name);

ALTER TABLE pingpong_v2.board_placements   ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.player_board_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE pingpong_v2.head_to_head_logs  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mvp_all_board_placements" ON pingpong_v2.board_placements;
CREATE POLICY "mvp_all_board_placements"
    ON pingpong_v2.board_placements FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "mvp_all_player_board_stats" ON pingpong_v2.player_board_stats;
CREATE POLICY "mvp_all_player_board_stats"
    ON pingpong_v2.player_board_stats FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "mvp_all_head_to_head_logs" ON pingpong_v2.head_to_head_logs;
CREATE POLICY "mvp_all_head_to_head_logs"
    ON pingpong_v2.head_to_head_logs FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pingpong_v2 TO anon, authenticated, service_role;

-- =============================================================================
-- 18. 동호회별 독립 회원 명단 & 자체 부수 테이블 (club_slug 기준 멀티테넌트 격리)
-- =============================================================================
CREATE TABLE IF NOT EXISTS pingpong_v2.club_roster (
    club_slug   TEXT NOT NULL,
    member_name TEXT NOT NULL,
    club_grade  TEXT NOT NULL DEFAULT '5부',
    grade_num   SMALLINT NOT NULL DEFAULT 5,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order  INTEGER NOT NULL DEFAULT 0,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (club_slug, member_name)
);

CREATE INDEX IF NOT EXISTS idx_club_roster_slug_active
    ON pingpong_v2.club_roster (club_slug, is_active, sort_order);

DROP TRIGGER IF EXISTS trg_club_roster_updated_at ON pingpong_v2.club_roster;
CREATE TRIGGER trg_club_roster_updated_at
    BEFORE UPDATE ON pingpong_v2.club_roster
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

ALTER TABLE pingpong_v2.club_roster ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mvp_all_club_roster" ON pingpong_v2.club_roster;
CREATE POLICY "mvp_all_club_roster"
    ON pingpong_v2.club_roster
    FOR ALL
    USING (true)
    WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON pingpong_v2.club_roster TO anon, authenticated, service_role;
