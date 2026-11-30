-- =============================================================================
-- 🏓 핑퐁라이브 v2 증분 마이그레이션: 동호회별 회원 명단 & 자체 부수 테이블 (club_roster)
-- =============================================================================
-- 목적:
--   1. 전국 여러 동호회가 각자 `club_slug` 기준으로 독립된 회원 명단·부수·활동상태를 관리
--   2. 기존 대덕밸리 운영 테이블(`pingpong.players`)은 절대 수정하지 않고,
--      최초 1회 읽기(SELECT)하여 `daedeok-valley`로 안전하게 복사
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

-- 기존 대덕밸리 운영 회원(pingpong.players) -> pingpong_v2.club_roster('daedeok-valley') 1회 안전 복사
-- (기존 pingpong.players는 읽기만 수행하며 1바이트도 변경하지 않습니다)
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
