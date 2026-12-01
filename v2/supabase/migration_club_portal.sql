-- =============================================================================
-- 🏓 핑퐁라이브 v2 증분 마이그레이션: 전국 동호회 가입 신청 & 관리자 승인 디렉토리
-- =============================================================================
-- 목적:
--   1. 전국 동호회가 직접 가입 신청(status = 'pending')
--   2. 최고 관리자가 승인 콘솔(#/super-admin)에서 검토 후 승인(status = 'active') 및 임원 PIN 관리
--   3. 승인된 동호회는 #/club/{slug} 전용 보드에서 회장·부회장·경기이사만 전용 PIN으로 독립 운영
-- =============================================================================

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
    ON pingpong_v2.club_directory
    FOR ALL
    USING (true)
    WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON pingpong_v2.club_directory TO anon, authenticated, service_role;

-- 기본 운영 동호회 시드 (대덕밸리 탁구동호회 — 즉시 active)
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
