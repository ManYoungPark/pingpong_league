-- =============================================================================
-- 🏓 핑퐁라이브 v2: 동호회(club_directory) 기준 PK / FK 무결성 연결 마이그레이션
-- =============================================================================
-- 전제: migration_club_portal.sql, migration_club_roster.sql 실행 후(또는 함께) 실행
-- 관계도:
--   pingpong_v2.club_directory (PK: slug)
--     ├──< pingpong_v2.club_roster (PK: (club_slug, member_name), FK: club_slug -> club_directory.slug ON DELETE CASCADE)
--     └──< pingpong_v2.live_boards (FK: club_slug -> club_directory.slug ON DELETE SET NULL)
-- =============================================================================

-- 1. club_roster.club_slug -> club_directory.slug FK 연결
--    (혹시 club_directory에 없는 club_slug가 있으면 먼저 안전하게 등록)
INSERT INTO pingpong_v2.club_directory (slug, name, status, approved_at)
SELECT DISTINCT r.club_slug, r.club_slug, 'active', NOW()
FROM pingpong_v2.club_roster r
WHERE NOT EXISTS (
    SELECT 1 FROM pingpong_v2.club_directory d WHERE d.slug = r.club_slug
)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE pingpong_v2.club_roster
    DROP CONSTRAINT IF EXISTS fk_club_roster_club;
ALTER TABLE pingpong_v2.club_roster
    ADD CONSTRAINT fk_club_roster_club
    FOREIGN KEY (club_slug)
    REFERENCES pingpong_v2.club_directory(slug)
    ON UPDATE CASCADE
    ON DELETE CASCADE;

-- 2. live_boards.club_slug FK 컬럼 추가 (오픈대회는 NULL, 동호회 리그는 club_directory.slug 참조!)
ALTER TABLE pingpong_v2.live_boards
    ADD COLUMN IF NOT EXISTS club_slug TEXT;

-- 기존 동호회 보드(club-daedeok-valley-YYYYMMDD 등)의 club_slug 자동 백필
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
