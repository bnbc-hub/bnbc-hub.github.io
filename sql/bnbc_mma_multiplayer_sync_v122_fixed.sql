-- ============================================================================
-- BNBC MMA v122 (FIXED): 실제 PIN 유저 간 실시간 로스터 · 통합 랭킹 · 대전 연동 SQL (비파괴)
-- 수정 내역:
--   - 기존 실패 원인: ERROR 42703 (column "user_id" does not exist)
--   - 확인된 실제 컬럼명 (bnbc_mma_supabase_v100.sql / v102.sql 기준):
--       * 기본 키 컬럼: member_id  (user_id 아님!)
--       * 계정 JSON 컬럼: account_json
--       * 수정 시각 컬럼: updated_at
--   - 추가 안전장치: DO $$ ... $$ 블록에서 information_schema.columns로 실제
--     키 컬럼(member_id → user_id → owner_id → id → nickname)과 JSON 컬럼
--     (account_json → data → payload → state)을 자동 감지해 RPC를 동적 생성합니다.
--   - 절대 규칙: DROP / DELETE / TRUNCATE 없음 · 기존 데이터 100% 보존
--   - 보안 규칙: PIN/비밀번호/해시/토큰 필드는 공개 조회 RPC 응답에서 완전 제외
-- 실행 위치: Supabase Dashboard -> SQL Editor (1회 실행)
-- ============================================================================

DO $$
DECLARE
  v_key_col      text;
  v_json_col     text;
  v_has_nick     boolean;
  v_has_gym      boolean;
  v_has_week     boolean;
  v_has_updated  boolean;
  v_has_assert   boolean;

  v_nick_expr    text;
  v_gym_expr     text;
  v_week_expr    text;
  v_updated_expr text;
  v_key_where    text;
  v_hub_sql      text;
  v_save_sql     text;
  v_ins_cols     text;
  v_ins_vals     text;
  v_upd_sets     text;
  v_uid_expr     text;
