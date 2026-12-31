-- ============================================================================
-- BNBC MMA v133: 초고속 1회 bcrypt PIN 검증 + 빈 로스터 덮어쓰기 방지 + 비파괴 동기화 SQL
-- 대상 실제 스키마:
--   - public.bnbc_members(nickname text, pin_hash text [bcrypt len 60], created_at timestamptz)
--   - public.bnbc_mma_accounts(member_id text PK, nickname text, account_json jsonb,
--       last_week_key text, updated_at timestamptz, hof_count int, retired_count int,
--       active_weight_pool text[])
-- 핵심 개선 (v129 대비):
--   1) _bnbc_mma_assert_pin: 동적 EXECUTE / 다중 루프 완전 제거
--      -> get_bnbc_board 와 동일한 초고속 1회 extensions.crypt(trim(p_pin), m.pin_hash) 비교
--      -> statement timeout 원인 근본 제거
--   2) save_bnbc_mma_account: 서버에 이미 현역 선수가 > 0명 있으면 빈 로스터(0명) 덮어쓰기 차단
--      -> 실패 시 HTTP 500 대신 { ok: false, error } JSON 반환
--   3) get_bnbc_mma_hub: bnbc_members LEFT JOIN 으로 미래 신규 PIN 유저 자동 확장 (9인 하드코딩 없음)
-- 절대 규칙: DROP / DELETE / TRUNCATE 없음 · PIN 해시/비밀번호/토큰 응답 0% 포함
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) 초고속 1회 bcrypt PIN 검증 함수 (public._bnbc_mma_assert_pin)
--    반환 타입을 기존 DB/RPC(submit_bnbc_quiz_score 및 BB LIVE)와 동일한 jsonb로 유지 (42P13 방지)
CREATE OR REPLACE FUNCTION public._bnbc_mma_assert_pin(
  p_nickname text,
  p_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  v_nick text := trim(COALESCE(p_nickname, ''));
  v_pin  text := trim(COALESCE(p_pin, ''));
  v_row  record;
BEGIN
  IF v_nick = '' OR v_pin = '' THEN
    RAISE EXCEPTION 'INVALID_PIN';
  END IF;

  SELECT m.nickname, m.pin_hash
    INTO v_row
  FROM public.bnbc_members m
  WHERE lower(trim(m.nickname)) = lower(v_nick)
  LIMIT 1;

  IF NOT FOUND OR v_row.pin_hash IS NULL OR v_row.pin_hash = '' THEN
    RAISE EXCEPTION 'INVALID_PIN';
  END IF;

  IF v_row.pin_hash = extensions.crypt(v_pin, v_row.pin_hash) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'member_id', v_row.nickname,
      'id', v_row.nickname,
      'nickname', v_row.nickname
    );
  END IF;

  RAISE EXCEPTION 'INVALID_PIN';
END;
$$;

-- 2) 계정 저장 RPC (빈 로스터 덮어쓰기 방지 + 비파괴 Upsert + 실패 사유 JSON 반환)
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
  v_clean jsonb;
  v_existing_json jsonb;
  v_existing_cnt int := 0;
  v_incoming_cnt int := 0;
  v_hof_cnt int := 0;
  v_ret_cnt int := 0;
  v_pool text[] := ARRAY[]::text[];
  v_week text := COALESCE(NULLIF(trim(p_week_key), ''), COALESCE(p_account_json->>'weekKey', ''));
BEGIN
  BEGIN
    v_auth := public._bnbc_mma_assert_pin(p_nickname, p_pin);
    v_member_nick := NULLIF(trim(COALESCE(
      v_auth->>'nickname',
      v_auth->>'member_id',
      v_auth->>'id'
    )), '');
    IF v_member_nick IS NULL OR COALESCE((v_auth->>'ok')::boolean, true) = false THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'PIN_ASSERT_FAILED: INVALID_PIN'
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'PIN_ASSERT_FAILED: ' || SQLERRM,
      'code', SQLSTATE
    );
  END;

  IF p_account_json IS NULL OR jsonb_typeof(p_account_json) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_PAYLOAD');
  END IF;

  -- 민감 필드 100% 제거
  v_clean := (p_account_json - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken' - 'token' - 'secret')
    || jsonb_build_object(
      'memberId', v_member_nick,
      'userId', COALESCE(NULLIF(trim(p_account_json->>'userId'), ''), v_member_nick),
      'nickname', v_member_nick,
      'isPendingJoin', false
    );

  -- 신규 로스터 현역 선수 수 계산
  v_incoming_cnt :=
    COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(v_clean->'roster'->'LIGHT') ELSE 0 END, 0) +
    COALESCE(CASE WHEN jsonb_typeof(v_clean->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(v_clean->'roster'->'HEAVY') ELSE 0 END, 0);

  -- 기존 DB 행 확인 (빈 로스터 덮어쓰기 가드)
  SELECT a.account_json INTO v_existing_json
  FROM public.bnbc_mma_accounts a
  WHERE lower(a.member_id) = lower(v_member_nick) OR lower(COALESCE(a.nickname, '')) = lower(v_member_nick)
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
    v_member_nick, v_member_nick, v_clean, v_week, now(), v_hof_cnt, v_ret_cnt, v_pool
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
    'version', 'v133',
    'memberId', v_member_nick,
    'fighterCount', v_incoming_cnt,
    'updatedAt', now()
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'ok', false,
    'error', 'SAVE_EXCEPTION: ' || SQLERRM,
    'code', SQLSTATE
  );
END;
$$;

-- 3) 통합 허브 조회 RPC (v135 정본 · 초고속 경량화 + member_id/nickname 중복 제거)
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
    'version', 'v135',
    'accounts', COALESCE((SELECT jsonb_object_agg(acct_key, acct_val) FROM dedup_accounts), '{}'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_hub(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bnbc_mma_account(text, text, jsonb, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- 검증 쿼리 (참고용 — 이미 경량 SQL을 실행 완료했다면 재실행 불필요)
WITH t0 AS (SELECT clock_timestamp() AS ts),
     hub AS (SELECT public.get_bnbc_mma_hub(NULL) AS j)
SELECT
  (SELECT count(*) FROM jsonb_object_keys(COALESCE(h.j->'accounts', '{}'::jsonb))) AS account_count,
  COALESCE((
    SELECT sum(
      CASE WHEN jsonb_typeof(v->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(v->'roster'->'LIGHT') ELSE 0 END +
      CASE WHEN jsonb_typeof(v->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(v->'roster'->'HEAVY') ELSE 0 END
    )
    FROM jsonb_each(COALESCE(h.j->'accounts', '{}'::jsonb)) AS e(k, v)
  ), 0) AS fighter_count,
  round((extract(epoch FROM (clock_timestamp() - t0.ts)) * 1000)::numeric, 1) AS elapsed_ms
FROM hub h, t0;
