-- ============================================================================
-- BNBC MMA v161: 주간 격투 퀴즈 미션 DB 검증 RPC (비파괴 · 1회 실행)
-- 목적:
--   - public.bnbc_quiz_scores 테이블에서 현재 KST 주(월요일 00:00 ~ 다음 월요일 00:00)
--     기준 해당 닉네임의 실제 서버 저장 퀴즈 풀이 수/문항 수를 조회합니다.
--   - mma/mma-bridge.js 및 mma/mma-ui.js의 WM_QUIZ_PART1 (3문제) / WM_QUIZ_PART2 (6문제)
--     버튼 활성화·수령 검증에 사용됩니다.
--   - 절대 규칙: DROP / DELETE / TRUNCATE 없음 · 기존 퀴즈/계정 기록 100% 보존
-- 실행 위치: Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_bnbc_mma_weekly_quiz_progress(
  p_nickname text,
  p_pin text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_norm_nick text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_week_start timestamptz := (date_trunc('week', timezone('Asia/Seoul', now())) AT TIME ZONE 'Asia/Seoul');
  v_week_end   timestamptz := ((date_trunc('week', timezone('Asia/Seoul', now())) + interval '7 days') AT TIME ZONE 'Asia/Seoul');
  v_week_key   text := to_char(date_trunc('week', timezone('Asia/Seoul', now())), 'YYYY-MM-DD');

  v_correct_col text;
  v_wrong_col   text;
  v_q_sql       text;
  v_plays       bigint := 0;
  v_answered    bigint := 0;
BEGIN
  IF v_norm_nick = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'NICKNAME_REQUIRED',
      'message', '닉네임이 필요합니다.'
    );
  END IF;

  IF to_regclass('public.bnbc_quiz_scores') IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'TABLE_MISSING',
      'message', 'public.bnbc_quiz_scores 테이블이 없습니다.'
    );
  END IF;

  -- 실제 컬럼명 자동 감지 (correct_count vs correct / wrong_count vs wrong)
  SELECT c.column_name INTO v_correct_col
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'bnbc_quiz_scores'
    AND c.column_name IN ('correct_count', 'correct')
  ORDER BY CASE c.column_name WHEN 'correct_count' THEN 1 ELSE 2 END
  LIMIT 1;

  SELECT c.column_name INTO v_wrong_col
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'bnbc_quiz_scores'
    AND c.column_name IN ('wrong_count', 'wrong')
  ORDER BY CASE c.column_name WHEN 'wrong_count' THEN 1 ELSE 2 END
  LIMIT 1;

  IF v_correct_col IS NOT NULL AND v_wrong_col IS NOT NULL THEN
    v_q_sql := format(
      $f$
      SELECT
        COUNT(*)::bigint,
        COALESCE(SUM(GREATEST(0, COALESCE(%I, 0)) + GREATEST(0, COALESCE(%I, 0))), 0)::bigint
      FROM public.bnbc_quiz_scores s
      WHERE s.created_at >= $1
        AND s.created_at < $2
        AND regexp_replace(lower(trim(COALESCE(s.nickname, ''))), '[\s_]+', '', 'g') = $3
      $f$,
      v_correct_col,
      v_wrong_col
    );
  ELSIF v_correct_col IS NOT NULL THEN
    v_q_sql := format(
      $f$
      SELECT
        COUNT(*)::bigint,
        COALESCE(SUM(GREATEST(COALESCE(%I, 0), 20)), 0)::bigint
      FROM public.bnbc_quiz_scores s
      WHERE s.created_at >= $1
        AND s.created_at < $2
        AND regexp_replace(lower(trim(COALESCE(s.nickname, ''))), '[\s_]+', '', 'g') = $3
      $f$,
      v_correct_col
    );
  ELSE
    v_q_sql := $f$
      SELECT
        COUNT(*)::bigint,
        (COUNT(*) * 20)::bigint
      FROM public.bnbc_quiz_scores s
      WHERE s.created_at >= $1
        AND s.created_at < $2
        AND regexp_replace(lower(trim(COALESCE(s.nickname, ''))), '[\s_]+', '', 'g') = $3
    $f$;
  END IF;

  EXECUTE v_q_sql INTO v_plays, v_answered USING v_week_start, v_week_end, v_norm_nick;

  RETURN jsonb_build_object(
    'ok', true,
    'week_key', v_week_key,
    'week_start_kst', v_week_start,
    'week_end_kst', v_week_end,
    'plays', v_plays,
    'questions_answered', v_answered,
    'part1_ready', (v_answered >= 3),
    'part2_ready', (v_answered >= 6),
    'source', 'bnbc_quiz_scores'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_weekly_quiz_progress(text, text) TO anon, authenticated;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';
