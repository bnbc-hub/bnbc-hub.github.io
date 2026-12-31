-- ============================================================================
-- BNBC v190: 일회성 시험 승부예측 · 초 RIZIN.6 (Super RIZIN 6) 실시간 10인 연동 SQL
-- 대회 마감: 2026-12-31 13:00 KST (2026-12-31T04:00:00Z)
-- 절대 규칙:
--   - 비파괴 · 멱등 (DROP / TRUNCATE / DELETE 구문 0건)
--   - pin_hash / password / token 응답 노출 0%
--   - 서버 측 bcrypt PIN 검증 + 13:00 KST 마감 잠금 + 블라인드 마스킹
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) 참가자 픽 저장 테이블 (event_id + member_id 복합 PK)
CREATE TABLE IF NOT EXISTS public.bnbc_trial_picks (
  event_id      text NOT NULL,
  member_id     text NOT NULL,
  nickname      text NOT NULL,
  picks         jsonb NOT NULL DEFAULT '{}'::jsonb,
  initial_picks jsonb NOT NULL DEFAULT '{}'::jsonb,
  winner_edits  integer NOT NULL DEFAULT 0,
  method_edits  integer NOT NULL DEFAULT 0,
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, member_id)
);

-- 2) 공식 결과 및 운영자 배당 오버라이드 저장 테이블
CREATE TABLE IF NOT EXISTS public.bnbc_trial_results (
  event_id       text PRIMARY KEY,
  results        jsonb NOT NULL DEFAULT '{}'::jsonb,
  odds_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by     text,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bnbc_trial_picks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bnbc_trial_results ENABLE ROW LEVEL SECURITY;

-- 직접 SELECT/INSERT/UPDATE는 차단하고 SECURITY DEFINER RPC를 통해서만 접근
-- (기존 정책이 없으면 생성하지 않아도 RLS 기본 거부로 보호됨)

-- 3) 픽 제출 · 수정 RPC (PIN 검증 + 13:00 KST 서버 마감 + 승자1/상세1 수정 제한)
CREATE OR REPLACE FUNCTION public.upsert_bnbc_trial_pick(
  p_event_id text,
  p_nickname text,
  p_pin      text,
  p_picks    jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_event_id  text := COALESCE(NULLIF(trim(p_event_id), ''), 'super-rizin-6-20261231');
  v_deadline  timestamptz := TIMESTAMPTZ '2026-12-31T04:00:00Z'; -- 2026-12-31 13:00 KST
  v_nick_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_pin       text := trim(COALESCE(p_pin, ''));
  v_member    record;
  v_prev      record;
  v_bout_key  text;
  v_prev_item jsonb;
  v_new_item  jsonb;
  v_w_diff    integer := 0;
  v_m_diff    integer := 0;
  v_bout_keys text[] := ARRAY['sr6_1','sr6_2','sr6_3','sr6_4','sr6_5','sr6_6','sr6_7','sr6_8'];
BEGIN
  IF now() >= v_deadline THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'DEADLINE_PASSED',
      'error', '제출 마감(2026-12-31 13:00 KST)이 지나 신규 제출 및 수정이 잠겼습니다.'
    );
  END IF;

  IF v_nick_norm = '' OR char_length(v_pin) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_AUTH', 'error', '닉네임과 4자리 이상 PIN을 입력해 주세요.');
  END IF;

  SELECT nickname, pin_hash
    INTO v_member
    FROM public.bnbc_members
   WHERE regexp_replace(lower(trim(nickname)), '[\s_]+', '', 'g') = v_nick_norm
   LIMIT 1;

  IF NOT FOUND OR v_member.pin_hash IS NULL OR crypt(v_pin, v_member.pin_hash) <> v_member.pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PIN_MISMATCH', 'error', 'PIN 인증에 실패했습니다.');
  END IF;

  IF p_picks IS NULL OR jsonb_typeof(p_picks) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PICKS', 'error', '픽 데이터 형식이 올바르지 않습니다.');
  END IF;

  -- 8경기 필수 입력 확인
  FOREACH v_bout_key IN ARRAY v_bout_keys LOOP
    v_new_item := p_picks -> v_bout_key;
    IF v_new_item IS NULL
       OR COALESCE(trim(v_new_item ->> 'winner'), '') NOT IN ('A', 'B')
       OR COALESCE(trim(v_new_item ->> 'method'), '') NOT IN ('DEC', 'T/KO', 'SUB') THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'INCOMPLETE_PICKS',
        'error', '8경기 승자(A/B)와 상세 결과(DEC/T/KO/SUB)를 모두 선택해야 합니다. (누락: ' || v_bout_key || ')'
      );
    END IF;
  END LOOP;

  SELECT *
    INTO v_prev
    FROM public.bnbc_trial_picks
   WHERE event_id = v_event_id
     AND member_id = v_nick_norm
   LIMIT 1;

  IF FOUND THEN
    -- 최초 제출 대비 누적 변경 수 검증 (승자 1개 / 상세결과 1개 수정 허용)
    FOREACH v_bout_key IN ARRAY v_bout_keys LOOP
      v_prev_item := v_prev.initial_picks -> v_bout_key;
      v_new_item := p_picks -> v_bout_key;
      IF COALESCE(v_prev_item ->> 'winner', '') <> COALESCE(v_new_item ->> 'winner', '') THEN
        v_w_diff := v_w_diff + 1;
      END IF;
      IF COALESCE(v_prev_item ->> 'method', '') <> COALESCE(v_new_item ->> 'method', '') THEN
        v_m_diff := v_m_diff + 1;
      END IF;
    END LOOP;

    IF v_w_diff > 1 OR v_m_diff > 1 THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'EDIT_LIMIT_EXCEEDED',
        'error', format('제출 확정 후 수정은 승자 1개 · 상세결과 1개까지만 가능합니다. (현재 변경: 승자 %s개 / 상세 %s개)', v_w_diff, v_m_diff),
        'winner_edits', v_w_diff,
        'method_edits', v_m_diff
      );
    END IF;

    UPDATE public.bnbc_trial_picks
       SET picks = p_picks,
           winner_edits = v_w_diff,
           method_edits = v_m_diff,
           nickname = v_member.nickname,
           updated_at = now()
     WHERE event_id = v_event_id
       AND member_id = v_nick_norm;
  ELSE
    INSERT INTO public.bnbc_trial_picks (
      event_id, member_id, nickname, picks, initial_picks, winner_edits, method_edits, submitted_at, updated_at
    ) VALUES (
      v_event_id, v_nick_norm, v_member.nickname, p_picks, p_picks, 0, 0, now(), now()
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', v_event_id,
    'nickname', v_member.nickname,
    'winner_edits', v_w_diff,
    'method_edits', v_m_diff,
    'deadline_at', v_deadline,
    'updated_at', now()
  );
