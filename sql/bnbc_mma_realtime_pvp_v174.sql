-- ============================================================================
-- BNBC MMA v174: 상대 수락 기반 실시간 BB 스파링 PvP 방·초대 RPC (비파괴 전용)
-- 원칙: CREATE IF NOT EXISTS / CREATE OR REPLACE / 기존 데이터 보존
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bnbc_mma_sparring_rooms (
  room_id            text PRIMARY KEY,
  week_key           text NOT NULL DEFAULT '',
  challenger_id      text NOT NULL DEFAULT '',
  challenger_nick    text NOT NULL,
  opponent_id        text NOT NULL DEFAULT '',
  opponent_nick      text NOT NULL,
  weight_class       text NOT NULL DEFAULT 'LIGHT',
  challenger_fighter jsonb NOT NULL DEFAULT '{}'::jsonb,
  opponent_fighter   jsonb NOT NULL DEFAULT '{}'::jsonb,
  status             text NOT NULL DEFAULT 'pending',
  match_seed         text NOT NULL DEFAULT '',
  started_at         bigint,
  result_json        jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- 1) 스파링 초대 생성 (PIN 검증 후 pending 상태 방 생성)
CREATE OR REPLACE FUNCTION public.create_bnbc_sparring_invite(
  p_room_id text,
  p_week_key text,
  p_challenger_id text,
  p_challenger_nick text,
  p_challenger_pin text,
  p_opponent_id text,
  p_opponent_nick text,
  p_weight_class text,
  p_challenger_fighter jsonb,
  p_opponent_fighter jsonb,
  p_match_seed text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_pin_ok boolean := false;
  v_rid text := btrim(COALESCE(p_room_id, ''));
  v_row public.bnbc_mma_sparring_rooms%ROWTYPE;
BEGIN
  IF v_rid = '' OR btrim(COALESCE(p_challenger_nick, '')) = '' OR btrim(COALESCE(p_opponent_nick, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MISSING_FIELDS');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.bnbc_members m
    WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g')
        = regexp_replace(lower(trim(p_challenger_nick)), '[\s_]+', '', 'g')
      AND m.pin_hash = extensions.crypt(COALESCE(p_challenger_pin, ''), m.pin_hash)
  ) INTO v_pin_ok;

  IF NOT v_pin_ok THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN_MISMATCH');
  END IF;

  INSERT INTO public.bnbc_mma_sparring_rooms (
    room_id, week_key, challenger_id, challenger_nick, opponent_id, opponent_nick,
    weight_class, challenger_fighter, opponent_fighter, status, match_seed, created_at, updated_at
  )
  VALUES (
    v_rid, COALESCE(p_week_key, ''), COALESCE(p_challenger_id, ''), btrim(p_challenger_nick),
    COALESCE(p_opponent_id, ''), btrim(p_opponent_nick),
    CASE WHEN upper(COALESCE(p_weight_class, 'LIGHT')) = 'HEAVY' THEN 'HEAVY' ELSE 'LIGHT' END,
    COALESCE(p_challenger_fighter, '{}'::jsonb), COALESCE(p_opponent_fighter, '{}'::jsonb),
    'pending', COALESCE(p_match_seed, ''), now(), now()
  )
  ON CONFLICT (room_id) DO NOTHING;

  SELECT * INTO v_row FROM public.bnbc_mma_sparring_rooms WHERE room_id = v_rid;
  RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_row));
END;
$$;

-- 2) 내게 온 초대 / 내가 보낸 초대 / 진행 중 방 목록 조회
CREATE OR REPLACE FUNCTION public.list_bnbc_sparring_rooms(p_nickname text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_rooms jsonb;
BEGIN
  IF v_norm = '' THEN
    RETURN jsonb_build_object('ok', true, 'rooms', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.updated_at DESC), '[]'::jsonb)
  INTO v_rooms
  FROM (
    SELECT * FROM public.bnbc_mma_sparring_rooms
    WHERE (
      regexp_replace(lower(trim(challenger_nick)), '[\s_]+', '', 'g') = v_norm
      OR regexp_replace(lower(trim(opponent_nick)), '[\s_]+', '', 'g') = v_norm
    )
    AND status IN ('pending', 'active', 'finished')
    ORDER BY updated_at DESC
    LIMIT 30
  ) r;

  RETURN jsonb_build_object('ok', true, 'rooms', v_rooms);
END;
$$;

-- 3) 초대 응답 (accept -> active + started_at 확정 / decline -> declined)
CREATE OR REPLACE FUNCTION public.respond_bnbc_sparring_invite(
  p_room_id text,
  p_nickname text,
  p_pin text,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_pin_ok boolean := false;
  v_norm text := regexp_replace(lower(trim(COALESCE(p_nickname, ''))), '[\s_]+', '', 'g');
  v_act text := lower(btrim(COALESCE(p_action, '')));
  v_row public.bnbc_mma_sparring_rooms%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.bnbc_members m
    WHERE regexp_replace(lower(trim(COALESCE(m.nickname, ''))), '[\s_]+', '', 'g') = v_norm
      AND m.pin_hash = extensions.crypt(COALESCE(p_pin, ''), m.pin_hash)
  ) INTO v_pin_ok;

  IF NOT v_pin_ok THEN
    RETURN jsonb_build_object('ok', false, 'error', 'PIN_MISMATCH');
  END IF;

  SELECT * INTO v_row FROM public.bnbc_mma_sparring_rooms WHERE room_id = btrim(COALESCE(p_room_id, ''));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ROOM_NOT_FOUND');
  END IF;

  IF regexp_replace(lower(trim(v_row.opponent_nick)), '[\s_]+', '', 'g') <> v_norm THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NOT_OPPONENT');
  END IF;

  IF v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_row), 'already_handled', true);
  END IF;

  IF v_act = 'accept' THEN
    UPDATE public.bnbc_mma_sparring_rooms
    SET status = 'active',
        started_at = (extract(epoch FROM now()) * 1000)::bigint,
        updated_at = now()
    WHERE room_id = v_row.room_id
    RETURNING * INTO v_row;
  ELSIF v_act = 'decline' THEN
    UPDATE public.bnbc_mma_sparring_rooms
    SET status = 'declined',
        updated_at = now()
    WHERE room_id = v_row.room_id
    RETURNING * INTO v_row;
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_ACTION');
  END IF;

  RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_row));
END;
$$;

-- 4) 스파링 완주 후 최초 확정 결과 1회 저장
CREATE OR REPLACE FUNCTION public.finish_bnbc_sparring_room(
  p_room_id text,
  p_result_json jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_row public.bnbc_mma_sparring_rooms%ROWTYPE;
BEGIN
  UPDATE public.bnbc_mma_sparring_rooms
  SET status = 'finished',
      result_json = CASE WHEN result_json IS NOT NULL THEN result_json ELSE COALESCE(p_result_json, '{}'::jsonb) END,
      updated_at = now()
  WHERE room_id = btrim(COALESCE(p_room_id, ''))
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ROOM_NOT_FOUND');
  END IF;

  RETURN jsonb_build_object('ok', true, 'room', to_jsonb(v_row));
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_bnbc_sparring_invite(text, text, text, text, text, text, text, text, jsonb, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_bnbc_sparring_rooms(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_bnbc_sparring_invite(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_bnbc_sparring_room(text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
