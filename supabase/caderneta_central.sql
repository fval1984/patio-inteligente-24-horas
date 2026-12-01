-- Caderneta centralizada no lançamento do veículo.
-- Não copia cobrança, não apaga veículo, recebimento ou despesa.
-- A caderneta lê public.receivables (vehicle_id). O Caixa continua em public.cash_movements.
-- Execute uma vez no SQL Editor do Supabase.

-- 1. Backup da primeira execução. Uma nova execução não substitui o backup.
DO $$
BEGIN
  IF to_regclass('public.backup_receivables_caderneta') IS NULL THEN
    CREATE TABLE public.backup_receivables_caderneta AS TABLE public.receivables;
  END IF;
  IF to_regclass('public.backup_cash_movements_caderneta') IS NULL THEN
    CREATE TABLE public.backup_cash_movements_caderneta AS TABLE public.cash_movements;
  END IF;
  IF to_regclass('public.backup_payables_caderneta') IS NULL THEN
    CREATE TABLE public.backup_payables_caderneta AS TABLE public.payables;
  END IF;
END $$;

ALTER TABLE public.cash_movements ADD COLUMN IF NOT EXISTS aprovado_caixa boolean NOT NULL DEFAULT false;
ALTER TABLE public.cash_movements ADD COLUMN IF NOT EXISTS excluir_do_saldo boolean NOT NULL DEFAULT false;
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS financeiro_aprovado_contas_receber boolean;

ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS valor_faturado numeric(14, 2);
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS valor_recebido numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS valor_desconto numeric(14, 2) NOT NULL DEFAULT 0;
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS data_origem date;
ALTER TABLE public.receivables ADD COLUMN IF NOT EXISTS modalidade_pagamento text;

COMMENT ON COLUMN public.receivables.valor_faturado IS
  'Valor cobrado, ligado a este lançamento. A caderneta lê daqui. Não é dinheiro no Caixa.';
COMMENT ON COLUMN public.receivables.valor_recebido IS
  'Soma já recebida deste lançamento. O Caixa guarda o movimento; esta coluna é o saldo do título.';

CREATE TABLE IF NOT EXISTS public.caderneta_validacao_totais (
  momento text PRIMARY KEY,
  aberto numeric(14, 2) NOT NULL DEFAULT 0,
  caixa_entradas numeric(14, 2) NOT NULL DEFAULT 0,
  caixa_saidas numeric(14, 2) NOT NULL DEFAULT 0,
  registrado_em timestamptz NOT NULL DEFAULT timezone('utc', now())
);

INSERT INTO public.caderneta_validacao_totais (momento, aberto, caixa_entradas, caixa_saidas)
SELECT
  'antes',
  COALESCE((
    SELECT SUM(valor) FROM public.receivables
    WHERE status = 'EM_ABERTO' AND COALESCE(valor, 0) > 0
  ), 0),
  COALESCE((
    SELECT SUM(valor) FROM public.cash_movements
    WHERE upper(tipo_conta) IN ('RECEBER', 'ENTRADA')
      AND COALESCE(excluir_do_saldo, false) = false
  ), 0),
  COALESCE((
    SELECT SUM(valor) FROM public.cash_movements
    WHERE upper(tipo_conta) IN ('PAGAR', 'SAIDA', 'SAÍDA')
      AND COALESCE(excluir_do_saldo, false) = false
  ), 0)
WHERE NOT EXISTS (SELECT 1 FROM public.caderneta_validacao_totais WHERE momento = 'antes');

-- Preenche colunas novas sem alterar valor, status ou caixa.
UPDATE public.receivables
SET valor_faturado = COALESCE(valor_faturado, valor)
WHERE valor_faturado IS NULL AND valor IS NOT NULL;

UPDATE public.receivables
SET valor_recebido = valor
WHERE upper(status) IN ('PAGO', 'RECEBIDO', 'BAIXADO', 'QUITADO')
  AND COALESCE(valor_recebido, 0) = 0
  AND COALESCE(valor, 0) > 0;

UPDATE public.receivables
SET data_origem = COALESCE(data_origem, period_start::date, created_at::date)
WHERE data_origem IS NULL
  AND (period_start IS NOT NULL OR created_at IS NOT NULL);