END;
$$;

-- 4) 현황 조회 RPC (마감 전 블라인드 마스킹 · 마감 후 10인 전체 자동 공개)
CREATE OR REPLACE FUNCTION public.list_bnbc_trial_status(
  p_event_id        text DEFAULT 'super-rizin-6-20261231',
  p_viewer_nickname text DEFAULT NULL,
  p_viewer_pin      text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_event_id       text := COALESCE(NULLIF(trim(p_event_id), ''), 'super-rizin-6-20261231');
  v_deadline       timestamptz := TIMESTAMPTZ '2026-12-31T04:00:00Z'; -- 2026-12-31 13:00 KST
  v_is_locked      boolean := (now() >= v_deadline);
  v_viewer_norm    text := regexp_replace(lower(trim(COALESCE(p_viewer_nickname, ''))), '[\s_]+', '', 'g');
  v_viewer_pin     text := trim(COALESCE(p_viewer_pin, ''));
  v_viewer_ok      boolean := false;
  v_results        jsonb := '{}'::jsonb;
  v_odds_overrides jsonb := '{}'::jsonb;
  v_submissions    jsonb := '[]'::jsonb;
BEGIN
  IF v_viewer_norm <> '' AND char_length(v_viewer_pin) >= 4 THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.bnbc_members m
       WHERE regexp_replace(lower(trim(m.nickname)), '[\s_]+', '', 'g') = v_viewer_norm
         AND m.pin_hash IS NOT NULL
         AND crypt(v_viewer_pin, m.pin_hash) = m.pin_hash
    )
    INTO v_viewer_ok;
  END IF;

  SELECT COALESCE(r.results, '{}'::jsonb), COALESCE(r.odds_overrides, '{}'::jsonb)
    INTO v_results, v_odds_overrides
    FROM public.bnbc_trial_results r
   WHERE r.event_id = v_event_id
   LIMIT 1;

  IF v_results IS NULL THEN v_results := '{}'::jsonb; END IF;
  IF v_odds_overrides IS NULL THEN v_odds_overrides := '{}'::jsonb; END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'member_id', p.member_id,
        'nickname', p.nickname,
        'submitted', true,
        'submitted_at', p.submitted_at,
        'updated_at', p.updated_at,
        'winner_edits', p.winner_edits,
        'method_edits', p.method_edits,
        'is_self', (v_viewer_ok AND p.member_id = v_viewer_norm),
        'picks', CASE
          WHEN v_is_locked OR (v_viewer_ok AND p.member_id = v_viewer_norm) THEN p.picks
          ELSE NULL
        END,
        'initial_picks', CASE
          WHEN v_viewer_ok AND p.member_id = v_viewer_norm THEN p.initial_picks
          ELSE NULL
        END
      )
      ORDER BY p.updated_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_submissions
  FROM public.bnbc_trial_picks p
  WHERE p.event_id = v_event_id;

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', v_event_id,
    'deadline_at', v_deadline,
    'server_now', now(),
    'is_locked', v_is_locked,
    'results', v_results,
    'odds_overrides', v_odds_overrides,
    'submissions', v_submissions
  );
