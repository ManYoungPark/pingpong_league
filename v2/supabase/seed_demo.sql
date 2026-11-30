-- =============================================================================
-- 🏓 핑퐁라이브 v2 테스트용 시드 데이터 (seed_demo.sql)
-- =============================================================================
-- 아래 4가지 실제 현장 시나리오가 모두 포함되어 있습니다:
-- 1) 휴대폰 번호 없는 순수 동호회 회원 (자체 부수만 사용)
-- 2) 서울 거주 + 구미 직장 다중 지역 부수 선수 (서울 5부 + 경북-구미 4부 동시 보유)
-- 3) 오픈대회 임시 팀명('대전 번개팀') 자유 표기 + 개인(player_id) 전적 귀속
-- 4) 단체전 블라인드 전자 오더지 자동 동시 공개 트리거 테스트
-- =============================================================================

DO $$
DECLARE
    v_club_dd   UUID;
    v_club_ys   UUID;
    v_p_park    UUID;
    v_p_seo     UUID;
    v_p_yoo     UUID;
    v_p_gumi    UUID; -- 서울+구미 다중 지역 선수
    v_p_clubonly UUID; -- 휴대폰 없는 순수 동호회 회원
    v_tourney   UUID;
    v_ev_single UUID;
    v_ev_team   UUID;
    v_ent_a     UUID;
    v_ent_b     UUID;
    v_court_12  UUID;
    v_match_tm  UUID;
