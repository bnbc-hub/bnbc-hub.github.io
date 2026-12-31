-- ============================================================================
-- BNBC MMA v166: 2026 올해의 경기(FOTY) PIN 유저 전용 투표 테이블 및 RPC (비파괴)
-- 대상 실제 스키마:
--   - public.bnbc_members(nickname text, pin_hash text [bcrypt])
-- 절대 규칙:
--   - DROP / TRUNCATE / DELETE 구문 0건 (비파괴 원칙 엄수)
--   - pin_hash / password / token 응답 0% 포함
--   - 투표 제출 시 서버 측 bcrypt PIN 검증 필수
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) 투표 저장 테이블 (1인 1표, 언제든 수정 가능하도록 member_id PK + UPSERT)
CREATE TABLE IF NOT EXISTS public.bnbc_foty_votes_2026 (
  member_id      text PRIMARY KEY,
  nickname       text NOT NULL,
  first_bout_id  text NOT NULL,
  second_bout_id text NOT NULL,
  third_bout_id  text NOT NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- 중복 경기 선택 방지 CHECK 제약 (이미 있으면 건너뜀)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_bnbc_foty_2026_distinct'
  ) THEN
    ALTER TABLE public.bnbc_foty_votes_2026
      ADD CONSTRAINT chk_bnbc_foty_2026_distinct
      CHECK (
        first_bout_id <> second_bout_id
        AND first_bout_id <> third_bout_id
        AND second_bout_id <> third_bout_id
      );
  END IF;
END;
$$;

-- 2) 실시간 투표 현황 조회 RPC (비로그인 포함 누구나 열람 가능, 민감정보 0%)
CREATE OR REPLACE FUNCTION public.get_bnbc_foty_votes_2026()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_votes jsonb;
BEGIN
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'member_id', v.member_id,
        'nickname', v.nickname,
        'first_bout_id', v.first_bout_id,
        'second_bout_id', v.second_bout_id,
        'third_bout_id', v.third_bout_id,
        'updated_at', v.updated_at
      )
      ORDER BY v.updated_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_votes
  FROM public.bnbc_foty_votes_2026 v;

  RETURN jsonb_build_object(
    'ok', true,
    'total_members', 10,
    'votes', v_votes
  );
END;
$$;

-- 3) PIN 검증 기반 투표 제출/수정 RPC (1위 3점 · 2위 2점 · 3위 1점)
CREATE OR REPLACE FUNCTION public.submit_bnbc_foty_vote_2026(
  p_nickname text,
  p_pin      text,
  p_first    text,
  p_second   text,
  p_third    text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_nick_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_pin       text := trim(COALESCE(p_pin, ''));
  v_first     text := trim(COALESCE(p_first, ''));
  v_second    text := trim(COALESCE(p_second, ''));
  v_third     text := trim(COALESCE(p_third, ''));
  v_row       record;
  v_saved     record;
BEGIN
  IF v_nick_norm = '' OR char_length(v_pin) < 4 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', 'PIN 로그인 후 투표할 수 있습니다.'
    );
  END IF;

  IF v_first = '' OR v_second = '' OR v_third = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INCOMPLETE_BALLOT',
      'message', '1위, 2위, 3위 경기를 모두 선택해 주세요.'
    );
  END IF;

  IF v_first = v_second OR v_first = v_third OR v_second = v_third THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'DUPLICATE_BOUT',
      'message', '같은 경기를 중복으로 선택할 수 없습니다.'
    );
  END IF;

  SELECT m.nickname, m.pin_hash
    INTO v_row
  FROM public.bnbc_members m
  WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g') = v_nick_norm
  LIMIT 1;

  IF NOT FOUND OR v_row.pin_hash IS NULL OR v_row.pin_hash = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', '등록된 PIN 멤버를 찾을 수 없습니다.'
    );
  END IF;

  IF v_row.pin_hash <> extensions.crypt(v_pin, v_row.pin_hash) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
    );
  END IF;

  INSERT INTO public.bnbc_foty_votes_2026 (
    member_id, nickname, first_bout_id, second_bout_id, third_bout_id, updated_at
  )
  VALUES (
    v_nick_norm, v_row.nickname, v_first, v_second, v_third, now()
  )
  ON CONFLICT (member_id) DO UPDATE SET
    nickname       = EXCLUDED.nickname,
    first_bout_id  = EXCLUDED.first_bout_id,
    second_bout_id = EXCLUDED.second_bout_id,
    third_bout_id  = EXCLUDED.third_bout_id,
    updated_at     = now()
  RETURNING member_id, nickname, first_bout_id, second_bout_id, third_bout_id, updated_at
  INTO v_saved;

  RETURN jsonb_build_object(
    'ok', true,
    'vote', jsonb_build_object(
      'member_id', v_saved.member_id,
      'nickname', v_saved.nickname,
      'first_bout_id', v_saved.first_bout_id,
      'second_bout_id', v_saved.second_bout_id,
      'third_bout_id', v_saved.third_bout_id,
      'updated_at', v_saved.updated_at
    )
  );
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'SERVER_ERROR',
      'message', '투표 저장 중 오류가 발생했습니다.'
    );
END;
$$;

-- 4) 실행 권한 부여 (anon, authenticated)
GRANT EXECUTE ON FUNCTION public.get_bnbc_foty_votes_2026() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_bnbc_foty_vote_2026(text, text, text, text, text) TO anon, authenticated;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';
