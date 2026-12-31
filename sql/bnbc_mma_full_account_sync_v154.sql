-- ============================================================================
-- BNBC MMA v154: PC↔모바일 100% 무손실 단일 정본 계정 조회 RPC (비파괴)
-- 목적:
--   - get_bnbc_mma_hub 는 타 유저 표시용 슬림 응답이므로, 본인 계정 복원 시
--     matchHistory/recentLog/단련실/스폰서/bbLiveReg 를 포함한 완전한 account_json 반환
--   - 이전 중복 행이 남아 있더라도 정규화 키 기준 최신 1행(활성 로스터 > 0 우선,
--     updated_at DESC NULLS LAST LIMIT 1)만 반환
-- 절대 규칙:
--   - DROP / TRUNCATE / DELETE 없음
--   - pin_hash / password / token 응답 0% 포함
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.get_bnbc_mma_my_account(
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
  v_auth      jsonb;
  v_nick      text;
  v_norm      text;
  v_row       record;
  v_clean     jsonb;
BEGIN
  -- 1) 엄격 PIN 검증 (기존 _bnbc_mma_assert_pin 그대로 재사용)
  BEGIN
    v_auth := public._bnbc_mma_assert_pin(p_nickname, p_pin);
    v_nick := NULLIF(trim(COALESCE(
      v_auth->>'nickname',
      v_auth->>'member_id',
      v_auth->>'id'
    )), '');
    IF v_nick IS NULL OR COALESCE((v_auth->>'ok')::boolean, false) = false THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'INVALID_PIN',
        'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
      );
    END IF;
  EXCEPTION
    WHEN OTHERS THEN
      RETURN jsonb_build_object(
        'ok', false,
        'error', 'INVALID_PIN',
        'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
      );
  END;

  v_norm := regexp_replace(lower(trim(v_nick)), '[\s_]+', '', 'g');

  -- 2) 중복 행이 남아 있어도 정규화 키 기준 최신 1행 반환 (빈 행보다 활성 로스터 > 0 우선)
  SELECT a.member_id, a.nickname, a.account_json, a.updated_at
    INTO v_row
  FROM public.bnbc_mma_accounts a
  WHERE regexp_replace(lower(trim(COALESCE(a.nickname, ''))), '[\s_]+', '', 'g') = v_norm
     OR regexp_replace(lower(trim(COALESCE(a.member_id, ''))), '[\s_]+', '', 'g') = v_norm
  ORDER BY
    (
      (CASE WHEN jsonb_typeof(a.account_json->'roster'->'LIGHT') = 'array' THEN jsonb_array_length(a.account_json->'roster'->'LIGHT') ELSE 0 END) +
      (CASE WHEN jsonb_typeof(a.account_json->'roster'->'HEAVY') = 'array' THEN jsonb_array_length(a.account_json->'roster'->'HEAVY') ELSE 0 END)
      > 0
    ) DESC,
    a.updated_at DESC NULLS LAST
  LIMIT 1;

  IF NOT FOUND OR v_row.account_json IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'found', false,
      'nickname', v_nick,
      'member_id', v_nick
    );
  END IF;

  -- 민감 필드 제거 (방어적 정제)
  v_clean := v_row.account_json - 'pin' - 'password' - 'pinHash' - 'pin_hash' - 'authToken' - 'token' - 'secret';

  RETURN jsonb_build_object(
    'ok', true,
    'found', true,
    'member_id', v_row.member_id,
    'nickname', COALESCE(NULLIF(trim(v_row.nickname), ''), v_nick),
    'updated_at', v_row.updated_at,
    'account_json', v_clean
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_my_account(text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
