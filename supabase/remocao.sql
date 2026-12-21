-- Módulo Remoção.
-- Idempotente. Não altera veículos, entradas, saídas, caixa, cobranças nem relatórios existentes.
-- Os valores ficam só nestas tabelas.
-- Executar no Supabase → SQL Editor → Run.

ALTER TABLE public.track_managers
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'GESTOR_PISTA';

ALTER TABLE public.track_managers DROP CONSTRAINT IF EXISTS track_managers_role_check;
ALTER TABLE public.track_managers ADD CONSTRAINT track_managers_role_check
  CHECK (role IN ('GESTOR_PISTA', 'OPERADOR_CADASTRO', 'VISTORIADOR', 'VISUALIZADOR', 'PRESTADOR_REMOCAO'));

COMMENT ON COLUMN public.track_managers.role IS
  'GESTOR_PISTA, VISTORIADOR, VISUALIZADOR, OPERADOR_CADASTRO (compatibilidade) e PRESTADOR_REMOCAO (acesso exclusivo ao módulo Remoção).';

CREATE OR REPLACE FUNCTION public.auth_is_prestador_remocao()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.track_managers tm
    WHERE tm.user_id = auth.uid()
      AND tm.role = 'PRESTADOR_REMOCAO'
  );
$$;

REVOKE ALL ON FUNCTION public.auth_is_prestador_remocao() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.auth_is_prestador_remocao() TO authenticated;

