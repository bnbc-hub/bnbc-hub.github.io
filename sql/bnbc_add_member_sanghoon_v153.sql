-- ============================================================================
-- BNBC MMA v153: 신규 PIN 유저 '상훈' 비파괴 추가 SQL (완전 안전 · 멱등)
-- 대상 테이블: public.bnbc_members(nickname text, pin_hash text)
--
-- [실행 전 안내]
--   아래 SQL의 '0000' 두 곳을 '상훈'에게 배부할 실제 4자리 PIN으로 바꾼 뒤
--   Supabase SQL Editor에서 1회 실행해 주세요.
--   (DROP / TRUNCATE / DELETE 없음 · 기존 멤버 데이터 영향 0%)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1) UNIQUE 제약 여부와 무관하게 안전한 WHERE NOT EXISTS 멱등 추가
INSERT INTO public.bnbc_members (nickname, pin_hash)
SELECT
  '상훈',
  extensions.crypt('0000', extensions.gen_salt('bf'))
WHERE NOT EXISTS (
  SELECT 1
  FROM public.bnbc_members m
  WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g') = '상훈'
);

-- 2) 검증: 전체 멤버 수 확인
SELECT COUNT(*) AS total_members
FROM public.bnbc_members;

-- 3) 검증: '상훈' 등록 및 PIN 해시 검증(pin_ok = true 확인; '0000'을 실제 입력한 PIN으로 동일하게 변경)
SELECT
  m.nickname,
  (m.pin_hash IS NOT NULL AND m.pin_hash <> '') AS has_pin_hash,
  (m.pin_hash = extensions.crypt('0000', m.pin_hash)) AS pin_ok
FROM public.bnbc_members m
WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g') = '상훈';

-- PostgREST 스키마 캐시 갱신 (안전용)
NOTIFY pgrst, 'reload schema';
