-- ============================================================================
-- BNBC MMA v129: 저장 실패 원인 투명화 + 안전 Upsert + 전체 PIN 유저 자동 연동 SQL (비파괴)
-- 목적:
--   1) save_bnbc_mma_account() 내부의 _bnbc_mma_assert_pin() 반환 타입/오류,
--      컬럼 타입(text/uuid), ON CONFLICT 실패 등을 안전하게 처리하고
--      실패 시 HTTP 500 대신 { ok: false, error, code, detail } JSON으로 정확한 사유를 반환합니다.
--   2) get_bnbc_mma_hub()는 public.bnbc_mma_accounts 전체 + public.bnbc_members
--      미접속 멤버(isPendingJoin: true)를 그대로 UNION ALL 반환합니다.
--   3) 절대 규칙: DROP / DELETE / TRUNCATE 없음 · PIN 해시/비밀번호/토큰 응답 제외
-- 실행 위치: Supabase Dashboard -> SQL Editor (1회 실행)
-- ============================================================================

DO $$
DECLARE
  v_key_col       text;
  v_key_type      text;
  v_json_col      text;
  v_has_nick      boolean;
  v_has_gym       boolean;
  v_has_week      boolean;
  v_has_updated   boolean;
  v_has_assert    boolean;
  v_has_members   boolean;
  v_mem_key_col   text;
  v_mem_nick_col  text;

  v_nick_expr     text;
  v_gym_expr      text;
  v_week_expr     text;
  v_updated_expr  text;
  v_key_where     text;
  v_hub_sql       text;
  v_save_sql      text;
  v_ins_cols      text;
  v_ins_vals      text;
  v_upd_sets      text;
  v_assert_ret    text := '';
