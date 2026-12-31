-- ============================================================================
-- BNBC MMA v142 최소 비파괴 패치: get_bnbc_mma_hub()에 sponsor 필드 포함
-- - 기존 테이블/데이터/save RPC/v138 어뷰징 감지 미변경
-- - 기존 초고속 경량화(로그/매치 기록 배열 제외) 유지
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_bnbc_mma_hub(
  p_nickname text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  WITH dedup_accounts AS (
    SELECT DISTINCT ON (lower(trim(m.nickname)))
      m.nickname AS acct_key,
      CASE
        WHEN a.member_id IS NOT NULL THEN
          jsonb_build_object(
            'memberId', a.member_id,
            'userId', COALESCE(NULLIF(trim(a.account_json->>'userId'), ''), a.member_id),
            'nickname', COALESCE(NULLIF(trim(a.nickname), ''), m.nickname),
            'gymName', COALESCE(NULLIF(trim(a.account_json->>'gymName'), ''), m.nickname || ' 짐'),
            'weekKey', COALESCE(a.last_week_key, a.account_json->>'weekKey', ''),
            'updatedAt', a.updated_at,
            'isPendingJoin', false,
            'sponsor', a.account_json->'sponsor',
            'roster', jsonb_build_object(
              'LIGHT', COALESCE((
                SELECT jsonb_agg(
                  f - 'matchHistory' - 'combatEvents' - 'recentLog' - 'logs' - 'viewerTimeline' - 'events'
                )
                FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(a.account_json->'roster'->'LIGHT') = 'array'
                       THEN a.account_json->'roster'->'LIGHT'
                       ELSE '[]'::jsonb
                  END
                ) AS f
              ), '[]'::jsonb),
              'HEAVY', COALESCE((
                SELECT jsonb_agg(
                  f - 'matchHistory' - 'combatEvents' - 'recentLog' - 'logs' - 'viewerTimeline' - 'events'
                )
                FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(a.account_json->'roster'->'HEAVY') = 'array'
                       THEN a.account_json->'roster'->'HEAVY'
                       ELSE '[]'::jsonb
                  END
                ) AS f
              ), '[]'::jsonb)
            ),
            'hallOfFame', COALESCE((
              SELECT jsonb_agg(
                hf - 'matchHistory' - 'combatEvents' - 'recentLog' - 'logs' - 'viewerTimeline'
              )
              FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(a.account_json->'hallOfFame') = 'array'
                     THEN a.account_json->'hallOfFame'
                     ELSE '[]'::jsonb
                END
              ) AS hf
            ), '[]'::jsonb),
            'retiredFighters', COALESCE((
              SELECT jsonb_agg(
                rf - 'matchHistory' - 'combatEvents' - 'recentLog' - 'logs' - 'viewerTimeline'
              )
              FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(a.account_json->'retiredFighters') = 'array'
                     THEN a.account_json->'retiredFighters'
                     ELSE '[]'::jsonb
                END
              ) AS rf
            ), '[]'::jsonb),
            'belts', COALESCE(a.account_json->'belts', '{}'::jsonb),
            'champion', a.account_json->'champion'
          )
        ELSE
          jsonb_build_object(
            'memberId', m.nickname,
            'userId', m.nickname,
            'nickname', m.nickname,
            'gymName', m.nickname || ' 짐',
            'sponsor', NULL::jsonb,
            'roster', jsonb_build_object('LIGHT', '[]'::jsonb, 'HEAVY', '[]'::jsonb),
            'hallOfFame', '[]'::jsonb,
            'retiredFighters', '[]'::jsonb,
            'isPendingJoin', true,
            'updatedAt', NULL
          )
      END AS acct_val
    FROM public.bnbc_members m
    LEFT JOIN public.bnbc_mma_accounts a
      ON lower(trim(a.member_id)) = lower(trim(m.nickname))
      OR lower(trim(COALESCE(a.nickname, ''))) = lower(trim(m.nickname))
    WHERE m.nickname IS NOT NULL
      AND trim(m.nickname) <> ''
      AND trim(m.nickname) !~* '^(rival_|ai_|npc_|guest_)'
    ORDER BY
      lower(trim(m.nickname)),
      (a.member_id IS NOT NULL) DESC,
      a.updated_at DESC NULLS LAST
  )
  SELECT jsonb_build_object(
    'ok', true,
    'syncedAt', now(),
    'version', 'v142',
    'accounts', COALESCE((SELECT jsonb_object_agg(acct_key, acct_val) FROM dedup_accounts), '{}'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_hub(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
