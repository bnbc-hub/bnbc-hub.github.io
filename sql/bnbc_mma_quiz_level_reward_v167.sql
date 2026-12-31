-- ============================================================================
-- BNBC MMA v167: 주간 격투 퀴즈 LV.1~LV.5 1등 유지 보상 검증 RPC (비파괴)
-- 변경 사항:
--   - 기존 단일 18,000점 기준을 레벨별 최소 점수로 변경:
--     LV.1: 20,000점 / LV.2: 25,000점 / LV.3: 36,000점 / LV.4: 42,000점 / LV.5: 60,000점
--   - p_min_score가 NULL(기본값)이면 위 레벨별 기준이 자동 적용됨
-- 절대 규칙: DROP / TRUNCATE / DELETE 0건 · 기존 퀴즈/계정 기록 100% 보존
-- 실행 위치: Supabase Dashboard -> SQL Editor (1회 실행)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_bnbc_mma_weekly_quiz_level_rewards(
  p_nickname  text,
  p_min_score integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_norm_nick  text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_this_mon   timestamptz := (date_trunc('week', timezone('Asia/Seoul', now())) AT TIME ZONE 'Asia/Seoul');
  v_prev_start timestamptz := ((date_trunc('week', timezone('Asia/Seoul', now())) - interval '7 days') AT TIME ZONE 'Asia/Seoul');
  v_prev_end   timestamptz := v_this_mon;
  v_prev_key   text := to_char(date_trunc('week', timezone('Asia/Seoul', now())) - interval '7 days', 'YYYY-MM-DD');
  v_levels     jsonb := '[]'::jsonb;
  v_lv         integer;
  v_lv_min     integer;
  v_top_score  integer;
  v_top_nick   text;
  v_top_count  integer;
  v_user_best  integer;
  v_is_first   boolean;
  v_cash_man   integer;
BEGIN
  IF v_norm_nick = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NICKNAME_REQUIRED', 'message', '닉네임이 필요합니다.');
  END IF;

  IF to_regclass('public.bnbc_quiz_scores') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TABLE_MISSING', 'message', 'public.bnbc_quiz_scores 테이블이 없습니다.');
  END IF;

  FOR v_lv IN 1..5 LOOP
    v_lv_min := CASE
      WHEN p_min_score IS NOT NULL AND p_min_score > 0 THEN p_min_score
      WHEN v_lv = 1 THEN 20000
      WHEN v_lv = 2 THEN 25000
      WHEN v_lv = 3 THEN 36000
      WHEN v_lv = 4 THEN 42000
      WHEN v_lv = 5 THEN 60000
      ELSE 20000
    END;

    v_cash_man := CASE v_lv
      WHEN 1 THEN 20
      WHEN 2 THEN 30
      WHEN 3 THEN 100
      WHEN 4 THEN 200
      WHEN 5 THEN 300
      ELSE 0
    END;

    SELECT MAX(s.score)::integer
      INTO v_top_score
    FROM public.bnbc_quiz_scores s
    WHERE s.level = v_lv
      AND s.created_at >= v_prev_start
      AND s.created_at < v_prev_end;

    IF v_top_score IS NULL THEN
      v_top_nick := NULL;
      v_top_count := 0;
      v_user_best := 0;
      v_is_first := false;
    ELSE
      SELECT
        string_agg(DISTINCT COALESCE(NULLIF(trim(s.nickname), ''), '익명'), ', '),
        COUNT(DISTINCT regexp_replace(lower(trim(COALESCE(s.nickname, ''))), '[\s_]+', '', 'g'))::integer
      INTO v_top_nick, v_top_count
      FROM public.bnbc_quiz_scores s
      WHERE s.level = v_lv
        AND s.created_at >= v_prev_start
        AND s.created_at < v_prev_end
        AND s.score = v_top_score;

      SELECT COALESCE(MAX(s.score), 0)::integer
        INTO v_user_best
      FROM public.bnbc_quiz_scores s
      WHERE s.level = v_lv
        AND s.created_at >= v_prev_start
        AND s.created_at < v_prev_end
        AND regexp_replace(lower(trim(COALESCE(s.nickname, ''))), '[\s_]+', '', 'g') = v_norm_nick;

      v_is_first := (v_user_best > 0 AND v_user_best = v_top_score);
    END IF;

    v_levels := v_levels || jsonb_build_array(
      jsonb_build_object(
        'level', v_lv,
        'min_score', v_lv_min,
        'top_score', COALESCE(v_top_score, 0),
        'top_nickname', v_top_nick,
        'is_tied', (COALESCE(v_top_count, 0) > 1),
        'user_best_score', COALESCE(v_user_best, 0),
        'user_is_first', v_is_first,
        'user_qualified', (v_is_first AND COALESCE(v_user_best, 0) >= v_lv_min),
        'reward_tickets', 1,
        'reward_cash_man', v_cash_man
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'prev_week_key', v_prev_key,
    'prev_week_start_kst', v_prev_start,
    'prev_week_end_kst', v_prev_end,
    'min_scores', jsonb_build_object(
      '1', 20000,
      '2', 25000,
      '3', 36000,
      '4', 42000,
      '5', 60000
    ),
    'levels', v_levels,
    'source', 'bnbc_quiz_scores'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_weekly_quiz_level_rewards(text, integer) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
