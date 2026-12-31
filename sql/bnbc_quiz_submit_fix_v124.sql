-- ============================================================================
-- BNBC MMA v124: 격투 퀴즈 점수 저장 RPC 보정 (submit_bnbc_quiz_score) · 비파괴
-- 목적:
--   - index.html이 호출하는 정확한 시그니처와 100% 일치시킵니다:
--       public.submit_bnbc_quiz_score(
--         p_nickname text,
--         p_pin text,
--         p_level integer,
--         p_score integer,
--         p_correct_count integer,
--         p_avg_sec numeric
--       )
--   - public.bnbc_quiz_scores의 실제 컬럼을 information_schema.columns로 자동 감지해
--     안전하게 INSERT하므로 컬럼명 차이(correct_count vs correct, avg_sec vs avg_ms 등)로
--     인한 42703/404 오류를 원천 차단합니다.
--   - 절대 규칙: DROP / DELETE / TRUNCATE 없음 · 기존 퀴즈 기록 100% 보존
-- 실행 위치: Supabase Dashboard -> SQL Editor (필요 시 1회 실행)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.submit_bnbc_quiz_score(
  p_nickname text,
  p_pin text,
  p_level integer,
  p_score integer,
  p_correct_count integer,
  p_avg_sec numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nick text := trim(COALESCE(p_nickname, ''));
  v_pin  text := trim(COALESCE(p_pin, ''));
  v_auth jsonb;
  v_has_assert boolean;

  v_cols text := '';
  v_vals text := '';
  v_col_name text;
  v_avg_sec numeric := ROUND(GREATEST(0, COALESCE(p_avg_sec, 0))::numeric, 2);
  v_avg_ms  integer := ROUND(GREATEST(0, COALESCE(p_avg_sec, 0)) * 1000)::integer;
  v_correct integer := GREATEST(0, COALESCE(p_correct_count, 0));
  v_wrong   integer := GREATEST(0, 20 - v_correct);
  v_level   integer := GREATEST(1, LEAST(5, COALESCE(p_level, 1)));
  v_score   integer := GREATEST(0, COALESCE(p_score, 0));
  v_ins_sql text;
BEGIN
  IF v_nick = '' OR length(v_pin) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN_REQUIRED', 'message', '4자리 PIN 인증 정보가 필요합니다.');
  END IF;

  IF to_regclass('public.bnbc_quiz_scores') IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'TABLE_MISSING', 'message', 'public.bnbc_quiz_scores 테이블이 없습니다.');
  END IF;

  -- 기존 _bnbc_mma_assert_pin(text, text) 헬퍼가 있으면 우선 PIN 검증
  SELECT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = '_bnbc_mma_assert_pin'
  ) INTO v_has_assert;

  IF v_has_assert THEN
    BEGIN
      v_auth := public._bnbc_mma_assert_pin(v_nick, v_pin);
      IF v_auth IS NULL OR COALESCE((v_auth->>'ok')::boolean, true) = false THEN
        RETURN jsonb_build_object('ok', false, 'error', 'INVALID_PIN', 'message', 'PIN 번호가 일치하지 않습니다.');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RETURN jsonb_build_object('ok', false, 'error', 'INVALID_PIN', 'message', SQLERRM);
    END;
  END IF;

  -- bnbc_quiz_scores 실제 컬럼을 감지해 안전하게 INSERT 문 생성
  FOR v_col_name IN
    SELECT c.column_name
    FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'bnbc_quiz_scores'
    ORDER BY c.ordinal_position
  LOOP
    IF v_col_name = 'nickname' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%L, ', v_nick);
    ELSIF v_col_name = 'level' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_level);
    ELSIF v_col_name = 'score' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_score);
    ELSIF v_col_name IN ('correct_count', 'correct') THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_correct);
    ELSIF v_col_name IN ('wrong_count', 'wrong') THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_wrong);
    ELSIF v_col_name = 'avg_sec' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_avg_sec);
    ELSIF v_col_name = 'avg_ms' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || format('%s, ', v_avg_ms);
    ELSIF v_col_name = 'created_at' THEN
      v_cols := v_cols || format('%I, ', v_col_name);
      v_vals := v_vals || 'now(), ';
    END IF;
  END LOOP;

  IF v_cols = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_MATCHING_COLUMNS', 'message', 'bnbc_quiz_scores 컬럼을 매칭하지 못했습니다.');
  END IF;

  v_cols := left(v_cols, length(v_cols) - 2);
  v_vals := left(v_vals, length(v_vals) - 2);
  v_ins_sql := format('INSERT INTO public.bnbc_quiz_scores (%s) VALUES (%s)', v_cols, v_vals);
  EXECUTE v_ins_sql;

  RETURN jsonb_build_object(
    'ok', true,
    'nickname', v_nick,
    'level', v_level,
    'score', v_score,
    'correct_count', v_correct,
    'wrong_count', v_wrong,
    'avg_sec', v_avg_sec
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_bnbc_quiz_score(text, text, integer, integer, integer, numeric) TO anon, authenticated;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';