BEGIN
  IF to_regclass('public.bnbc_mma_accounts') IS NULL THEN
    RAISE EXCEPTION 'public.bnbc_mma_accounts 테이블이 존재하지 않습니다.';
  END IF;

  SELECT c.column_name, c.data_type
    INTO v_key_col, v_key_type
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'bnbc_mma_accounts'
    AND c.column_name IN ('member_id', 'user_id', 'owner_id', 'id', 'nickname')
  ORDER BY array_position(ARRAY['member_id', 'user_id', 'owner_id', 'id', 'nickname'], c.column_name)
  LIMIT 1;

  SELECT c.column_name INTO v_json_col
  FROM information_schema.columns c
  WHERE c.table_schema = 'public' AND c.table_name = 'bnbc_mma_accounts'
    AND c.column_name IN ('account_json', 'data', 'payload', 'state')
  ORDER BY array_position(ARRAY['account_json', 'data', 'payload', 'state'], c.column_name)
  LIMIT 1;

  IF v_key_col IS NULL OR v_json_col IS NULL THEN
    RAISE EXCEPTION 'bnbc_mma_accounts 필수 컬럼(key/json)을 찾을 수 없습니다.';
  END IF;

  SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bnbc_mma_accounts' AND column_name='nickname') INTO v_has_nick;
  SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bnbc_mma_accounts' AND column_name='gym_name') INTO v_has_gym;
  SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bnbc_mma_accounts' AND column_name='week_key') INTO v_has_week;
  SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='bnbc_mma_accounts' AND column_name='updated_at') INTO v_has_updated;

  SELECT pg_get_function_result(p.oid) INTO v_assert_ret
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = '_bnbc_mma_assert_pin'
  LIMIT 1;
  v_has_assert := (v_assert_ret IS NOT NULL);

  RAISE NOTICE '[BNBC v129] key=% (%), json=%, nickname=%, gym_name=%, week_key=%, updated_at=%, assert_pin=%',
    v_key_col, v_key_type, v_json_col, v_has_nick, v_has_gym, v_has_week, v_has_updated, COALESCE(v_assert_ret, 'NONE');

  v_has_members := (to_regclass('public.bnbc_members') IS NOT NULL);
  IF v_has_members THEN
    SELECT c.column_name INTO v_mem_key_col
    FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name='bnbc_members'
      AND c.column_name IN ('member_id', 'id', 'user_id', 'nickname')
    ORDER BY array_position(ARRAY['member_id', 'id', 'user_id', 'nickname'], c.column_name)
    LIMIT 1;

    SELECT c.column_name INTO v_mem_nick_col
    FROM information_schema.columns c
    WHERE c.table_schema='public' AND c.table_name='bnbc_members'
      AND c.column_name IN ('nickname', 'display_name', 'name', 'member_id', 'id')
    ORDER BY array_position(ARRAY['nickname', 'display_name', 'name', 'member_id', 'id'], c.column_name)
    LIMIT 1;
  END IF;

  EXECUTE 'ALTER TABLE public.bnbc_mma_accounts ENABLE ROW LEVEL SECURITY';

  v_nick_expr := CASE WHEN v_has_nick
    THEN format('COALESCE(NULLIF(trim(a.nickname::text), ''''), a.%I->>''nickname'', a.%I::text)', v_json_col, v_key_col)
    ELSE format('COALESCE(NULLIF(trim(a.%I->>''nickname''), ''''), a.%I::text)', v_json_col, v_key_col)
  END;

  v_gym_expr := CASE WHEN v_has_gym
    THEN format('COALESCE(NULLIF(trim(a.gym_name::text), ''''), NULLIF(trim(a.%I->>''gymName''), ''''), %s || '' 짐'')', v_json_col, v_nick_expr)
    ELSE format('COALESCE(NULLIF(trim(a.%I->>''gymName''), ''''), %s || '' 짐'')', v_json_col, v_nick_expr)
  END;

  v_week_expr := CASE WHEN v_has_week
    THEN format('COALESCE(a.week_key::text, a.%I->>''weekKey'', '''')', v_json_col)
    ELSE format('COALESCE(a.%I->>''weekKey'', '''')', v_json_col)
  END;

  v_updated_expr := CASE WHEN v_has_updated THEN 'a.updated_at' ELSE 'now()' END;

  v_key_where := format(
    'a.%I IS NOT NULL AND a.%I::text !~* ''^(rival_|ai_|npc_|guest_)'' AND %s !~* ''(게스트|호랑이 탑팀|바이퍼 MMA|아이언 케이지)''',
    v_key_col, v_key_col, v_gym_expr
  );

  IF v_has_members AND v_mem_key_col IS NOT NULL AND v_mem_nick_col IS NOT NULL THEN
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
        WITH real_accounts AS (
          SELECT
            a.%I::text AS acct_key,
            (COALESCE(a.%I, '{}'::jsonb) - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken')
            || jsonb_build_object(
              'memberId', a.%I::text,
              'userId', a.%I::text,
              'nickname', %s,
              'gymName', %s,
              'weekKey', %s,
              'updatedAt', %s,
              'isPendingJoin', false
            ) AS acct_val
          FROM public.bnbc_mma_accounts a
          WHERE %s
        ),
        pending_members AS (
          SELECT
            m.%I::text AS acct_key,
            jsonb_build_object(
              'memberId', m.%I::text,
              'userId', m.%I::text,
              'nickname', COALESCE(NULLIF(trim(m.%I::text), ''), m.%I::text),
              'gymName', COALESCE(NULLIF(trim(m.%I::text), ''), m.%I::text) || ' 짐',
              'roster', jsonb_build_object('LIGHT', '[]'::jsonb, 'HEAVY', '[]'::jsonb),
              'isPendingJoin', true,
              'updatedAt', now()
            ) AS acct_val
          FROM public.bnbc_members m
          WHERE m.%I IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM real_accounts r
              WHERE lower(r.acct_key) = lower(m.%I::text)
                 OR lower(COALESCE(r.acct_val->>'nickname', '')) = lower(COALESCE(NULLIF(trim(m.%I::text), ''), m.%I::text))
            )
        ),
        combined AS (
          SELECT acct_key, acct_val FROM real_accounts
          UNION ALL
          SELECT acct_key, acct_val FROM pending_members
        )
        SELECT jsonb_build_object(
          'ok', true,
          'syncedAt', now(),
          'version', 'v129',
          'keyColumn', %L,
          'accounts', COALESCE((SELECT jsonb_object_agg(acct_key, acct_val) FROM combined), '{}'::jsonb)
        );
      $body$;
    $fn$,
      v_key_col, v_json_col, v_key_col, v_key_col,
      v_nick_expr, v_gym_expr, v_week_expr, v_updated_expr, v_key_where,
      v_mem_key_col, v_mem_key_col, v_mem_key_col,
      v_mem_nick_col, v_mem_key_col, v_mem_nick_col, v_mem_key_col,
      v_mem_key_col, v_mem_key_col, v_mem_nick_col, v_mem_key_col,
      v_key_col
    );
  ELSE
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
          'version', 'v129',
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
                'updatedAt', %s,
                'isPendingJoin', false
              )
            )
            FROM public.bnbc_mma_accounts a
            WHERE %s
          ), '{}'::jsonb)
        );
      $body$;
    $fn$,
      v_key_col, v_key_col, v_json_col, v_key_col, v_key_col,
      v_nick_expr, v_gym_expr, v_week_expr, v_updated_expr, v_key_where
    );
  END IF;
  EXECUTE v_hub_sql;

  v_ins_cols := format('%I, %I', v_key_col, v_json_col);
  v_ins_vals := CASE
    WHEN v_key_type = 'uuid' THEN 'v_uid::uuid, v_clean'
    ELSE 'v_uid, v_clean'
  END;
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
      v_assert_json jsonb;
      v_upd_cnt integer := 0;
    BEGIN
      IF v_nick = '' OR length(trim(COALESCE(p_pin, ''))) < 4 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'AUTH_REQUIRED', 'detail', '닉네임 또는 4자리 PIN 누락');
      END IF;

      -- 1) PIN 검증 (기존 _bnbc_mma_assert_pin이 어떤 반환 타입이든 안전하게 처리)
      IF %L THEN
        BEGIN
          EXECUTE 'SELECT to_jsonb(public._bnbc_mma_assert_pin($1, $2))'
            INTO v_assert_json
            USING v_nick, p_pin;
          v_uid := NULLIF(trim(COALESCE(
            v_assert_json->>'member_id',
            v_assert_json->>'user_id',
            v_assert_json->>'id',
            trim(both '"' from v_assert_json::text)
          )), '');
        EXCEPTION WHEN OTHERS THEN
          RETURN jsonb_build_object(
            'ok', false,
            'error', 'PIN_ASSERT_FAILED: ' || SQLERRM,
            'code', SQLSTATE
          );
        END;
      END IF;

      IF v_uid IS NULL OR v_uid = '' OR v_uid = 'null' THEN
        v_uid := lower(regexp_replace(v_nick, '\s+', '_', 'g'));
      END IF;

      v_gym := COALESCE(NULLIF(trim(p_account_json->>'gymName'), ''), v_nick || ' 짐');
      v_clean := (COALESCE(p_account_json, '{}'::jsonb) - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken')
        || jsonb_build_object('nickname', v_nick, 'gymName', v_gym, 'memberId', v_uid);

      -- 2) UPSERT (ON CONFLICT 제약조건이 없으면 UPDATE -> INSERT 폴백)
      BEGIN
        INSERT INTO public.bnbc_mma_accounts (%s)
        VALUES (%s)
        ON CONFLICT (%I) DO UPDATE SET %s;
      EXCEPTION
        WHEN invalid_column_reference OR undefined_object THEN
          UPDATE public.bnbc_mma_accounts
          SET %I = v_clean
          WHERE %I::text = v_uid;
          GET DIAGNOSTICS v_upd_cnt = ROW_COUNT;
          IF v_upd_cnt = 0 THEN
            INSERT INTO public.bnbc_mma_accounts (%s)
            VALUES (%s);
          END IF;
        WHEN OTHERS THEN
          RETURN jsonb_build_object(
            'ok', false,
            'error', 'UPSERT_FAILED: ' || SQLERRM,
            'code', SQLSTATE,
            'memberId', v_uid
          );
      END;

      RETURN jsonb_build_object('ok', true, 'memberId', v_uid, 'userId', v_uid, 'updatedAt', now());
    END;
    $body$;
  $fn$,
    v_has_assert,
    v_ins_cols, v_ins_vals, v_key_col, v_upd_sets,
    v_json_col, v_key_col,
    v_ins_cols, v_ins_vals
  );
  EXECUTE v_save_sql;
END $$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_hub(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bnbc_mma_account(text, text, jsonb, text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