CREATE TABLE IF NOT EXISTS public.recebimento_alocacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  cash_movement_id uuid NOT NULL REFERENCES public.cash_movements (id) ON DELETE CASCADE,
  receivable_id uuid,
  vehicle_id uuid,
  valor numeric(14, 2) NOT NULL CHECK (valor >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

COMMENT ON TABLE public.recebimento_alocacoes IS
  'Rateio de um único movimento de Caixa entre os lançamentos dos veículos. Não duplica a cobrança.';

CREATE INDEX IF NOT EXISTS recebimento_alocacoes_mov_idx
  ON public.recebimento_alocacoes (cash_movement_id);
CREATE INDEX IF NOT EXISTS recebimento_alocacoes_receivable_idx
  ON public.recebimento_alocacoes (receivable_id);

ALTER TABLE public.recebimento_alocacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recebimento_alocacoes_select_own ON public.recebimento_alocacoes;
CREATE POLICY recebimento_alocacoes_select_own
  ON public.recebimento_alocacoes
  FOR SELECT
  TO authenticated
  USING (
    CASE
      WHEN to_regprocedure('public.patio_data_owner_match(uuid)') IS NOT NULL
        THEN public.patio_data_owner_match(user_id)
      ELSE auth.uid() = user_id
    END
  );

DROP POLICY IF EXISTS recebimento_alocacoes_insert_own ON public.recebimento_alocacoes;
CREATE POLICY recebimento_alocacoes_insert_own
  ON public.recebimento_alocacoes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    CASE
      WHEN to_regprocedure('public.patio_data_owner_match(uuid)') IS NOT NULL
        THEN public.patio_data_owner_match(user_id)
      ELSE auth.uid() = user_id
    END
  );

DROP POLICY IF EXISTS recebimento_alocacoes_delete_own ON public.recebimento_alocacoes;
CREATE POLICY recebimento_alocacoes_delete_own
  ON public.recebimento_alocacoes
  FOR DELETE
  TO authenticated
  USING (
    CASE
      WHEN to_regprocedure('public.patio_data_owner_match(uuid)') IS NOT NULL
        THEN public.patio_data_owner_match(user_id)
      ELSE auth.uid() = user_id
    END
  );

GRANT SELECT, INSERT, DELETE ON public.recebimento_alocacoes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recebimento_alocacoes TO service_role;