CREATE TABLE IF NOT EXISTS public.remocao_emitentes (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  cnpj text NOT NULL DEFAULT '',
  razao_social text NOT NULL DEFAULT '',
  nome_fantasia text NOT NULL DEFAULT '',
  inscricao_municipal text NOT NULL DEFAULT '',
  municipio text NOT NULL DEFAULT '',
  uf text NOT NULL DEFAULT '',
  endereco text NOT NULL DEFAULT '',
  cep text NOT NULL DEFAULT '',
  email_fiscal text NOT NULL DEFAULT '',
  telefone text NOT NULL DEFAULT '',
  banco text NOT NULL DEFAULT '',
  agencia text NOT NULL DEFAULT '',
  conta text NOT NULL DEFAULT '',
  pix text NOT NULL DEFAULT '',
  serie_nfse text NOT NULL DEFAULT '1',
  serie_cupom text NOT NULL DEFAULT '1',
  proximo_numero_nfse integer NOT NULL DEFAULT 1,
  proximo_numero_cupom integer NOT NULL DEFAULT 1,
  ambiente text NOT NULL DEFAULT 'HOMOLOGACAO',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.remocao_credenciais (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  token_emissor text NOT NULL DEFAULT '',
  token_informado boolean NOT NULL DEFAULT false,
  certificado_obs text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

COMMENT ON TABLE public.remocao_credenciais IS
  'Credencial fiscal do prestador. A leitura é exclusiva do próprio prestador.';

CREATE TABLE IF NOT EXISTS public.remocao_servicos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  prestador_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  prestador_nome text NOT NULL DEFAULT '',
  data_servico date NOT NULL,
  placa text NOT NULL,
  marca_modelo text NOT NULL,
  contratante text NOT NULL,
  origem text NOT NULL,
  destino text NOT NULL,
  valor numeric(14, 2) NOT NULL,
  observacoes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'AGUARDANDO_ACEITE',
  aceite_em timestamptz,
  aceite_user_id uuid,
  aceite_nome text NOT NULL DEFAULT '',
  devolucao_motivo text NOT NULL DEFAULT '',
  devolvido_em timestamptz,
  documento_id uuid,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.remocao_documentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  prestador_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tipo text NOT NULL,
  numero text NOT NULL,
  serie text NOT NULL DEFAULT '1',
  emitente_cnpj text NOT NULL,
  emitente_razao text NOT NULL DEFAULT '',
  contratante text NOT NULL DEFAULT '',
  valor_total numeric(14, 2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'EMITIDO',
  servico_ids uuid[] NOT NULL DEFAULT '{}',
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  emitido_em timestamptz NOT NULL DEFAULT timezone('utc', now()),
  emitido_user_id uuid,
  emitido_nome text NOT NULL DEFAULT '',
  cancelado_em timestamptz,
  cancelado_user_id uuid,
  cancelado_nome text NOT NULL DEFAULT '',
  cancelamento_motivo text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'remocao_servicos_status_check') THEN
    ALTER TABLE public.remocao_servicos
      ADD CONSTRAINT remocao_servicos_status_check
      CHECK (status IN (
        'AGUARDANDO_ACEITE',
        'DEVOLVIDO_CORRECAO',
        'APROVADO_AGUARDANDO_FISCAL',
        'DOCUMENTO_EMITIDO',
        'DOCUMENTO_CANCELADO'
      ));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'remocao_servicos_valor_check') THEN
    ALTER TABLE public.remocao_servicos
      ADD CONSTRAINT remocao_servicos_valor_check CHECK (valor > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'remocao_documentos_tipo_check') THEN
    ALTER TABLE public.remocao_documentos
      ADD CONSTRAINT remocao_documentos_tipo_check CHECK (tipo IN ('NFSE', 'CUPOM'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'remocao_documentos_status_check') THEN
    ALTER TABLE public.remocao_documentos
      ADD CONSTRAINT remocao_documentos_status_check CHECK (status IN ('EMITIDO', 'CANCELADO'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'remocao_emitentes_ambiente_check') THEN
    ALTER TABLE public.remocao_emitentes
      ADD CONSTRAINT remocao_emitentes_ambiente_check CHECK (ambiente IN ('HOMOLOGACAO', 'PRODUCAO'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS remocao_servicos_owner_data_idx
  ON public.remocao_servicos (owner_user_id, data_servico DESC);
CREATE INDEX IF NOT EXISTS remocao_servicos_prestador_idx
  ON public.remocao_servicos (prestador_user_id, data_servico DESC);
CREATE INDEX IF NOT EXISTS remocao_documentos_prestador_idx
  ON public.remocao_documentos (prestador_user_id, emitido_em DESC);

CREATE OR REPLACE FUNCTION public.remocao_before_servico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  actor uuid := auth.uid();
  is_owner boolean := actor = NEW.owner_user_id;
  is_prestador boolean := actor = NEW.prestador_user_id;
  dados_mudaram boolean := false;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT is_prestador OR NOT public.auth_is_prestador_remocao() THEN
      RAISE EXCEPTION 'Somente o prestador de remoção registra o serviço.';
    END IF;
    IF NEW.status IS DISTINCT FROM 'AGUARDANDO_ACEITE' THEN
      RAISE EXCEPTION 'Serviço novo entra aguardando aceite.';
    END IF;
    NEW.aceite_em := NULL;
    NEW.aceite_user_id := NULL;
    NEW.aceite_nome := '';
    NEW.documento_id := NULL;
    NEW.updated_at := timezone('utc', now());
    RETURN NEW;
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
     OR NEW.prestador_user_id IS DISTINCT FROM OLD.prestador_user_id
     OR NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Prestador e conta principal não podem ser alterados.';
  END IF;

  dados_mudaram :=
    NEW.data_servico IS DISTINCT FROM OLD.data_servico OR
    NEW.placa IS DISTINCT FROM OLD.placa OR
    NEW.marca_modelo IS DISTINCT FROM OLD.marca_modelo OR
    NEW.contratante IS DISTINCT FROM OLD.contratante OR
    NEW.origem IS DISTINCT FROM OLD.origem OR
    NEW.destino IS DISTINCT FROM OLD.destino OR
    NEW.valor IS DISTINCT FROM OLD.valor OR
    NEW.observacoes IS DISTINCT FROM OLD.observacoes OR
    NEW.prestador_nome IS DISTINCT FROM OLD.prestador_nome;

  IF dados_mudaram AND NOT (
    is_prestador AND OLD.status IN ('AGUARDANDO_ACEITE', 'DEVOLVIDO_CORRECAO')
  ) THEN
    RAISE EXCEPTION 'Este registro está bloqueado para edição.';
  END IF;

  IF is_prestador AND NOT is_owner THEN
    IF OLD.status IN ('AGUARDANDO_ACEITE', 'DEVOLVIDO_CORRECAO') THEN
      IF NOT (NEW.status IN ('AGUARDANDO_ACEITE', 'DEVOLVIDO_CORRECAO')) THEN
        RAISE EXCEPTION 'O prestador não aprova o próprio serviço.';
      END IF;
      IF OLD.status = 'AGUARDANDO_ACEITE' AND NEW.status = 'DEVOLVIDO_CORRECAO' THEN
        RAISE EXCEPTION 'Somente o usuário principal devolve o registro.';
      END IF;
      NEW.aceite_em := OLD.aceite_em;
      NEW.aceite_user_id := OLD.aceite_user_id;
      NEW.aceite_nome := OLD.aceite_nome;
      NEW.documento_id := OLD.documento_id;
    ELSIF OLD.status = 'APROVADO_AGUARDANDO_FISCAL' AND NEW.status = 'DOCUMENTO_EMITIDO' THEN
      NULL;
    ELSIF OLD.status = 'DOCUMENTO_EMITIDO' AND NEW.status = 'DOCUMENTO_CANCELADO' THEN
      NULL;
    ELSIF OLD.status = 'DOCUMENTO_CANCELADO' AND NEW.status = 'DOCUMENTO_EMITIDO' THEN
      NULL;
    ELSIF OLD.status = NEW.status THEN
      RAISE EXCEPTION 'O prestador não pode alterar este serviço neste status.';
    ELSE
      RAISE EXCEPTION 'O prestador não pode alterar este serviço neste status.';
    END IF;
  ELSIF is_owner THEN
    IF OLD.status = 'AGUARDANDO_ACEITE' AND NEW.status = 'APROVADO_AGUARDANDO_FISCAL' THEN
      IF NEW.aceite_em IS NULL OR NEW.aceite_user_id IS NULL THEN
        RAISE EXCEPTION 'O aceite precisa de data, hora e usuário.';
      END IF;
    ELSIF OLD.status = 'AGUARDANDO_ACEITE' AND NEW.status = 'DEVOLVIDO_CORRECAO' THEN
      NULL;
    ELSIF OLD.status IN ('APROVADO_AGUARDANDO_FISCAL', 'DOCUMENTO_CANCELADO')
      AND NEW.status = 'DEVOLVIDO_CORRECAO' THEN
      IF OLD.documento_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.remocao_documentos d
        WHERE d.id = OLD.documento_id AND d.status = 'EMITIDO'
      ) THEN
        RAISE EXCEPTION 'Há documento fiscal emitido. Cancele o documento antes de reabrir.';
      END IF;
    ELSIF OLD.status = 'APROVADO_AGUARDANDO_FISCAL' AND NEW.status = 'DOCUMENTO_EMITIDO' THEN
      NULL;
    ELSIF OLD.status = 'DOCUMENTO_EMITIDO' AND NEW.status = 'DOCUMENTO_CANCELADO' THEN
      NULL;
    ELSIF OLD.status = 'DOCUMENTO_CANCELADO' AND NEW.status = 'DOCUMENTO_EMITIDO' THEN
      NULL;
    ELSIF OLD.status = NEW.status AND NOT dados_mudaram THEN
      NULL;
    ELSE
      RAISE EXCEPTION 'Transição de status não permitida.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Sem permissão neste serviço de remoção.';
  END IF;

  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS remocao_before_servico_trg ON public.remocao_servicos;
CREATE TRIGGER remocao_before_servico_trg
  BEFORE INSERT OR UPDATE ON public.remocao_servicos
  FOR EACH ROW EXECUTE PROCEDURE public.remocao_before_servico();

CREATE OR REPLACE FUNCTION public.remocao_before_documento()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cnpj_digits text := regexp_replace(coalesce(NEW.emitente_cnpj, ''), '\D', '', 'g');
  emitente_cnpj text;
BEGIN
  IF cnpj_digits IN ('57936119000198', '17402374000136') THEN
    RAISE EXCEPTION 'Documento fiscal da remoção não pode ser emitido pelo CNPJ da empresa.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT regexp_replace(coalesce(e.cnpj, ''), '\D', '', 'g')
      INTO emitente_cnpj
    FROM public.remocao_emitentes e
    WHERE e.user_id = NEW.prestador_user_id;
    IF emitente_cnpj IS NULL OR emitente_cnpj = '' OR emitente_cnpj IS DISTINCT FROM cnpj_digits THEN
      RAISE EXCEPTION 'O documento precisa do CNPJ cadastrado para este prestador.';
    END IF;
    IF NEW.status IS DISTINCT FROM 'EMITIDO' THEN
      RAISE EXCEPTION 'Documento novo entra emitido.';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
     OR NEW.prestador_user_id IS DISTINCT FROM OLD.prestador_user_id
     OR NEW.emitente_cnpj IS DISTINCT FROM OLD.emitente_cnpj
     OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
     OR NEW.numero IS DISTINCT FROM OLD.numero
     OR NEW.tipo IS DISTINCT FROM OLD.tipo THEN
    RAISE EXCEPTION 'O documento emitido não pode ser reescrito. Cancele e emita outro, se o procedimento fiscal permitir.';
  END IF;

  IF OLD.status = 'EMITIDO' AND NEW.status = 'CANCELADO' THEN
    IF length(trim(coalesce(NEW.cancelamento_motivo, ''))) < 3 THEN
      RAISE EXCEPTION 'Informe o motivo do cancelamento fiscal.';
    END IF;
    IF NEW.cancelado_em IS NULL THEN
      NEW.cancelado_em := timezone('utc', now());
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Alteração fiscal não permitida.';
END;
$$;

DROP TRIGGER IF EXISTS remocao_before_documento_trg ON public.remocao_documentos;
CREATE TRIGGER remocao_before_documento_trg
  BEFORE INSERT OR UPDATE ON public.remocao_documentos
  FOR EACH ROW EXECUTE PROCEDURE public.remocao_before_documento();

ALTER TABLE public.remocao_emitentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remocao_credenciais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remocao_servicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.remocao_documentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS remocao_emitentes_select ON public.remocao_emitentes;
CREATE POLICY remocao_emitentes_select ON public.remocao_emitentes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR owner_user_id = auth.uid());

DROP POLICY IF EXISTS remocao_emitentes_write ON public.remocao_emitentes;
CREATE POLICY remocao_emitentes_write ON public.remocao_emitentes
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.auth_is_prestador_remocao() AND public.patio_data_owner_match(owner_user_id));

DROP POLICY IF EXISTS remocao_emitentes_update ON public.remocao_emitentes;
CREATE POLICY remocao_emitentes_update ON public.remocao_emitentes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.auth_is_prestador_remocao())
  WITH CHECK (user_id = auth.uid() AND public.auth_is_prestador_remocao());

DROP POLICY IF EXISTS remocao_credenciais_all ON public.remocao_credenciais;
CREATE POLICY remocao_credenciais_all ON public.remocao_credenciais
  FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.auth_is_prestador_remocao())
  WITH CHECK (user_id = auth.uid() AND public.auth_is_prestador_remocao());