END;
$$;

-- 5) 운영자/관리자 결과 입력 · 배당 오버라이드 저장 RPC (PIN 인증 필수)
CREATE OR REPLACE FUNCTION public.set_bnbc_trial_results(
  p_event_id       text,
  p_nickname       text,
  p_pin            text,
  p_results        jsonb,
  p_odds_overrides jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_event_id  text := COALESCE(NULLIF(trim(p_event_id), ''), 'super-rizin-6-20261231');
  v_nick_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_pin       text := trim(COALESCE(p_pin, ''));
  v_member    record;
BEGIN
  IF v_nick_norm = '' OR char_length(v_pin) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', '운영자 PIN 인증이 필요합니다.');
  END IF;

  SELECT nickname, pin_hash
    INTO v_member
    FROM public.bnbc_members
   WHERE regexp_replace(lower(trim(nickname)), '[\s_]+', '', 'g') = v_nick_norm
   LIMIT 1;

  IF NOT FOUND OR v_member.pin_hash IS NULL OR crypt(v_pin, v_member.pin_hash) <> v_member.pin_hash THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN 인증에 실패했습니다.');
  END IF;

  INSERT INTO public.bnbc_trial_results (event_id, results, odds_overrides, updated_by, updated_at)
  VALUES (
    v_event_id,
    COALESCE(p_results, '{}'::jsonb),
    COALESCE(p_odds_overrides, '{}'::jsonb),
    v_member.nickname,
    now()
  )
  ON CONFLICT (event_id) DO UPDATE
    SET results = COALESCE(EXCLUDED.results, public.bnbc_trial_results.results),
        odds_overrides = CASE
          WHEN p_odds_overrides IS NULL THEN public.bnbc_trial_results.odds_overrides
          ELSE p_odds_overrides
        END,
        updated_by = v_member.nickname,
        updated_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'event_id', v_event_id,
    'updated_by', v_member.nickname,
    'updated_at', now()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_bnbc_trial_pick(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_bnbc_trial_status(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_bnbc_trial_results(text, text, text, jsonb, jsonb) TO anon, authenticated;
