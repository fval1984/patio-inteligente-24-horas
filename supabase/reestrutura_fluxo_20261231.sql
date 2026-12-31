-- Fluxo obrigatório: Pátio → Aguardando faturamento → Contas a receber → Caixa.
-- Backup antes de qualquer correção. Não apaga pagamentos nem históricos.

create table if not exists public.finance_backup_20261231_receivables as
select * from public.receivables;

create table if not exists public.finance_backup_20261231_cash as
select * from public.cash_movements;

create table if not exists public.finance_backup_20261231_vehicles as
select * from public.vehicles;

create table if not exists public.finance_backup_20261231_payables as
select * from public.payables;

create table if not exists public.finance_backup_20261231_historico as
select * from public.finance_historico;

alter table public.finance_backup_20261231_receivables enable row level security;
alter table public.finance_backup_20261231_cash enable row level security;
alter table public.finance_backup_20261231_vehicles enable row level security;
alter table public.finance_backup_20261231_payables enable row level security;
alter table public.finance_backup_20261231_historico enable row level security;

-- Saídas faturadas no mesmo instante da retirada voltam para Aguardando faturamento.
-- Cobranças faturadas depois, sem caixa, permanecem em Contas a receber.
update public.receivables r
set
  financeiro_aprovado_contas_receber = false,
  faturado_em = null,
  contas_receber_em = null,
  updated_at = now()
where r.status = 'EM_ABERTO'
  and coalesce(r.cancelado, false) = false
  and r.vehicle_id is not null
  and coalesce(r.valor_recebido, 0) <= 0
  and r.financeiro_aprovado_contas_receber = true
  and r.faturado_em is not null
  and r.period_end is not null
  and abs(extract(epoch from (r.faturado_em - r.period_end))) <= 600
  and not exists (
    select 1
    from public.cash_movements c
    where c.conta_id = r.id
      and coalesce(c.estornado, false) = false
      and c.estorno_de is null
      and coalesce(c.excluir_do_saldo, false) = false
  );

insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
select r.user_id, 'receivable', r.id, 'retorno_aguardando_faturamento',
  jsonb_build_object('motivo', 'faturamento automatico na saida', 'valor', r.valor)
from public.receivables r
where r.status = 'EM_ABERTO'
  and r.vehicle_id is not null
  and r.financeiro_aprovado_contas_receber = false
  and r.faturado_em is null
  and r.updated_at >= now() - interval '5 minutes'
  and not exists (
    select 1 from public.finance_historico h
    where h.entidade_id = r.id and h.acao = 'retorno_aguardando_faturamento'
  );

