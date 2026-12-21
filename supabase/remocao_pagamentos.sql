-- Dados para pagamento do prestador de remoção.
-- Idempotente. Não altera veículos, caixa, cobranças nem documentos já emitidos.
-- Cada prestador tem o próprio cadastro. Os dados de um prestador não valem para outro.
-- Executar no Supabase → SQL Editor → Run.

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

-- Cadastro inicial somente do prestador de remoção identificado como Rostan.
-- Não preenche outros prestadores. Se o cadastro já existir, não sobrescreve.
INSERT INTO public.remocao_pagamentos (
  user_id,
  owner_user_id,
  favorecido,
  documento_rotulo,
  documento,
  banco,
  agencia,
  conta,
  pix_rotulo,
  pix
)
SELECT
  tm.user_id,
  tm.owner_user_id,
  'Rostan Alexsandro de Albuquerque',
  'CNPJ',
  '17.402.374/0001-36',
  'Banco do Brasil (001)',
  '5740-1',
  '44.928-8',
  'PIX (CPF)',
  '031.996.354-31'
FROM public.track_managers tm
JOIN auth.users u ON u.id = tm.user_id
WHERE tm.role = 'PRESTADOR_REMOCAO'
  AND (
    tm.email ILIKE '%rostan%'
    OR u.email ILIKE '%rostan%'
    OR coalesce(u.raw_user_meta_data::text, '') ILIKE '%rostan%'
  )
ON CONFLICT (user_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
