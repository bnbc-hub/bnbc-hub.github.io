-- ============================================================================
-- BNBC MMA v120: 퀴즈 주간 랭킹표 RPC 생성 (비파괴 · 1회 실행)
-- 에러 해결: Could not find the function public.get_bnbc_quiz_ranking_weekly(p_level, p_limit)
-- 실행 위치: Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_bnbc_quiz_ranking_weekly(
  p_level integer DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank bigint,
  nickname text,
  level integer,
  best_score integer,
  avg_score numeric,
  plays bigint,
  created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  WITH kst_bounds AS (
    -- 이번 주 월요일 00:00:00 KST ~ 다음 주 월요일 00:00:00 KST
    SELECT
      (date_trunc('week', timezone('Asia/Seoul', now())) AT TIME ZONE 'Asia/Seoul') AS week_start,
      ((date_trunc('week', timezone('Asia/Seoul', now())) + interval '7 days') AT TIME ZONE 'Asia/Seoul') AS week_end
  ),
  filtered AS (
    SELECT
      COALESCE(NULLIF(trim(s.nickname), ''), '익명 도전자') AS nickname,
      s.level::integer AS level,
      s.score::integer AS score,
      s.created_at
    FROM public.bnbc_quiz_scores s
    CROSS JOIN kst_bounds b
    WHERE s.created_at >= b.week_start
      AND s.created_at < b.week_end
      AND (p_level IS NULL OR s.level = p_level)
  ),
  agg AS (
    SELECT
      f.nickname,
      f.level,
      MAX(f.score)::integer AS best_score,
      ROUND(AVG(f.score)::numeric, 1) AS avg_score,
      COUNT(*)::bigint AS plays,
      MAX(f.created_at) AS created_at
    FROM filtered f
    GROUP BY f.nickname, f.level
  )
  SELECT
    ROW_NUMBER() OVER (ORDER BY a.best_score DESC, a.avg_score DESC, a.created_at ASC) AS rank,
    a.nickname,
    a.level,
    a.best_score,
    a.avg_score,
    a.plays,
    a.created_at
  FROM agg a
  ORDER BY a.best_score DESC, a.avg_score DESC, a.created_at ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 200));
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_quiz_ranking_weekly(integer, integer) TO anon, authenticated;

-- PostgREST 스키마 캐시 즉시 갱신 (404 즉시 해소)
NOTIFY pgrst, 'reload schema';