create or replace function public.patio_faturar_cobranca(
  p_user_id uuid,
  p_receivable_id uuid,
  p_valor numeric,
  p_vencimento date,
  p_destinatario text,
  p_contato text,
  p_tipo text,
  p_rpp text
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  meta jsonb;
  nome text;
  tipo text;
begin
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe o valor final.';
  end if;
  if p_vencimento is null then
    raise exception 'Informe o vencimento.';
  end if;
  nome := nullif(trim(coalesce(p_destinatario, '')), '');
  if nome is null then
    raise exception 'Informe o destinatário da cobrança.';
  end if;
  tipo := upper(trim(coalesce(p_tipo, 'COBRANCA')));
  if tipo not in ('NF', 'COBRANCA') then
    tipo := 'COBRANCA';
  end if;

  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Registro não encontrado.';
  end if;
  if upper(coalesce(rec.status::text, '')) = 'PAGO' or coalesce(rec.valor_recebido, 0) > 0 then
    raise exception 'Esta cobrança já tem recebimento.';
  end if;
  if exists (
    select 1 from public.cash_movements
    where user_id = p_user_id and conta_id = rec.id
      and coalesce(estornado, false) = false and estorno_de is null
  ) then
    raise exception 'Esta cobrança já tem movimento de caixa.';
  end if;
  if rec.financeiro_aprovado_contas_receber is true and rec.faturado_em is not null then
    raise exception 'Esta cobrança já foi faturada.';
  end if;
  if rec.vehicle_id is not null and exists (
    select 1 from public.receivables o
    where o.user_id = p_user_id
      and o.vehicle_id = rec.vehicle_id
      and o.id <> rec.id
      and o.status = 'EM_ABERTO'
      and coalesce(o.cancelado, false) = false
      and o.financeiro_aprovado_contas_receber = true
  ) then
    raise exception 'Já existe conta a receber aberta para este veículo.';
  end if;

  meta := public.finance_meta_ler(rec.responsavel_pagamento);
  meta := meta || jsonb_build_object(
    'financeiro_aprovado_contas_receber', true,
    'valor_faturado', round(p_valor, 2),
    'vencimento', p_vencimento::text,
    'cobranca_destinatario_nome', nome,
    'cobranca_destinatario_contato', nullif(trim(coalesce(p_contato, '')), ''),
    'tipo_faturamento', tipo
  );

  update public.receivables
  set
    valor = round(p_valor, 2),
    previsao_pagamento = p_vencimento,
    status = 'EM_ABERTO',
    financeiro_aprovado_contas_receber = true,
    cobranca_destinatario_nome = nome,
    cobranca_destinatario_contato = nullif(trim(coalesce(p_contato, '')), ''),
    tipo_faturamento = tipo,
    cobranca_emitida = (tipo = 'COBRANCA'),
    faturado_em = now(),
    contas_receber_em = now(),
    responsavel_pagamento = public.finance_meta_gravar(coalesce(nullif(trim(p_rpp), ''), nome), meta),
    updated_at = now()
  where id = rec.id;

  if rec.vehicle_id is not null and nullif(trim(coalesce(p_rpp, '')), '') is not null then
    update public.vehicles
    set responsavel_financeiro_nome = trim(p_rpp), updated_at = now()
    where id = rec.vehicle_id and user_id = p_user_id;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (
    p_user_id, 'receivable', rec.id, 'faturar',
    jsonb_build_object('valor', round(p_valor, 2), 'vencimento', p_vencimento, 'destinatario', nome)
  );

  return rec.id;
end;
$$;

create or replace function public.patio_voltar_faturamento(
  p_user_id uuid,
  p_receivable_id uuid
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  meta jsonb;
begin
  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Cobrança não encontrada.';
  end if;
  if upper(coalesce(rec.status::text, '')) = 'PAGO' or coalesce(rec.valor_recebido, 0) > 0 then
    raise exception 'Há recebimento. Desfaça o pagamento no Caixa antes de voltar.';
  end if;
  if exists (
    select 1 from public.cash_movements
    where user_id = p_user_id and conta_id = rec.id
      and coalesce(estornado, false) = false and estorno_de is null
  ) then
    raise exception 'Há movimento de caixa. Desfaça o recebimento antes de voltar.';
  end if;

  meta := public.finance_meta_ler(rec.responsavel_pagamento);
  meta := meta || jsonb_build_object('financeiro_aprovado_contas_receber', false);

  update public.receivables
  set
    financeiro_aprovado_contas_receber = false,
    faturado_em = null,
    contas_receber_em = null,
    responsavel_pagamento = public.finance_meta_gravar(rec.responsavel_pagamento, meta),
    updated_at = now()
  where id = rec.id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'receivable', rec.id, 'voltar_aguardando_faturamento', jsonb_build_object('valor', rec.valor));

  return rec.id;
end;
$$;

create or replace function public.finance_registrar_recebimento(
  p_user_id uuid,
  p_receivable_id uuid,
  p_valor numeric,
  p_data date,
  p_conta_financeira_id uuid,
  p_chave text,
  p_descricao text default null
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  meta jsonb;
  faturado numeric(14,2);
  desconto numeric(14,2);
  recebido numeric(14,2);
  novo numeric(14,2);
  saldo numeric(14,2);
  mov_id uuid;
  desc_mov text;
begin
  if p_user_id is null or p_receivable_id is null or coalesce(p_valor, 0) <= 0 then
    raise exception 'Recebimento inválido.';
  end if;
  if p_chave is not null and length(p_chave) > 0 then
    select (detalhe->>'movimento_id')::uuid into mov_id
    from public.finance_historico
    where user_id = p_user_id and detalhe->>'chave' = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
  end if;

  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Cobrança não encontrada.';
  end if;
  if coalesce(rec.cancelado, false) then
    raise exception 'Cobrança cancelada.';
  end if;
  if rec.vehicle_id is not null and coalesce(rec.financeiro_aprovado_contas_receber, false) = false then
    raise exception 'Confirme o faturamento antes de receber.';
  end if;

  meta := public.finance_meta_ler(rec.responsavel_pagamento);
  faturado := coalesce(nullif(meta->>'valor_faturado', '')::numeric, rec.valor, 0);
  desconto := coalesce(nullif(meta->>'valor_desconto', '')::numeric, 0);
  recebido := greatest(coalesce(rec.valor_recebido, 0), coalesce(nullif(meta->>'valor_recebido', '')::numeric, 0));
  if upper(coalesce(rec.status::text, '')) = 'PAGO' and recebido <= 0 then
    recebido := faturado;
  end if;
  saldo := greatest(0, round(faturado - desconto - recebido, 2));
  if round(p_valor, 2) > saldo + 0.009 then
    raise exception 'O valor recebido passa do saldo em aberto.';
  end if;
  novo := round(recebido + p_valor, 2);
  meta := meta || jsonb_build_object(
    'valor_faturado', faturado,
    'valor_desconto', desconto,
    'valor_recebido', novo,
    'data_pagamento', p_data::text
  );

  update public.receivables
  set
    valor_recebido = novo,
    status = case when novo + desconto + 0.009 >= faturado then 'PAGO'::public.payment_status else 'EM_ABERTO'::public.payment_status end,
    responsavel_pagamento = public.finance_meta_gravar(rec.responsavel_pagamento, meta),
    updated_at = now()
  where id = rec.id;

  desc_mov := '[[finmeta:' || jsonb_build_object('aprovado_caixa', true, 'excluir_do_saldo', false, 'chave', coalesce(p_chave, ''))::text || ']]'
    || coalesce(nullif(p_descricao, ''), 'Recebimento');

  insert into public.cash_movements (
    user_id, tipo_conta, conta_id, valor, descricao, data_movimento,
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, estornado, conciliado
  ) values (
    p_user_id, 'RECEBER', rec.id, round(p_valor, 2), desc_mov,
    (coalesce(p_data, current_date)::timestamp + interval '12 hours'),
    true, false, p_conta_financeira_id, false, false
  ) returning id into mov_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (
    p_user_id, 'receivable', rec.id, 'recebimento',
    jsonb_build_object('chave', p_chave, 'valor', round(p_valor, 2), 'movimento_id', mov_id, 'conta_financeira_id', p_conta_financeira_id)
  );

  return mov_id;
end;
$$;

grant execute on function public.patio_faturar_cobranca(uuid, uuid, numeric, date, text, text, text, text) to authenticated;
grant execute on function public.patio_voltar_faturamento(uuid, uuid) to authenticated;
grant execute on function public.finance_registrar_recebimento(uuid, uuid, numeric, date, uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
