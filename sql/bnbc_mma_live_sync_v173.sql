-- ============================================================================
-- BNBC MMA v173: 10인 실시간 동일 BB LIVE 대진·결과 공유 테이블 및 RPC (비파괴)
-- 원칙: CREATE IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT DO NOTHING 전용
-- 비파괴 전용 (기존 데이터/테이블 삭제 구문 없음)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bnbc_mma_live_cards (
  week_key     text PRIMARY KEY,
  card_json    jsonb NOT NULL DEFAULT '{}'::jsonb,
  results_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- 1) 주간 공유 BB LIVE 카드 + 확정 결과 조회
CREATE OR REPLACE FUNCTION public.get_bnbc_mma_live_card(p_week_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_row public.bnbc_mma_live_cards%ROWTYPE;
BEGIN
  IF p_week_key IS NULL OR btrim(p_week_key) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MISSING_WEEK_KEY');
  END IF;

  SELECT * INTO v_row
  FROM public.bnbc_mma_live_cards
  WHERE week_key = btrim(p_week_key);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'found', false, 'week_key', btrim(p_week_key));
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'found', true,
    'week_key', v_row.week_key,
    'card_json', v_row.card_json,
    'results_json', v_row.results_json,
    'updated_at', v_row.updated_at
  );
END;
$$;

-- 2) 주간 공유 BB LIVE 카드 최초 1회 생성 (ON CONFLICT DO NOTHING으로 덮어쓰기 경합 차단)
CREATE OR REPLACE FUNCTION public.upsert_bnbc_mma_live_card(
  p_week_key text,
  p_card_json jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wk text := btrim(COALESCE(p_week_key, ''));
  v_row public.bnbc_mma_live_cards%ROWTYPE;
  v_inserted boolean := false;
BEGIN
  IF v_wk = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MISSING_WEEK_KEY');
  END IF;

  INSERT INTO public.bnbc_mma_live_cards (week_key, card_json, results_json, updated_at)
  VALUES (v_wk, COALESCE(p_card_json, '{}'::jsonb), '{}'::jsonb, now())
  ON CONFLICT (week_key) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT * INTO v_row
  FROM public.bnbc_mma_live_cards
  WHERE week_key = v_wk;

  RETURN jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'week_key', v_row.week_key,
    'card_json', v_row.card_json,
    'results_json', v_row.results_json,
    'updated_at', v_row.updated_at
  );
END;
$$;

-- 3) bout_id별 최초 확정 결과 1회 저장 (동일 bout_id 재전송 시 기존 확정 결과 보존)
CREATE OR REPLACE FUNCTION public.save_bnbc_mma_live_result(
  p_week_key text,
  p_bout_id text,
  p_result_json jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wk text := btrim(COALESCE(p_week_key, ''));
  v_bid text := btrim(COALESCE(p_bout_id, ''));
  v_results jsonb;
BEGIN
  IF v_wk = '' OR v_bid = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'MISSING_KEY');
  END IF;

  INSERT INTO public.bnbc_mma_live_cards (week_key, card_json, results_json, updated_at)
  VALUES (v_wk, '{}'::jsonb, jsonb_build_object(v_bid, COALESCE(p_result_json, '{}'::jsonb)), now())
  ON CONFLICT (week_key) DO UPDATE
    SET results_json = CASE
      WHEN public.bnbc_mma_live_cards.results_json ? v_bid
        THEN public.bnbc_mma_live_cards.results_json
      ELSE COALESCE(public.bnbc_mma_live_cards.results_json, '{}'::jsonb)
           || jsonb_build_object(v_bid, COALESCE(p_result_json, '{}'::jsonb))
    END,
    updated_at = now()
  RETURNING results_json INTO v_results;

  RETURN jsonb_build_object(
    'ok', true,
    'week_key', v_wk,
    'bout_id', v_bid,
    'result', v_results -> v_bid
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_bnbc_mma_live_card(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_bnbc_mma_live_card(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_bnbc_mma_live_result(text, text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
