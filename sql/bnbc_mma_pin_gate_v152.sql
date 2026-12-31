-- ============================================================================
-- BNBC MMA v152: 전체 사이트 통합 PIN 엄격 검증 게이트 RPC (비파괴)
-- 대상 실제 스키마:
--   - public.bnbc_members(nickname text, pin_hash text [bcrypt])
-- 절대 규칙:
--   - DROP / TRUNCATE / DELETE 없음
--   - pin_hash / password / token 응답 0% 포함
--   - 기존 _bnbc_mma_assert_pin(text, text) 시그니처 절대 미변경
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) anon 호출 가능한 엄격 PIN 검증 래퍼: public.verify_bnbc_mma_pin
CREATE OR REPLACE FUNCTION public.verify_bnbc_mma_pin(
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
  v_nick_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_pin       text := trim(COALESCE(p_pin, ''));
  v_row       record;
BEGIN
  IF v_nick_norm = '' OR char_length(v_pin) < 4 THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
    );
  END IF;

  SELECT m.nickname, m.pin_hash
    INTO v_row
  FROM public.bnbc_members m
  WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g') = v_nick_norm
  LIMIT 1;

  IF NOT FOUND OR v_row.pin_hash IS NULL OR v_row.pin_hash = '' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
    );
  END IF;

  IF v_row.pin_hash = extensions.crypt(v_pin, v_row.pin_hash) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'member_id', v_row.nickname,
      'id', v_row.nickname,
      'nickname', v_row.nickname
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', false,
    'error', 'INVALID_PIN',
    'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
  );
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'INVALID_PIN',
      'message', 'PIN이 올바르지 않습니다. 다시 확인해 주세요.'
    );
END;
$$;

-- 2) 기존 클라이언트 호환 별칭: public.verify_bnbc_pin
CREATE OR REPLACE FUNCTION public.verify_bnbc_pin(
  p_nickname text,
  p_pin text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, extensions
AS $$
  SELECT public.verify_bnbc_mma_pin(p_nickname, p_pin);
$$;

-- 3) 실행 권한 부여 (anon, authenticated)
GRANT EXECUTE ON FUNCTION public.verify_bnbc_mma_pin(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_bnbc_pin(text, text) TO anon, authenticated;

-- 기존 _bnbc_mma_assert_pin(text, text)가 존재하면 anon/authenticated EXECUTE 권한 보강
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = '_bnbc_mma_assert_pin'
      AND pg_get_function_identity_arguments(p.oid) = 'p_nickname text, p_pin text'
  ) THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public._bnbc_mma_assert_pin(text, text) TO anon, authenticated';
  ELSIF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = '_bnbc_mma_assert_pin'
      AND pg_get_function_identity_arguments(p.oid) = 'text, text'
  ) THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public._bnbc_mma_assert_pin(text, text) TO anon, authenticated';
  END IF;
END;
$$;

-- PostgREST 스키마 캐시 즉시 갱신
NOTIFY pgrst, 'reload schema';