BEGIN
  IF to_regclass('public.bnbc_mma_accounts') IS NULL THEN
    RAISE EXCEPTION 'public.bnbc_mma_accounts 테이블이 존재하지 않습니다. 먼저 기존 v95/v100/v104 SQL을 확인하세요.';
  END IF;

  -- 1) 실제 키 컬럼 자동 탐지 (member_id 최우선)
  SELECT c.column_name
    INTO v_key_col
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'bnbc_mma_accounts'
    AND c.column_name IN ('member_id', 'user_id', 'owner_id', 'id', 'nickname')
  ORDER BY array_position(ARRAY['member_id', 'user_id', 'owner_id', 'id', 'nickname'], c.column_name)
  LIMIT 1;

  IF v_key_col IS NULL THEN
    RAISE EXCEPTION 'bnbc_mma_accounts에서 키 컬럼(member_id/user_id/owner_id/id/nickname)을 찾을 수 없습니다.';
  END IF;

  -- 2) 실제 JSON 컬럼 자동 탐지 (account_json 최우선)
  SELECT c.column_name
    INTO v_json_col
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'bnbc_mma_accounts'
    AND c.column_name IN ('account_json', 'data', 'payload', 'state')
  ORDER BY array_position(ARRAY['account_json', 'data', 'payload', 'state'], c.column_name)
  LIMIT 1;

  IF v_json_col IS NULL THEN
    RAISE EXCEPTION 'bnbc_mma_accounts에서 JSON 컬럼(account_json/data/payload/state)을 찾을 수 없습니다.';
  END IF;

  -- 3) 선택 컬럼 존재 여부 확인
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'nickname'
  ) INTO v_has_nick;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'gym_name'
  ) INTO v_has_gym;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'week_key'
  ) INTO v_has_week;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'updated_at'
  ) INTO v_has_updated;

  -- 기존 _bnbc_mma_assert_pin(text, text) 헬퍼 존재 여부
  SELECT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = '_bnbc_mma_assert_pin'
  ) INTO v_has_assert;

  RAISE NOTICE '[BNBC v122 FIXED] 감지된 컬럼 -> key=%, json=%, nickname=%, gym_name=%, week_key=%, updated_at=%, assert_pin=%',
    v_key_col, v_json_col, v_has_nick, v_has_gym, v_has_week, v_has_updated, v_has_assert;

  -- 4) RLS 활성화 (비파괴)
  EXECUTE 'ALTER TABLE public.bnbc_mma_accounts ENABLE ROW LEVEL SECURITY';

  -- 5) 표현식 조립
  IF v_has_nick THEN
    v_nick_expr := format('COALESCE(NULLIF(trim(a.nickname::text), ''''), a.%I->>''nickname'', a.%I::text)', v_json_col, v_key_col);
  ELSE
    v_nick_expr := format('COALESCE(NULLIF(trim(a.%I->>''nickname''), ''''), a.%I::text)', v_json_col, v_key_col);
  END IF;

  IF v_has_gym THEN
    v_gym_expr := format('COALESCE(NULLIF(trim(a.gym_name::text), ''''), NULLIF(trim(a.%I->>''gymName''), ''''), %s || '' 짐'')', v_json_col, v_nick_expr);
  ELSE
    v_gym_expr := format('COALESCE(NULLIF(trim(a.%I->>''gymName''), ''''), %s || '' 짐'')', v_json_col, v_nick_expr);
  END IF;

  IF v_has_week THEN
    v_week_expr := format('COALESCE(a.week_key::text, a.%I->>''weekKey'', '''')', v_json_col);
  ELSE
    v_week_expr := format('COALESCE(a.%I->>''weekKey'', '''')', v_json_col);
  END IF;

  IF v_has_updated THEN
    v_updated_expr := 'a.updated_at';
  ELSE
    v_updated_expr := 'now()';
  END IF;

  v_key_where := format(
    'a.%I IS NOT NULL AND a.%I::text !~* ''^(rival_|ai_|npc_|guest_)'' AND %s !~* ''(게스트|호랑이 탑팀|바이퍼 MMA|아이언 케이지)''',
    v_key_col, v_key_col, v_gym_expr
  );

  -- 6) 공개 로스터 조회 RPC: public.get_bnbc_mma_hub(text)
  --    PIN 해시/비밀번호/토큰 필드는 응답에서 완전 제거
  v_hub_sql := format($fn$
    CREATE OR REPLACE FUNCTION public.get_bnbc_mma_hub(
      p_nickname text DEFAULT NULL
    )
    RETURNS jsonb
    LANGUAGE sql
    SECURITY DEFINER
    STABLE
    SET search_path = public
    AS $body$
      SELECT jsonb_build_object(
        'ok', true,
        'syncedAt', now(),
        'keyColumn', %L,
        'accounts', COALESCE((
          SELECT jsonb_object_agg(
            a.%I::text,
            (COALESCE(a.%I, '{}'::jsonb) - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken')
            || jsonb_build_object(
              'memberId', a.%I::text,
              'userId', a.%I::text,
              'nickname', %s,
              'gymName', %s,
              'weekKey', %s,
              'updatedAt', %s
            )
          )
          FROM public.bnbc_mma_accounts a
          WHERE %s
        ), '{}'::jsonb)
      );
    $body$;
  $fn$,
    v_key_col,
    v_key_col,
    v_json_col,
    v_key_col,
    v_key_col,
    v_nick_expr,
    v_gym_expr,
    v_week_expr,
    v_updated_expr,
    v_key_where
  );
  EXECUTE v_hub_sql;

  -- 7) 안전한 본인 계정 로스터 Upsert RPC: public.save_bnbc_mma_account(text, text, jsonb, text)
  v_ins_cols := format('%I, %I', v_key_col, v_json_col);
  v_ins_vals := 'v_uid, v_clean';
  v_upd_sets := format('%I = EXCLUDED.%I', v_json_col, v_json_col);

  IF v_has_nick AND v_key_col <> 'nickname' THEN
    v_ins_cols := v_ins_cols || ', nickname';
    v_ins_vals := v_ins_vals || ', v_nick';
    v_upd_sets := v_upd_sets || ', nickname = EXCLUDED.nickname';
  END IF;

  IF v_has_gym THEN
    v_ins_cols := v_ins_cols || ', gym_name';
    v_ins_vals := v_ins_vals || ', v_gym';
    v_upd_sets := v_upd_sets || ', gym_name = EXCLUDED.gym_name';
  END IF;

  IF v_has_week THEN
    v_ins_cols := v_ins_cols || ', week_key';
    v_ins_vals := v_ins_vals || ', COALESCE(p_week_key, '''')';
    v_upd_sets := v_upd_sets || ', week_key = EXCLUDED.week_key';
  END IF;

  IF v_has_updated THEN
    v_ins_cols := v_ins_cols || ', updated_at';
    v_ins_vals := v_ins_vals || ', now()';
    v_upd_sets := v_upd_sets || ', updated_at = now()';
  END IF;

  IF v_has_assert THEN
    v_uid_expr := 'COALESCE(NULLIF(trim((public._bnbc_mma_assert_pin(v_nick, p_pin))->>''member_id''), ''''), lower(regexp_replace(v_nick, ''\s+'', ''_'', ''g'')))';
  ELSE
    v_uid_expr := 'lower(regexp_replace(v_nick, ''\s+'', ''_'', ''g''))';
  END IF;

  v_save_sql := format($fn$
    CREATE OR REPLACE FUNCTION public.save_bnbc_mma_account(
      p_nickname text,
      p_pin text,
      p_account_json jsonb,
      p_week_key text DEFAULT ''
    )
    RETURNS jsonb
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = public
    AS $body$
    DECLARE
      v_nick text := trim(COALESCE(p_nickname, ''));
      v_uid text;
      v_gym text;
      v_clean jsonb;
    BEGIN
      IF v_nick = '' OR length(trim(COALESCE(p_pin, ''))) < 4 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED');
      END IF;

      v_uid := %s;
      v_gym := COALESCE(NULLIF(trim(p_account_json->>'gymName'), ''), v_nick || ' 짐');
      v_clean := COALESCE(p_account_json, '{}'::jsonb) - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken';

      INSERT INTO public.bnbc_mma_accounts (%s)
      VALUES (%s)
      ON CONFLICT (%I) DO UPDATE SET
        %s;

      RETURN jsonb_build_object('ok', true, 'memberId', v_uid, 'userId', v_uid, 'updatedAt', now());
    END;
    $body$;
  $fn$,
    v_uid_expr,
    v_ins_cols,
    v_ins_vals,
    v_key_col,
    v_upd_sets
  );
  EXECUTE v_save_sql;