DROP POLICY IF EXISTS remocao_servicos_select ON public.remocao_servicos;
CREATE POLICY remocao_servicos_select ON public.remocao_servicos
  FOR SELECT TO authenticated
  USING (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS remocao_servicos_insert ON public.remocao_servicos;
CREATE POLICY remocao_servicos_insert ON public.remocao_servicos
  FOR INSERT TO authenticated
  WITH CHECK (
    prestador_user_id = auth.uid()
    AND public.auth_is_prestador_remocao()
    AND public.patio_data_owner_match(owner_user_id)
  );

DROP POLICY IF EXISTS remocao_servicos_update ON public.remocao_servicos;
CREATE POLICY remocao_servicos_update ON public.remocao_servicos
  FOR UPDATE TO authenticated
  USING (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR (NOT public.auth_is_prestador_remocao() AND owner_user_id = auth.uid())
  )
  WITH CHECK (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR (NOT public.auth_is_prestador_remocao() AND owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS remocao_documentos_select ON public.remocao_documentos;
CREATE POLICY remocao_documentos_select ON public.remocao_documentos
  FOR SELECT TO authenticated
  USING (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS remocao_documentos_insert ON public.remocao_documentos;
CREATE POLICY remocao_documentos_insert ON public.remocao_documentos
  FOR INSERT TO authenticated
  WITH CHECK (
    public.patio_data_owner_match(owner_user_id)
    AND (
      (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
      OR (NOT public.auth_is_prestador_remocao() AND owner_user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS remocao_documentos_update ON public.remocao_documentos;
CREATE POLICY remocao_documentos_update ON public.remocao_documentos
  FOR UPDATE TO authenticated
  USING (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR (NOT public.auth_is_prestador_remocao() AND owner_user_id = auth.uid())
  )
  WITH CHECK (
    (public.auth_is_prestador_remocao() AND prestador_user_id = auth.uid())
    OR (NOT public.auth_is_prestador_remocao() AND owner_user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.remocao_alocar_numero(p_prestador uuid, p_tipo text)
RETURNS TABLE (numero integer, serie text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  emitente public.remocao_emitentes%ROWTYPE;
  n integer;
  s text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão ausente.';
  END IF;
  SELECT * INTO emitente
  FROM public.remocao_emitentes
  WHERE user_id = p_prestador
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cadastre o CNPJ do prestador antes de emitir.';
  END IF;
  IF auth.uid() IS DISTINCT FROM p_prestador AND auth.uid() IS DISTINCT FROM emitente.owner_user_id THEN
    RAISE EXCEPTION 'Sem permissão para numerar o documento deste prestador.';
  END IF;
  IF upper(coalesce(p_tipo, '')) = 'CUPOM' THEN
    n := emitente.proximo_numero_cupom;
    s := coalesce(nullif(emitente.serie_cupom, ''), '1');
    UPDATE public.remocao_emitentes
      SET proximo_numero_cupom = n + 1, updated_at = timezone('utc', now())
      WHERE user_id = p_prestador;
  ELSE
    n := emitente.proximo_numero_nfse;
    s := coalesce(nullif(emitente.serie_nfse, ''), '1');
    UPDATE public.remocao_emitentes
      SET proximo_numero_nfse = n + 1, updated_at = timezone('utc', now())
      WHERE user_id = p_prestador;
  END IF;
  numero := n;
  serie := s;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.remocao_alocar_numero(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remocao_alocar_numero(uuid, text) TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.remocao_emitentes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.remocao_credenciais TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.remocao_servicos TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.remocao_documentos TO authenticated;

CREATE TABLE IF NOT EXISTS public.remocao_pagamentos (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  favorecido text NOT NULL DEFAULT '',
  documento_rotulo text NOT NULL DEFAULT 'CNPJ',
  documento text NOT NULL DEFAULT '',
  banco text NOT NULL DEFAULT '',
  agencia text NOT NULL DEFAULT '',
  conta text NOT NULL DEFAULT '',
  pix_rotulo text NOT NULL DEFAULT 'PIX (CPF)',
  pix text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

COMMENT ON TABLE public.remocao_pagamentos IS
  'Dados para pagamento da descrição do serviço de remoção. Cada linha pertence a um prestador.';

ALTER TABLE public.remocao_pagamentos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS remocao_pagamentos_select ON public.remocao_pagamentos;
CREATE POLICY remocao_pagamentos_select ON public.remocao_pagamentos
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR owner_user_id = auth.uid());

DROP POLICY IF EXISTS remocao_pagamentos_insert ON public.remocao_pagamentos;
CREATE POLICY remocao_pagamentos_insert ON public.remocao_pagamentos
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      user_id = auth.uid()
      AND public.auth_is_prestador_remocao()
      AND public.patio_data_owner_match(owner_user_id)
    )
    OR owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS remocao_pagamentos_update ON public.remocao_pagamentos;
CREATE POLICY remocao_pagamentos_update ON public.remocao_pagamentos
  FOR UPDATE TO authenticated
  USING (
    (user_id = auth.uid() AND public.auth_is_prestador_remocao())
    OR owner_user_id = auth.uid()
  )
  WITH CHECK (
    (user_id = auth.uid() AND public.auth_is_prestador_remocao())
    OR owner_user_id = auth.uid()
  );

GRANT SELECT, INSERT, UPDATE ON public.remocao_pagamentos TO authenticated;

-- O prestador não lê nem grava o restante do sistema.
CREATE OR REPLACE FUNCTION public._ampli_prestador_lock_table(p_table regclass, p_select boolean)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  t text := p_table::text;
  pol text;
BEGIN
  IF p_table IS NULL THEN
    RETURN;
  END IF;
  pol := replace(split_part(t, '.', 2), '"', '') || '_prestador_remocao_no_';
  EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol || 'insert', t);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol || 'update', t);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol || 'delete', t);
  EXECUTE format(
    'CREATE POLICY %I ON %s AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.auth_is_prestador_remocao())',
    pol || 'insert', t
  );
  EXECUTE format(
    'CREATE POLICY %I ON %s AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.auth_is_prestador_remocao()) WITH CHECK (NOT public.auth_is_prestador_remocao())',
    pol || 'update', t
  );
  EXECUTE format(
    'CREATE POLICY %I ON %s AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.auth_is_prestador_remocao())',
    pol || 'delete', t
  );
  IF p_select THEN
    EXECUTE format('DROP POLICY IF EXISTS %I ON %s', pol || 'select', t);
    EXECUTE format(
      'CREATE POLICY %I ON %s AS RESTRICTIVE FOR SELECT TO authenticated USING (NOT public.auth_is_prestador_remocao())',
      pol || 'select', t
    );
  END IF;
END;
$$;

DO $$
DECLARE
  rel text;
BEGIN
  FOREACH rel IN ARRAY ARRAY[
    'public.vehicles',
    'public.partners',
    'public.partner_managers',
    'public.advocacy_offices',
    'public.advocacy_office_managers',
    'public.advocacy_office_link_history',
    'public.vehicle_entry_inspections',
    'public.vehicle_entry_inspection_items',
    'public.vehicle_entry_inspection_damages',
    'public.vehicle_entry_inspection_photos',
    'public.receivables',
    'public.payables',
    'public.cash_movements',
    'public.cobrancas',
    'public.cobranca_itens',
    'public.patio_cycle_closures',
    'public.finance_contacts',
    'public.accounts_receivable',
    'public.daily_charges',
    'public.payments',
    'public.revenue',
    'public.revenue_deductions',
    'public.settings',
    'public.monthly_closures'
  ]
  LOOP
    IF to_regclass(rel) IS NOT NULL THEN
      PERFORM public._ampli_prestador_lock_table(rel::regclass, true);
    END IF;
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public._ampli_prestador_lock_table(regclass, boolean);

NOTIFY pgrst, 'reload schema';