CREATE OR REPLACE FUNCTION public.caderneta_registrar_recebimento(
  p_user_id uuid,
  p_data date,
  p_forma text,
  p_origem text,
  p_itens jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_id uuid;
  v_valor numeric;
  v_desconto numeric;
  v_rec public.receivables%ROWTYPE;
  v_faturado numeric;
  v_recebido numeric;
  v_desc numeric;
  v_saldo numeric;
  v_total numeric := 0;
  v_mov uuid;
  v_vehicle uuid;
  v_pago boolean;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'usuário ausente';
  END IF;
  IF to_regprocedure('public.patio_data_owner_match(uuid)') IS NOT NULL THEN
    IF NOT public.patio_data_owner_match(p_user_id) THEN
      RAISE EXCEPTION 'sem permissão';
    END IF;
  ELSIF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'nenhum lançamento informado';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens)
  LOOP
    v_id := NULLIF(v_item->>'receivable_id', '')::uuid;
    v_valor := round(COALESCE((v_item->>'valor')::numeric, 0), 2);
    v_desconto := round(COALESCE((v_item->>'desconto')::numeric, 0), 2);
    IF v_id IS NULL OR v_valor < 0 OR v_desconto < 0 THEN
      RAISE EXCEPTION 'item inválido';
    END IF;
    SELECT * INTO v_rec FROM public.receivables WHERE id = v_id AND user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'lançamento não encontrado';
    END IF;
    v_faturado := COALESCE(v_rec.valor_faturado, v_rec.valor, 0);
    v_recebido := round(COALESCE(v_rec.valor_recebido, 0) + v_valor, 2);
    v_desc := round(COALESCE(v_rec.valor_desconto, 0) + v_desconto, 2);
    v_saldo := round(GREATEST(0, v_faturado - v_desc - v_recebido), 2);
    IF v_recebido - 0.009 > v_faturado - v_desc THEN
      RAISE EXCEPTION 'recebimento maior que o saldo';
    END IF;
    UPDATE public.receivables
    SET valor_faturado = v_faturado,
        valor_recebido = v_recebido,
        valor_desconto = v_desc,
        status = CASE WHEN v_saldo <= 0.009 THEN 'PAGO' ELSE 'EM_ABERTO' END,
        financeiro_aprovado_contas_receber = true
    WHERE id = v_id AND user_id = p_user_id;
    v_total := round(v_total + v_valor, 2);
  END LOOP;

  IF v_total > 0 THEN
    INSERT INTO public.cash_movements (
      user_id, tipo_conta, conta_id, valor, descricao, data_movimento, forma_pagamento, aprovado_caixa, excluir_do_saldo
    ) VALUES (
      p_user_id,
      'RECEBER',
      NULL,
      v_total,
      COALESCE(NULLIF(btrim(p_origem), ''), 'Recebimento da caderneta'),
      COALESCE(p_data, (timezone('America/Sao_Paulo', now()))::date),
      COALESCE(NULLIF(btrim(p_forma), ''), 'PIX'),
      true,
      false
    )
    RETURNING id INTO v_mov;

    INSERT INTO public.recebimento_alocacoes (user_id, cash_movement_id, receivable_id, vehicle_id, valor)
    SELECT
      p_user_id,
      v_mov,
      (item->>'receivable_id')::uuid,
      r.vehicle_id,
      round(COALESCE((item->>'valor')::numeric, 0), 2)
    FROM jsonb_array_elements(p_itens) item
    JOIN public.receivables r ON r.id = (item->>'receivable_id')::uuid AND r.user_id = p_user_id
    WHERE COALESCE((item->>'valor')::numeric, 0) > 0;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'vehicles' AND column_name = 'payment_status'
  ) THEN
    FOR v_vehicle IN
      SELECT DISTINCT r.vehicle_id
      FROM jsonb_array_elements(p_itens) item
      JOIN public.receivables r ON r.id = (item->>'receivable_id')::uuid
      WHERE r.vehicle_id IS NOT NULL
    LOOP
      SELECT bool_and(round(GREATEST(0, COALESCE(valor_faturado, valor, 0) - COALESCE(valor_desconto, 0) - COALESCE(valor_recebido, 0)), 2) <= 0.009)
        INTO v_pago
      FROM public.receivables
      WHERE user_id = p_user_id AND vehicle_id = v_vehicle AND COALESCE(valor, 0) > 0;
      UPDATE public.vehicles
      SET payment_status = CASE
        WHEN v_pago IS TRUE THEN 'PAGO'
        WHEN EXISTS (
          SELECT 1 FROM public.receivables
          WHERE user_id = p_user_id AND vehicle_id = v_vehicle AND COALESCE(valor_recebido, 0) > 0
        ) THEN 'PARCIAL'
        ELSE 'EM_ABERTO'
      END
      WHERE id = v_vehicle AND user_id = p_user_id;
    END LOOP;
  END IF;

  RETURN v_mov;
END;
$$;