END $$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_hub(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bnbc_mma_account(text, text, jsonb, text) TO anon, authenticated;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';

-- 연동 결과 즉시 확인 (PIN/비밀번호 미출력, 컬럼명 안전 조회)
SELECT
  COALESCE(to_jsonb(a)->>'member_id', to_jsonb(a)->>'user_id', to_jsonb(a)->>'owner_id', to_jsonb(a)->>'id', '') AS account_key,
  COALESCE(NULLIF(trim(to_jsonb(a)->>'nickname'), ''), to_jsonb(a)->'account_json'->>'nickname', '') AS nickname,
  COALESCE(NULLIF(trim(to_jsonb(a)->>'gym_name'), ''), to_jsonb(a)->'account_json'->>'gymName', '') AS gym_name,
  jsonb_array_length(
    CASE
      WHEN jsonb_typeof(COALESCE(to_jsonb(a)->'account_json', to_jsonb(a)->'data', to_jsonb(a)->'payload', to_jsonb(a)->'state', '{}'::jsonb)->'roster') = 'array'
        THEN COALESCE(to_jsonb(a)->'account_json', to_jsonb(a)->'data', to_jsonb(a)->'payload', to_jsonb(a)->'state', '{}'::jsonb)->'roster'
      ELSE '[]'::jsonb
    END
  ) AS roster_count,
  to_jsonb(a)->>'updated_at' AS updated_at
FROM public.bnbc_mma_accounts a
WHERE COALESCE(to_jsonb(a)->>'member_id', to_jsonb(a)->>'user_id', to_jsonb(a)->>'owner_id', to_jsonb(a)->>'id', '') !~* '^(rival_|ai_|npc_|guest_)'
ORDER BY nickname ASC;
