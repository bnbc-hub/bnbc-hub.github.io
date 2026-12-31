-- ============================================================================
-- BNBC MMA v151 통합 비파괴 패치: 전 PIN 유저 정본 member_id 영구 중복 차단
-- - 기존 _bnbc_mma_assert_pin(text, text) RETURNS jsonb 시그니처 절대 유지 (미변경)
-- - v138 감사 로그(public.bnbc_mma_audit_logs, EXCEPTION WHEN OTHERS 격리) 100% 보존
-- - v150 get_bnbc_mma_hub() 필드 전원 보존:
--   memberId, userId, nickname, gymName, weekKey, updatedAt, isPendingJoin,
--   sponsor, bbLiveReg, roster(LIGHT/HEAVY), hallOfFame, retiredFighters, belts, champion
-- - DROP / TRUNCATE / 자동 DELETE 없음 (중복 확인용 안전 SELECT만 주석으로 안내)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bnbc_mma_audit_logs (
  id bigserial PRIMARY KEY,
  member_id text NOT NULL,
  nickname text,
  severity text NOT NULL CHECK (severity IN ('INFO', 'WARN', 'HIGH')),
  rule_code text NOT NULL,
  detail text,
  snapshot_meta jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 1) save_bnbc_mma_account v151: 공식 정본 nickname(member_id) 강제 UPSERT
