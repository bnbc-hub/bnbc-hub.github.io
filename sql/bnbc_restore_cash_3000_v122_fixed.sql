-- ============================================================================
-- BNBC MMA v122 (FIXED): 모든 실제 PIN 유저 체육관 현금 잔고 3,000만 원 일괄 복구 SQL (비파괴)
-- 수정 내역:
--   - 기존 실패 원인: ERROR 42703 (column "user_id" does not exist)
--   - 확인된 실제 컬럼명 (bnbc_mma_supabase_v100.sql / v102.sql 기준):
--       * 기본 키 컬럼: member_id  (user_id 아님!)
--       * 계정 JSON 컬럼: account_json
--       * 수정 시각 컬럼: updated_at
--   - 추가 안전장치: DO $$ ... $$ 블록에서 information_schema.columns로 실제
--     키 컬럼(member_id → user_id → owner_id → id → nickname)과 JSON 컬럼
--     (account_json → data → payload → state)을 자동 감지해 UPDATE합니다.
--   - 검증된 금액 단위: 만 원 단위 정수 (3000 = 3,000만 원)
--     * 근거: STARTING_CASH = 2000, 현금 뽑기 1회 = 800 (UI 표기: 800만 / 3,000만)
--   - 보존 범위: 로스터·티켓·천장·전적·8대 스탯·외형·HOF·픽·퀴즈·게시판 100% 유지
--   - 추가 안전 플래그: cashResetEpoch = '20261229_3000'
--     (구버전 localStorage 잔고가 DB 복구값 3,000만을 다시 덮어쓰는 것 방지)
--   - 절대 규칙: DROP / DELETE / TRUNCATE 없음
-- 실행 위치: Supabase Dashboard -> SQL Editor (1회 실행)
-- ============================================================================

DO $$
DECLARE
  v_key_col     text;
  v_json_col    text;
  v_has_gym     boolean;
  v_has_updated boolean;
  v_gym_expr    text;
  v_set_updated text;
  v_sql         text;
  v_updated_cnt integer := 0;
BEGIN
  IF to_regclass('public.bnbc_mma_accounts') IS NULL THEN
    RAISE EXCEPTION 'public.bnbc_mma_accounts 테이블이 존재하지 않습니다.';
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

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'gym_name'
  ) INTO v_has_gym;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'bnbc_mma_accounts' AND column_name = 'updated_at'
  ) INTO v_has_updated;

  IF v_has_gym THEN
    v_gym_expr := format('COALESCE(%I->>''gymName'', gym_name, '''')', v_json_col);
  ELSE
    v_gym_expr := format('COALESCE(%I->>''gymName'', '''')', v_json_col);
  END IF;

  IF v_has_updated THEN
    v_set_updated := ', updated_at = now()';
  ELSE
    v_set_updated := '';
  END IF;

  v_sql := format($upd$
    UPDATE public.bnbc_mma_accounts
    SET
      %I = jsonb_set(
        jsonb_set(
          COALESCE(%I, '{}'::jsonb),
          '{cash}',
          '3000'::jsonb,
          true
        ),
        '{cashResetEpoch}',
        '"20261229_3000"'::jsonb,
        true
      )
      %s
    WHERE %I IS NOT NULL
      AND %I::text !~* '^(rival_|ai_|npc_|guest_)'
      AND %s !~* '(게스트|호랑이 탑팀|바이퍼 MMA|아이언 케이지)'
  $upd$,
    v_json_col,
    v_json_col,
    v_set_updated,
    v_key_col,
    v_key_col,
    v_gym_expr
  );

  EXECUTE v_sql;
  GET DIAGNOSTICS v_updated_cnt = ROW_COUNT;

  RAISE NOTICE '[BNBC v122 CASH RESTORE] 완료 -> key=%, json=%, updated_rows=% (모두 3,000만 원 설정)',
    v_key_col, v_json_col, v_updated_cnt;
END $$;

-- 변경 결과 즉시 확인 (PIN/비밀번호 미출력, 컬럼명 안전 조회)
SELECT
  COALESCE(to_jsonb(a)->>'member_id', to_jsonb(a)->>'user_id', to_jsonb(a)->>'owner_id', to_jsonb(a)->>'id', '') AS account_key,
  COALESCE(NULLIF(trim(to_jsonb(a)->>'nickname'), ''), to_jsonb(a)->'account_json'->>'nickname', '') AS nickname,
  COALESCE(NULLIF(trim(to_jsonb(a)->>'gym_name'), ''), to_jsonb(a)->'account_json'->>'gymName', '') AS gym_name,
  (COALESCE(to_jsonb(a)->'account_json', to_jsonb(a)->'data', to_jsonb(a)->'payload', to_jsonb(a)->'state', '{}'::jsonb)->>'cash')::numeric AS cash_manwon,
  COALESCE(to_jsonb(a)->'account_json', to_jsonb(a)->'data', to_jsonb(a)->'payload', to_jsonb(a)->'state', '{}'::jsonb)->>'cashResetEpoch' AS cash_reset_epoch,
  to_jsonb(a)->>'updated_at' AS updated_at
FROM public.bnbc_mma_accounts a
WHERE COALESCE(to_jsonb(a)->>'member_id', to_jsonb(a)->>'user_id', to_jsonb(a)->>'owner_id', to_jsonb(a)->>'id', '') !~* '^(rival_|ai_|npc_|guest_)'
ORDER BY nickname ASC;
