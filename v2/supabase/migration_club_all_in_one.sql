-- =============================================================================
-- 🏓 핑퐁라이브 v2 통합 마이그레이션 (DBeaver에서 이 파일 1개만 실행하면 끝!)
-- =============================================================================
-- 포함 내역:
--   1. pingpong_v2.club_directory  (PK: slug — 전국 동호회 가입 신청 · 승인 · 임원 PIN)
--   2. pingpong_v2.club_roster     (PK: (club_slug, member_name), FK -> club_directory.slug ON DELETE CASCADE)
--   3. pingpong_v2.live_boards     (FK: club_slug -> club_directory.slug ON DELETE SET NULL + 기존 43회 백필)
--   4. 대덕밸리(daedeok-valley) 승인 시드 + 기존 pingpong.players(읽기 전용) 실회원 안전 복사
-- =============================================================================

-- 1. 동호회 마스터 디렉토리 (PK: slug)
CREATE TABLE IF NOT EXISTS pingpong_v2.club_directory (
    slug                TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    region              TEXT NOT NULL DEFAULT '',
    home_gym            TEXT NOT NULL DEFAULT '',
    intro               TEXT NOT NULL DEFAULT '',
    president_name      TEXT NOT NULL DEFAULT '',
    vice_president_name TEXT NOT NULL DEFAULT '',
    director_name       TEXT NOT NULL DEFAULT '',
    contact_phone       TEXT NOT NULL DEFAULT '',
    officer_pin         TEXT NOT NULL DEFAULT '1111',
    status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'active', 'rejected', 'suspended')),
    admin_memo          TEXT NOT NULL DEFAULT '',
    approved_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_directory_status
    ON pingpong_v2.club_directory (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_club_directory_updated_at ON pingpong_v2.club_directory;
CREATE TRIGGER trg_club_directory_updated_at
    BEFORE UPDATE ON pingpong_v2.club_directory
    FOR EACH ROW EXECUTE FUNCTION pingpong_v2.set_updated_at();

ALTER TABLE pingpong_v2.club_directory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mvp_all_club_directory" ON pingpong_v2.club_directory;
CREATE POLICY "mvp_all_club_directory"
    ON pingpong_v2.club_directory FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON pingpong_v2.club_directory TO anon, authenticated, service_role;

-- 대덕밸리 기본 운영 동호회 시드
INSERT INTO pingpong_v2.club_directory (
    slug, name, region, home_gym, intro,
    president_name, vice_president_name, director_name,
    officer_pin, status, approved_at
) VALUES (
    'daedeok-valley',
    '대덕밸리 탁구동호회',
    '대전 유성구',
    '대덕밸리 탁구장',
    '매주 금요일 정기 금요리그 · 월례대회 운영',
    '회장', '부회장', '경기이사',
    '1111',
    'active',
    NOW()
) ON CONFLICT (slug) DO NOTHING;

-- 2. 동호회별 독립 회원 명단 & 자체 부수 (FK -> club_directory.slug ON DELETE CASCADE)
CREATE TABLE IF NOT EXISTS pingpong_v2.club_roster (
    club_slug   TEXT NOT NULL REFERENCES pingpong_v2.club_directory(slug) ON UPDATE CASCADE ON DELETE CASCADE,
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
    ON pingpong_v2.club_roster FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON pingpong_v2.club_roster TO anon, authenticated, service_role;

-- 기존 대덕밸리 운영 회원(pingpong.players, 읽기 전용) -> club_roster('daedeok-valley') 안전 복사
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'pingpong' AND table_name = 'players'
    ) THEN
        INSERT INTO pingpong_v2.club_roster (club_slug, member_name, club_grade, grade_num, is_active, sort_order)
        SELECT
            'daedeok-valley',
            p.name,
            CASE
                WHEN p.grade::TEXT IN ('선수', '선수부') THEN '선수부'
                WHEN p.grade::TEXT IN ('희망', '희망부') THEN '희망부'
                WHEN p.grade::TEXT ~ '^[0-9]+$' THEN p.grade::TEXT || '부'
                ELSE COALESCE(NULLIF(p.grade::TEXT, ''), '5부')
            END,
            CASE
                WHEN p.grade::TEXT IN ('선수', '선수부') THEN 0
                WHEN p.grade::TEXT IN ('희망', '희망부') THEN 8
                WHEN p.grade::TEXT ~ '^[0-9]+$' THEN LEAST(GREATEST(p.grade::INTEGER, 1), 7)
                ELSE 5
            END,
            COALESCE(p.active, TRUE),
            COALESCE(p.sort_order, 0)
        FROM pingpong.players p
        WHERE p.name IS NOT NULL AND trim(p.name) <> ''
        ON CONFLICT (club_slug, member_name) DO NOTHING;
    END IF;
END $$;

-- 3. live_boards.club_slug FK 연결 (동호회 리그 보드와 club_directory 정식 외래키 연결)
ALTER TABLE pingpong_v2.live_boards
    ADD COLUMN IF NOT EXISTS club_slug TEXT;

UPDATE pingpong_v2.live_boards b
SET club_slug = d.slug
FROM pingpong_v2.club_directory d
WHERE b.tournament_type = 'club_league'
  AND b.club_slug IS NULL
  AND b.slug LIKE ('club-' || d.slug || '-%');

ALTER TABLE pingpong_v2.live_boards
    DROP CONSTRAINT IF EXISTS fk_live_boards_club;
ALTER TABLE pingpong_v2.live_boards
    ADD CONSTRAINT fk_live_boards_club
    FOREIGN KEY (club_slug)
    REFERENCES pingpong_v2.club_directory(slug)
    ON UPDATE CASCADE
    ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_live_boards_club_slug
    ON pingpong_v2.live_boards (club_slug, match_date DESC);