CREATE OR REPLACE FUNCTION public.save_bnbc_mma_account(
  p_nickname text,
  p_pin text,
  p_account_json jsonb,
  p_week_key text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_auth jsonb;
  v_member_nick text;
  v_canonical_nick text;
  v_norm_key text;
  v_clean jsonb;
  v_existing_json jsonb;
  v_existing_cnt int := 0;
  v_incoming_cnt int := 0;
  v_hof_cnt int := 0;
  v_ret_cnt int := 0;
  v_pool text[] := ARRAY[]::text[];
  v_week text := COALESCE(NULLIF(trim(p_week_key), ''), COALESCE(p_account_json->>'weekKey', ''));
  v_old_cash numeric;
  v_new_cash numeric;
  v_old_tix numeric;
  v_new_tix numeric;
  v_old_pull numeric;
  v_new_pull numeric;
  v_black_hof int := 0;
  v_claimed_spent numeric := 0;
BEGIN
  BEGIN
    v_auth := public._bnbc_mma_assert_pin(p_nickname, p_pin);
    v_member_nick := NULLIF(trim(COALESCE(
      v_auth->>'nickname',
      v_auth->>'member_id',
      v_auth->>'id'
    )), '');
    IF v_member_nick IS NULL OR COALESCE((v_auth->>'ok')::boolean, true) = false THEN
      RETURN jsonb_build_object('ok', false, 'error', 'PIN_ASSERT_FAILED: INVALID_PIN');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN_ASSERT_FAILED: ' || SQLERRM, 'code', SQLSTATE);
  END;

  IF p_account_json IS NULL OR jsonb_typeof(p_account_json) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  -- v151: 공백/밑줄/대소문자 변형(pado, 검은_수염, iron_turtle, IRON  TURTLE 등)을 공식 정본 nickname으로 강제 매핑
  v_norm_key := lower(regexp_replace(trim(v_member_nick), '[\s_]+', ' ', 'g'));
  SELECT m.nickname INTO v_canonical_nick
  FROM public.bnbc_members m
  WHERE m.nickname IS NOT NULL
    AND trim(m.nickname) <> ''
    AND lower(regexp_replace(trim(m.nickname), '[\s_]+', ' ', 'g')) = v_norm_key
  ORDER BY (m.nickname = v_member_nick) DESC, m.nickname ASC
  LIMIT 1;
  v_canonical_nick := COALESCE(NULLIF(trim(v_canonical_nick), ''), v_member_nick);

  v_clean := (p_account_json - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken' - 'token' - 'secret')
    || jsonb_build_object(
      'memberId', v_canonical_nick,
      'userId', v_canonical_nick,
      'nickname', v_canonical_nick,
      'isPendingJoin', false
    );

  v_incoming_cnt :=
    COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(v_clean->'roster'->'LIGHT') ELSE 0 END, 0) +
    COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(v_clean->'roster'->'HEAVY') ELSE 0 END, 0);

  SELECT a.account_json INTO v_existing_json
  FROM public.bnbc_mma_accounts a
  WHERE lower(regexp_replace(trim(a.member_id), '[\s_]+', ' ', 'g')) = v_norm_key
     OR lower(regexp_replace(trim(COALESCE(a.nickname, '')), '[\s_]+', ' ', 'g')) = v_norm_key
  ORDER BY (a.member_id = v_canonical_nick) DESC, a.updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_existing_json IS NOT NULL THEN
    v_existing_cnt :=
      COALESCE(CASE WHEN jsonb_typeof(v_existing_json->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(v_existing_json->'roster'->'LIGHT') ELSE 0 END, 0) +
      COALESCE(CASE WHEN jsonb_typeof(v_existing_json->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(v_existing_json->'roster'->'HEAVY') ELSE 0 END, 0);
    IF v_existing_cnt > 0 AND v_incoming_cnt = 0 THEN
      RETURN jsonb_build_object(
        'ok', false,
        'skipped', true,
        'error', 'EMPTY_ROSTER_GUARD: 서버 현역 선수(' || v_existing_cnt || '명) 보호를 위해 빈 로스터 저장을 건너뛰었습니다.'
      );
    END IF;
  END IF;

  -- v138 격리형 감사 로그 기록 (실패해도 정상 저장 절대 영향 없음)
  BEGIN
    IF v_existing_json IS NOT NULL THEN
      v_old_cash := NULLIF(v_existing_json->>'cash', '')::numeric;
      v_new_cash := NULLIF(v_clean->>'cash', '')::numeric;
      IF v_old_cash IS NOT NULL AND v_new_cash IS NOT NULL
         AND COALESCE(v_clean->>'cashResetEpoch', '') = COALESCE(v_existing_json->>'cashResetEpoch', '')
         AND (v_new_cash - v_old_cash) >= 1500 THEN
        INSERT INTO public.bnbc_mma_audit_logs (member_id, nickname, severity, rule_code, detail, snapshot_meta)
        VALUES (v_canonical_nick, v_canonical_nick, 'WARN', 'CASH_SPIKE',
          '단일 저장 현금 급증 (+' || (v_new_cash - v_old_cash) || '만)',
          jsonb_build_object('oldCash', v_old_cash, 'newCash', v_new_cash));
      END IF;

      v_old_tix := NULLIF(v_existing_json->>'tickets', '')::numeric;
      v_new_tix := NULLIF(v_clean->>'tickets', '')::numeric;
      IF v_old_tix IS NOT NULL AND v_new_tix IS NOT NULL AND (v_new_tix - v_old_tix) >= 12 THEN
        INSERT INTO public.bnbc_mma_audit_logs (member_id, nickname, severity, rule_code, detail, snapshot_meta)
        VALUES (v_canonical_nick, v_canonical_nick, 'WARN', 'TICKETS_SPIKE',
          '단일 저장 티켓 급증 (+' || (v_new_tix - v_old_tix) || '장)',
          jsonb_build_object('oldTickets', v_old_tix, 'newTickets', v_new_tix));
      END IF;

      IF COALESCE(v_existing_json->>'weekKey', '') <> ''
         AND COALESCE(v_existing_json->>'weekKey', '') = COALESCE(v_clean->>'weekKey', '') THEN
        v_old_pull := COALESCE(NULLIF(v_existing_json->>'weeklyPullUsed', '')::numeric, 0);
        v_new_pull := COALESCE(NULLIF(v_clean->>'weeklyPullUsed', '')::numeric, 0);
        IF v_new_pull < v_old_pull THEN
          INSERT INTO public.bnbc_mma_audit_logs (member_id, nickname, severity, rule_code, detail, snapshot_meta)
          VALUES (v_canonical_nick, v_canonical_nick, 'HIGH', 'WEEKLY_QUOTA_ROLLBACK',
            '동일 주차 내 무료 뽑기 사용량 감소 (' || v_old_pull || '->' || v_new_pull || ')',
            jsonb_build_object('weekKey', v_clean->>'weekKey', 'oldPull', v_old_pull, 'newPull', v_new_pull));
        END IF;
      END IF;
    END IF;

    SELECT count(*) INTO v_black_hof
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_clean->'hallOfFame') = 'array' THEN v_clean->'hallOfFame' ELSE '[]'::jsonb END
    ) AS hf
    WHERE upper(COALESCE(hf->>'effectiveGrade', hf->>'grade', '')) = 'BLACK';
    v_claimed_spent := COALESCE(NULLIF(v_clean->>'legendBlackClaimedCount', '')::numeric, 0);
    IF v_claimed_spent > (floor(v_black_hof / 5.0) * 5) THEN
      INSERT INTO public.bnbc_mma_audit_logs (member_id, nickname, severity, rule_code, detail, snapshot_meta)
      VALUES (v_canonical_nick, v_canonical_nick, 'HIGH', 'LEGEND_CLAIM_MISMATCH',
        '블랙 헌액(' || v_black_hof || '명) 대비 레전드 교환 사용량(' || v_claimed_spent || '명) 불일치',
        jsonb_build_object('blackHofCount', v_black_hof, 'claimedSpent', v_claimed_spent));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  v_hof_cnt := COALESCE(CASE WHEN jsonb_typeof(v_clean->'hallOfFame') = 'array' THEN jsonb_array_length(v_clean->'hallOfFame') ELSE 0 END, 0);
  v_ret_cnt := COALESCE(CASE WHEN jsonb_typeof(v_clean->'retiredFighters') = 'array' THEN jsonb_array_length(v_clean->'retiredFighters') ELSE 0 END, 0);

  IF COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(v_clean->'roster'->'LIGHT') ELSE 0 END, 0) > 0 THEN
    v_pool := array_append(v_pool, 'LIGHT');
  END IF;
  IF COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(v_clean->'roster'->'HEAVY') ELSE 0 END, 0) > 0 THEN
    v_pool := array_append(v_pool, 'HEAVY');
  END IF;

  INSERT INTO public.bnbc_mma_accounts (
    member_id, nickname, account_json, last_week_key, updated_at, hof_count, retired_count, active_weight_pool
  ) VALUES (
    v_canonical_nick, v_canonical_nick, v_clean, v_week, now(), v_hof_cnt, v_ret_cnt, v_pool
  )
  ON CONFLICT (member_id) DO UPDATE SET
    nickname = EXCLUDED.nickname,
    account_json = EXCLUDED.account_json,
    last_week_key = EXCLUDED.last_week_key,
    updated_at = now(),
    hof_count = EXCLUDED.hof_count,
    retired_count = EXCLUDED.retired_count,
    active_weight_pool = EXCLUDED.active_weight_pool;

  RETURN jsonb_build_object(
    'ok', true,
    'version', 'v151',
    'memberId', v_canonical_nick,
    'fighterCount', v_incoming_cnt,
    'updatedAt', now()
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('ok', false, 'error', 'SAVE_EXCEPTION: ' || SQLERRM, 'code', SQLSTATE);
END;
$$;

-- 2) get_bnbc_mma_hub v151: 공백/밑줄/대소문자 통합 DISTINCT ON + v150 필드 전원 유지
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
    SELECT DISTINCT ON (lower(regexp_replace(trim(COALESCE(m.nickname, a.nickname, a.member_id)), '[\s_]+', ' ', 'g')))
      m.nickname AS acct_key,
      CASE
        WHEN a.member_id IS NOT NULL THEN
          jsonb_build_object(
            'memberId', m.nickname,
            'userId', m.nickname,
            'nickname', m.nickname,
            'gymName', COALESCE(NULLIF(trim(a.account_json->>'gymName'), ''), m.nickname || ' 짐'),
            'weekKey', COALESCE(a.last_week_key, a.account_json->>'weekKey', ''),
            'updatedAt', a.updated_at,
            'isPendingJoin', false,
            'sponsor', a.account_json->'sponsor',
            'bbLiveReg', a.account_json->'bbLiveReg',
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
            'bbLiveReg', NULL::jsonb,
            'roster', jsonb_build_object('LIGHT', '[]'::jsonb, 'HEAVY', '[]'::jsonb),
            'hallOfFame', '[]'::jsonb,
            'retiredFighters', '[]'::jsonb,
            'belts', '{}'::jsonb,
            'champion', NULL::jsonb,
            'isPendingJoin', true,
            'updatedAt', NULL
          )
      END AS acct_val
    FROM public.bnbc_members m
    LEFT JOIN public.bnbc_mma_accounts a
      ON lower(regexp_replace(trim(a.member_id), '[\s_]+', ' ', 'g')) = lower(regexp_replace(trim(m.nickname), '[\s_]+', ' ', 'g'))
      OR lower(regexp_replace(trim(COALESCE(a.nickname, '')), '[\s_]+', ' ', 'g')) = lower(regexp_replace(trim(m.nickname), '[\s_]+', ' ', 'g'))
    WHERE m.nickname IS NOT NULL
      AND trim(m.nickname) <> ''
      AND trim(m.nickname) !~* '^(rival_|ai_|npc_|guest_)'
    ORDER BY
      lower(regexp_replace(trim(COALESCE(m.nickname, a.nickname, a.member_id)), '[\s_]+', ' ', 'g')),
      (a.member_id IS NOT NULL) DESC,
      (a.member_id = m.nickname) DESC,
      a.updated_at DESC NULLS LAST
  )
  SELECT jsonb_build_object(
    'ok', true,
    'syncedAt', now(),
    'version', 'v151',
    'accounts', COALESCE((SELECT jsonb_object_agg(acct_key, acct_val) FROM dedup_accounts), '{}'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.save_bnbc_mma_account(text, text, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_hub(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- [선택 사항: 중복 행 미리보기 전용 읽기 SELECT (자동 삭제 금지)]
-- SELECT
--   lower(regexp_replace(trim(COALESCE(nickname, member_id)), '[\s_]+', ' ', 'g')) AS norm_key,
--   array_agg(member_id ORDER BY updated_at DESC NULLS LAST) AS member_ids,
--   array_agg(updated_at ORDER BY updated_at DESC NULLS LAST) AS updated_ats,
--   count(*) AS row_cnt
-- FROM public.bnbc_mma_accounts
-- GROUP BY 1
-- HAVING count(*) > 1;
