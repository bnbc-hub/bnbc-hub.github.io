-- ============================================================================
-- BNBC MMA v189: BB LIVE / BB 스파링 / 명예의 전당 전 PIN 유저 동기화 보완 (비파괴 · 멱등)
-- 절대 규칙: DROP / TRUNCATE / DELETE 없음
-- 목적:
--   1) 기존 v174 SQL (create_bnbc_sparring_invite 등)과 클라이언트 구버전 RPC명
--      (create_bnbc_mma_sparring_invite 등) 불일치로 발생하던 404 폴백을 방지하는 호환 래퍼 제공
--   2) BB LIVE 2+2 출전 등록(LIGHT_LIST/HEAVY_LIST), 중복 계정(pado vs Pado),
--      HOF 헌액 현황 점검용 읽기 전용 진단 쿼리 제공
-- ============================================================================

CREATE OR REPLACE FUNCTION public.list_bnbc_mma_sparring_rooms(p_member_id text)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT public.list_bnbc_sparring_rooms(p_member_id);
$$;

CREATE OR REPLACE FUNCTION public.finish_bnbc_mma_sparring_room(
  p_room_id text,
  p_member_id text,
  p_member_pin text,
  p_result_json jsonb
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT public.finish_bnbc_sparring_room(p_room_id, p_result_json);
$$;

GRANT EXECUTE ON FUNCTION public.list_bnbc_mma_sparring_rooms(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_bnbc_mma_sparring_room(text, text, text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

-- [진단용 읽기 전용 쿼리 1] 대소문자/공백 중복 계정(예: Pado vs pado) 점검
SELECT
  lower(regexp_replace(trim(COALESCE(account_json->>'nickname', account_json->>'gymName', '')), '\s+', ' ', 'g')) AS norm_owner,
  count(*) AS row_count,
  max(updated_at) AS latest_updated_at
FROM public.bnbc_mma_accounts
GROUP BY 1
HAVING count(*) > 1
ORDER BY row_count DESC;

-- [진단용 읽기 전용 쿼리 2] 계정별 bbLiveReg(2+2), 적용된 BB LIVE/스파링 수, HOF 헌액 수
SELECT
  COALESCE(account_json->>'nickname', account_json->>'gymName', '(unknown)') AS manager,
  jsonb_array_length(COALESCE(account_json->'bbLiveReg'->'LIGHT_LIST', '[]'::jsonb)) AS light_reg_cnt,
  jsonb_array_length(COALESCE(account_json->'bbLiveReg'->'HEAVY_LIST', '[]'::jsonb)) AS heavy_reg_cnt,
  jsonb_array_length(COALESCE(account_json->'appliedBbLiveBoutIds', '[]'::jsonb)) AS bblive_applied_cnt,
  jsonb_array_length(COALESCE(account_json->'appliedBbSparBoutIds', '[]'::jsonb)) AS bbspar_applied_cnt,
  jsonb_array_length(COALESCE(account_json->'hallOfFame', '[]'::jsonb)) AS hof_cnt,
  updated_at
FROM public.bnbc_mma_accounts
ORDER BY updated_at DESC NULLS LAST;