CREATE OR REPLACE FUNCTION public.caderneta_estornar_recebimento(
  p_user_id uuid,
  p_movimento_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mov public.cash_movements%ROWTYPE;
  v_aloc record;
  v_rec public.receivables%ROWTYPE;
  v_recebido numeric;
  v_saldo numeric;
  v_vehicle uuid;
  v_pago boolean;
  v_vehicles uuid[];
BEGIN
  IF p_user_id IS NULL OR p_movimento_id IS NULL THEN
    RAISE EXCEPTION 'dados ausentes';
  END IF;
  IF to_regprocedure('public.patio_data_owner_match(uuid)') IS NOT NULL THEN
    IF NOT public.patio_data_owner_match(p_user_id) THEN
      RAISE EXCEPTION 'sem permissão';
    END IF;
  ELSIF auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;

  SELECT * INTO v_mov
  FROM public.cash_movements
  WHERE id = p_movimento_id AND user_id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'movimento não encontrado';
  END IF;

  FOR v_aloc IN
    SELECT * FROM public.recebimento_alocacoes
    WHERE cash_movement_id = p_movimento_id AND user_id = p_user_id
    FOR UPDATE
  LOOP
    SELECT * INTO v_rec FROM public.receivables WHERE id = v_aloc.receivable_id AND user_id = p_user_id FOR UPDATE;
    IF FOUND THEN
      v_recebido := round(GREATEST(0, COALESCE(v_rec.valor_recebido, 0) - COALESCE(v_aloc.valor, 0)), 2);
      v_saldo := round(GREATEST(0, COALESCE(v_rec.valor_faturado, v_rec.valor, 0) - COALESCE(v_rec.valor_desconto, 0) - v_recebido), 2);
      UPDATE public.receivables
      SET valor_recebido = v_recebido,
          status = CASE WHEN v_saldo <= 0.009 THEN 'PAGO' ELSE 'EM_ABERTO' END
      WHERE id = v_rec.id AND user_id = p_user_id;
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM public.recebimento_alocacoes WHERE cash_movement_id = p_movimento_id)
     AND v_mov.conta_id IS NOT NULL THEN
    SELECT * INTO v_rec FROM public.receivables WHERE id = v_mov.conta_id AND user_id = p_user_id FOR UPDATE;
    IF FOUND THEN
      v_recebido := round(GREATEST(0, COALESCE(v_rec.valor_recebido, 0) - COALESCE(v_mov.valor, 0)), 2);
      v_saldo := round(GREATEST(0, COALESCE(v_rec.valor_faturado, v_rec.valor, 0) - COALESCE(v_rec.valor_desconto, 0) - v_recebido), 2);
      UPDATE public.receivables
      SET valor_recebido = v_recebido,
          status = CASE WHEN v_saldo <= 0.009 THEN 'PAGO' ELSE 'EM_ABERTO' END
      WHERE id = v_rec.id AND user_id = p_user_id;
    END IF;
  END IF;

  SELECT array_agg(DISTINCT vehicle_id)
    INTO v_vehicles
  FROM (
    SELECT r.vehicle_id
    FROM public.recebimento_alocacoes a
    JOIN public.receivables r ON r.id = a.receivable_id
    WHERE a.cash_movement_id = p_movimento_id
      AND r.vehicle_id IS NOT NULL
    UNION
    SELECT r2.vehicle_id
    FROM public.receivables r2
    WHERE v_mov.conta_id IS NOT NULL
      AND r2.id = v_mov.conta_id
      AND r2.vehicle_id IS NOT NULL
  ) origem;

  DELETE FROM public.recebimento_alocacoes WHERE cash_movement_id = p_movimento_id AND user_id = p_user_id;
  DELETE FROM public.cash_movements WHERE id = p_movimento_id AND user_id = p_user_id;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'vehicles' AND column_name = 'payment_status'
  ) AND v_vehicles IS NOT NULL THEN
    FOREACH v_vehicle IN ARRAY v_vehicles
    LOOP
      SELECT bool_and(
        round(GREATEST(0, COALESCE(valor_faturado, valor, 0) - COALESCE(valor_desconto, 0) - COALESCE(valor_recebido, 0)), 2) <= 0.009
      )
        INTO v_pago
      FROM public.receivables
      WHERE user_id = p_user_id AND vehicle_id = v_vehicle AND COALESCE(valor, 0) > 0;
      UPDATE public.vehicles
      SET payment_status = CASE
        WHEN v_pago IS TRUE THEN 'PAGO'
        WHEN EXISTS (
          SELECT 1 FROM public.receivables
          WHERE user_id = p_user_id AND vehicle_id = v_vehicle AND COALESCE(valor_recebido, 0) > 0
        ) THEN 'PARCIAL'
        ELSE 'EM_ABERTO'
      END
      WHERE id = v_vehicle AND user_id = p_user_id;
    END LOOP;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.caderneta_registrar_recebimento(uuid, date, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caderneta_estornar_recebimento(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.caderneta_registrar_recebimento(uuid, date, text, text, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.caderneta_estornar_recebimento(uuid, uuid) TO authenticated, service_role;

INSERT INTO public.caderneta_validacao_totais (momento, aberto, caixa_entradas, caixa_saidas)
SELECT
  'depois',
  COALESCE((
    SELECT SUM(GREATEST(0, COALESCE(valor_faturado, valor, 0) - COALESCE(valor_desconto, 0) - COALESCE(valor_recebido, 0)))
    FROM public.receivables
    WHERE status = 'EM_ABERTO' AND COALESCE(valor, 0) > 0
  ), 0),
  COALESCE((
    SELECT SUM(valor) FROM public.cash_movements
    WHERE upper(tipo_conta) IN ('RECEBER', 'ENTRADA')
      AND COALESCE(excluir_do_saldo, false) = false
  ), 0),
  COALESCE((
    SELECT SUM(valor) FROM public.cash_movements
    WHERE upper(tipo_conta) IN ('PAGAR', 'SAIDA', 'SAÍDA')
      AND COALESCE(excluir_do_saldo, false) = false
  ), 0)
ON CONFLICT (momento) DO UPDATE
SET aberto = EXCLUDED.aberto,
    caixa_entradas = EXCLUDED.caixa_entradas,
    caixa_saidas = EXCLUDED.caixa_saidas,
    registrado_em = timezone('utc', now());

NOTIFY pgrst, 'reload schema';