BEGIN
    -- 1. 주최 클럽 / 협회 생성
    INSERT INTO pingpong_v2.clubs (slug, name, club_type, region, plan)
    VALUES ('daedeok-valley', '대덕밸리 탁구동호회', 'club', '대전-유성', 'pro')
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_club_dd;

    INSERT INTO pingpong_v2.clubs (slug, name, club_type, region, plan)
    VALUES ('yuseong-tta', '유성구탁구협회', 'association', '대전-유성', 'association')
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_club_ys;

    -- 2. 선수 생성 (오픈대회 참가자 + 무인증 동호회 회원 + 서울/구미 다중지역 선수)
    INSERT INTO pingpong_v2.players (name, birth_year, gender, phone_hash, phone_last4, open_elo_rating, open_titles)
    VALUES ('박만영', 1978, 'M', 'demo_hash_park_1234', '1234', 1720, 5)
    ON CONFLICT (phone_hash) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_p_park;

    INSERT INTO pingpong_v2.players (name, birth_year, gender, phone_hash, phone_last4, open_elo_rating, open_titles)
    VALUES ('서상국', 1975, 'M', 'demo_hash_seo_5678', '5678', 1640, 8)
    ON CONFLICT (phone_hash) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_p_seo;

    INSERT INTO pingpong_v2.players (name, birth_year, gender, phone_hash, phone_last4, open_elo_rating, open_titles)
    VALUES ('유호성', 1980, 'M', 'demo_hash_yoo_9012', '9012', 1750, 6)
    ON CONFLICT (phone_hash) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_p_yoo;

    -- 서울 거주 + 구미 직장 다중 지역 활동 선수 예시
    INSERT INTO pingpong_v2.players (name, birth_year, gender, phone_hash, phone_last4, open_elo_rating)
    VALUES ('김태우', 1984, 'M', 'demo_hash_kim_3456', '3456', 1560)
    ON CONFLICT (phone_hash) DO UPDATE SET name = EXCLUDED.name
    RETURNING id INTO v_p_gumi;

    -- 휴대폰 번호 없이 동호회 리그만 뛰는 회원 예시 (phone_hash = NULL!)
    INSERT INTO pingpong_v2.players (name, gender)
    VALUES ('홍길동(동호회전용)', 'M')
    RETURNING id INTO v_p_clubonly;

    -- 3. 동호회 자체 부수 등록 (오픈 부수와 완전 분리)
    INSERT INTO pingpong_v2.club_members (club_id, player_id, club_grade, club_grade_num, role)
    VALUES
        (v_club_dd, v_p_park,     '1부', 1.0, 'owner'),
        (v_club_dd, v_p_seo,      '3부', 3.0, 'member'),
        (v_club_dd, v_p_yoo,      '1부', 1.0, 'member'),
        (v_club_dd, v_p_clubonly, '6부', 6.0, 'member')
    ON CONFLICT (club_id, player_id) DO NOTHING;

    -- 4. 시·구 오픈대회 다중 지역 부수 등록 (김태우: 서울 5부 + 경북-구미 4부 동시 보유!)
    INSERT INTO pingpong_v2.player_region_grades (player_id, region, grade_label, grade_num, source, verified_note)
    VALUES
        (v_p_park, '대전',      '1부', 1.0, 'association', '유성구 공인 1부'),
        (v_p_gumi, '서울',      '5부', 5.0, 'self',        '서울 강남탁구클럽 활동'),
        (v_p_gumi, '경북-구미', '4부', 4.0, 'club_vouched','구미 직장동호회 활동')
    ON CONFLICT (player_id, region) DO NOTHING;

    -- 5. 시·구 오픈대회 생성 (제15회 유성구청장배)
    INSERT INTO pingpong_v2.tournaments (host_club_id, title, tournament_type, region, location, match_date, status, tables_count)
    VALUES (v_club_ys, '제15회 대전 유성구청장배 생활체육 오픈탁구대회', 'open_tournament', '대전-유성', '유성종합스포츠센터', '2026-11-30', 'live', 24)
    RETURNING id INTO v_tourney;

    -- 종목 2개: 단식 + 단체전(2단1복)
    INSERT INTO pingpong_v2.tournament_events (tournament_id, event_type, division_name, match_format, entry_fee, sort_order)
    VALUES (v_tourney, 'singles', '남자 1~3부 개인단식', 'bo5', 20000, 1)
    RETURNING id INTO v_ev_single;

    INSERT INTO pingpong_v2.tournament_events (tournament_id, event_type, division_name, team_format, match_format, entry_fee, sort_order)
    VALUES (v_tourney, 'team', '단체전 (2단 1복)', '2S1D', 'bo5', 60000, 2)
    RETURNING id INTO v_ev_team;

    -- 6. 단체전 임시 팀명('대전 번개팀' 등) 자유 표기 + 엔트리 등록
    INSERT INTO pingpong_v2.entries (event_id, club_id, display_team_name, applied_region, applied_grade_label, payment_status, screening_flag)
    VALUES (v_ev_team, v_club_dd, '대덕밸리 A', '대전', '1~3부', 'paid', 'green')
    RETURNING id INTO v_ent_a;

    INSERT INTO pingpong_v2.entries (event_id, club_id, display_team_name, applied_region, applied_grade_label, payment_status, screening_flag, screening_note)
    VALUES (v_ev_team, NULL, '서울·구미 번개팀', '경북-구미', '4부', 'paid', 'yellow', '타지역 다중부수(서울5부/구미4부) 확인됨')
    RETURNING id INTO v_ent_b;

    INSERT INTO pingpong_v2.entry_members (entry_id, event_id, player_id, member_order)
    VALUES
        (v_ent_a, v_ev_team, v_p_park, 1),
        (v_ent_a, v_ev_team, v_p_seo,  2),
        (v_ent_a, v_ev_team, v_p_yoo,  3),
        (v_ent_b, v_ev_team, v_p_gumi, 1);

    -- 7. 탁구대 12번 생성 & 단체전 경기 매핑
    INSERT INTO pingpong_v2.courts (tournament_id, table_no, status)
    VALUES (v_tourney, 12, 'calling')
    RETURNING id INTO v_court_12;

    INSERT INTO pingpong_v2.matches (event_id, stage, round_no, match_no, entry1_id, entry2_id, court_id, status, handicap_text)
    VALUES (v_ev_team, 'main', 1, 1, v_ent_a, v_ent_b, v_court_12, 'calling', '2단 1복 (3판 2선승)')
    RETURNING id INTO v_match_tm;

    UPDATE pingpong_v2.courts SET current_match_id = v_match_tm WHERE id = v_court_12;

    -- 8. 블라인드 전자 오더지 제출 테스트 (2팀 모두 제출 시 트리거로 is_revealed = TRUE 자동 전환!)
    INSERT INTO pingpong_v2.team_match_orders (match_id, entry_id, order_json)
    VALUES
        (v_match_tm, v_ent_a, jsonb_build_object('m1', v_p_park, 'm2', jsonb_build_array(v_p_seo, v_p_yoo), 'm3', v_p_yoo)),
        (v_match_tm, v_ent_b, jsonb_build_object('m1', v_p_gumi, 'm2', jsonb_build_array(v_p_gumi), 'm3', v_p_gumi));
END $$;
