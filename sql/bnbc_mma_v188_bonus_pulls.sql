-- ============================================================================
-- BNBC MMA v188: 모든 현재 PIN 유저 스카우트 무료 뽑기 +10회 일회성 지급 (비파괴 · 멱등)
-- 절대 규칙: DROP / TRUNCATE / DELETE 없음
-- 실행 방법: Supabase SQL Editor에서 1회 실행 (재실행해도 중복 지급되지 않음)
-- 동작 규칙:
--   1) bonusV188FreePull10Applied = false (또는 미존재) 인 모든 계정에만 적용
--   2) account_json.bonusFreePulls += 10 (상한 20회 초과 허용: 20/20 -> 30/20, 14/20 -> 24/20)
--   3) account_json.bonusV188FreePull10Applied = true 설정으로 재실행/재로그인 중복 지급 차단
--   4) 다음 주 월요일 주간 기본 20회 충전 시 클라이언트에서 Math.max(현재 보유, 20) 규칙 적용
-- ============================================================================

DO $$
DECLARE
  v_updated_count integer := 0;
BEGIN
  IF to_regclass('public.bnbc_mma_accounts') IS NULL THEN
    RAISE EXCEPTION 'public.bnbc_mma_accounts 테이블이 존재하지 않습니다.';
  END IF;

  WITH target_rows AS (
    SELECT ctid, account_json
    FROM public.bnbc_mma_accounts
    WHERE account_json IS NOT NULL
      AND COALESCE((account_json->>'bonusV188FreePull10Applied')::boolean, false) = false
  )
  UPDATE public.bnbc_mma_accounts a
  SET
    account_json = jsonb_set(
      jsonb_set(
        a.account_json,
        '{bonusFreePulls}',
        to_jsonb(COALESCE((a.account_json->>'bonusFreePulls')::int, 0) + 10),
        true
      ),
      '{bonusV188FreePull10Applied}',
      'true'::jsonb,
      true
    ),
    updated_at = NOW()
  FROM target_rows t
  WHERE a.ctid = t.ctid;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RAISE NOTICE 'BNBC v188 일회성 무료 뽑기 +10회 지급 완료: %개 계정 업데이트됨', v_updated_count;
END $$;

-- 확인용 조회 쿼리 (읽기 전용)
SELECT
  COALESCE(account_json->>'nickname', account_json->>'gymName', '(unknown)') AS manager,
  COALESCE((account_json->>'weeklyPullUsed')::int, 0) AS weekly_used,
  COALESCE((account_json->>'bonusFreePulls')::int, 0) AS bonus_free_pulls,
  GREATEST(0, 20 - COALESCE((account_json->>'weeklyPullUsed')::int, 0))
    + COALESCE((account_json->>'bonusFreePulls')::int, 0) AS total_free_remaining,
  COALESCE((account_json->>'bonusV188FreePull10Applied')::boolean, false) AS bonus_v188_applied
FROM public.bnbc_mma_accounts
ORDER BY manager;
