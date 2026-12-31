-- Impede que a mesma operação financeira seja gravada duas vezes.
-- Não apaga lançamentos. Cópias já corrigidas permanecem canceladas ou estornadas.

alter table public.cash_movements add column if not exists origem_chave text;
alter table public.cash_movements add column if not exists dia_operacao date;

update public.cash_movements
set dia_operacao = (data_movimento at time zone 'America/Sao_Paulo')::date
where dia_operacao is null
  and data_movimento is not null;

update public.cash_movements c
set origem_chave = h.detalhe->>'chave'
from public.finance_historico h
where c.origem_chave is null
  and h.detalhe->>'movimento_id' = c.id::text
  and coalesce(h.detalhe->>'chave', '') <> '';

create or replace function public.cash_movements_preparar_origem()
returns trigger
language plpgsql
as $$
begin
  if new.data_movimento is null then
    new.data_movimento := now();
  end if;
  new.dia_operacao := (new.data_movimento at time zone 'America/Sao_Paulo')::date;
  if new.origem_chave is not null and btrim(new.origem_chave) = '' then
    new.origem_chave := null;
  end if;
  return new;
end;
$$;

drop trigger if exists cash_movements_preparar_origem on public.cash_movements;
create trigger cash_movements_preparar_origem
before insert or update of data_movimento, origem_chave
on public.cash_movements
for each row
execute function public.cash_movements_preparar_origem();

create unique index if not exists payables_recorrente_competencia_uidx
on public.payables (
  user_id,
  lower(btrim(regexp_replace(coalesce(descricao, ''), '\[\[finmeta:.*?\]\]\s*', '', 'g'))),
  valor,
  data_vencimento
)
where tipo = 'RECORRENTE'::public.expense_type
  and coalesce(cancelado, false) = false
  and data_vencimento is not null;

create unique index if not exists receivables_veiculo_periodo_valor_uidx
on public.receivables (user_id, vehicle_id, period_start, period_end, valor)
where vehicle_id is not null
  and period_start is not null
  and period_end is not null
  and coalesce(cancelado, false) = false;

create unique index if not exists cash_movements_origem_chave_uidx
on public.cash_movements (user_id, origem_chave)
where origem_chave is not null;

create unique index if not exists cash_movements_ativo_operacao_uidx
on public.cash_movements (conta_id, tipo_conta, valor, dia_operacao)
where conta_id is not null
  and aprovado_caixa is true
  and coalesce(excluir_do_saldo, false) = false
  and coalesce(estornado, false) = false
  and dia_operacao is not null;

create unique index if not exists cash_movements_pendente_operacao_uidx
on public.cash_movements (conta_id, tipo_conta, valor, dia_operacao)
where conta_id is not null
  and coalesce(estornado, false) = false
  and (aprovado_caixa is not true or coalesce(excluir_do_saldo, false) = true)
  and dia_operacao is not null;

create unique index if not exists finance_historico_chave_uidx
on public.finance_historico (user_id, (detalhe->>'chave'))
where coalesce(detalhe->>'chave', '') <> '';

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
  dia date;
begin
  if p_user_id is null or p_receivable_id is null or coalesce(p_valor, 0) <= 0 then
    raise exception 'Recebimento inválido.';
  end if;

  dia := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);

  if p_chave is not null and length(p_chave) > 0 then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id and origem_chave = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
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

  if p_chave is not null and length(p_chave) > 0 then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id and origem_chave = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
  end if;

  select id into mov_id
  from public.cash_movements
  where user_id = p_user_id
    and conta_id = rec.id
    and tipo_conta::text in ('RECEBER', 'ENTRADA')
    and valor = round(p_valor, 2)
    and coalesce(dia_operacao, (data_movimento at time zone 'America/Sao_Paulo')::date) = dia
    and aprovado_caixa is true
    and coalesce(excluir_do_saldo, false) = false
    and coalesce(estornado, false) = false
  order by created_at, id
  limit 1;
  if mov_id is not null then
    return mov_id;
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
    'data_pagamento', dia::text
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
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, estornado, conciliado, origem_chave
  ) values (
    p_user_id, 'RECEBER', rec.id, round(p_valor, 2), desc_mov,
    (dia::timestamp + interval '12 hours'),
    true, false, p_conta_financeira_id, false, false, nullif(p_chave, '')
  ) returning id into mov_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (
    p_user_id, 'receivable', rec.id, 'recebimento',
    jsonb_build_object('chave', p_chave, 'valor', round(p_valor, 2), 'movimento_id', mov_id, 'conta_financeira_id', p_conta_financeira_id)
  );

  return mov_id;
exception
  when unique_violation then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id
      and (
        (p_chave is not null and origem_chave = p_chave)
        or (
          conta_id = p_receivable_id
          and valor = round(p_valor, 2)
          and coalesce(dia_operacao, (data_movimento at time zone 'America/Sao_Paulo')::date) = dia
          and coalesce(estornado, false) = false
        )
      )
    order by created_at, id
    limit 1;
    if mov_id is null then
      raise;
    end if;
    return mov_id;
end;
$$;

create or replace function public.finance_registrar_pagamento(
  p_user_id uuid,
  p_payable_id uuid,
  p_valor numeric,
  p_data date,
  p_conta_financeira_id uuid,
  p_chave text,
  p_descricao text default null
) returns uuid
language plpgsql
as $$
declare
  pag public.payables%rowtype;
  pago numeric(14,2);
  saldo numeric(14,2);
  novo numeric(14,2);
  mov_id uuid;
  desc_mov text;
  dia date;
begin
  if p_user_id is null or p_payable_id is null or coalesce(p_valor, 0) <= 0 then
    raise exception 'Pagamento inválido.';
  end if;

  dia := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);

  if p_chave is not null and length(p_chave) > 0 then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id and origem_chave = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
    select (detalhe->>'movimento_id')::uuid into mov_id
    from public.finance_historico
    where user_id = p_user_id and detalhe->>'chave' = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
  end if;

  select * into pag from public.payables where id = p_payable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Despesa não encontrada.';
  end if;
  if coalesce(pag.cancelado, false) then
    raise exception 'Despesa cancelada.';
  end if;

  if p_chave is not null and length(p_chave) > 0 then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id and origem_chave = p_chave
    limit 1;
    if mov_id is not null then
      return mov_id;
    end if;
  end if;

  select id into mov_id
  from public.cash_movements
  where user_id = p_user_id
    and conta_id = pag.id
    and tipo_conta::text in ('PAGAR', 'SAIDA', 'SAÍDA')
    and valor = round(p_valor, 2)
    and coalesce(dia_operacao, (data_movimento at time zone 'America/Sao_Paulo')::date) = dia
    and aprovado_caixa is true
    and coalesce(excluir_do_saldo, false) = false
    and coalesce(estornado, false) = false
  order by created_at, id
  limit 1;
  if mov_id is not null then
    return mov_id;
  end if;

  pago := coalesce(pag.valor_pago, 0);
  if upper(coalesce(pag.status::text, '')) = 'PAGO' and pago <= 0 then
    raise exception 'Esta despesa já está paga.';
  end if;
  saldo := greatest(0, round(coalesce(pag.valor, 0) - pago, 2));
  if round(p_valor, 2) > saldo + 0.009 then
    raise exception 'O valor pago passa do saldo em aberto.';
  end if;
  novo := round(pago + p_valor, 2);

  update public.payables
  set
    valor_pago = novo,
    status = case when novo + 0.009 >= coalesce(pag.valor, 0) then 'PAGO'::public.payment_status else 'EM_ABERTO'::public.payment_status end,
    updated_at = now()
  where id = pag.id;

  desc_mov := '[[finmeta:' || jsonb_build_object('aprovado_caixa', true, 'excluir_do_saldo', false, 'chave', coalesce(p_chave, ''))::text || ']]'
    || coalesce(nullif(p_descricao, ''), pag.descricao, 'Pagamento');

  insert into public.cash_movements (
    user_id, tipo_conta, conta_id, valor, descricao, data_movimento,
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, estornado, conciliado, origem_chave
  ) values (
    p_user_id, 'PAGAR', pag.id, round(p_valor, 2), desc_mov,
    (dia::timestamp + interval '12 hours'),
    true, false, p_conta_financeira_id, false, false, nullif(p_chave, '')
  ) returning id into mov_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (
    p_user_id, 'payable', pag.id, 'pagamento',
    jsonb_build_object('chave', p_chave, 'valor', round(p_valor, 2), 'movimento_id', mov_id, 'conta_financeira_id', p_conta_financeira_id)
  );

  return mov_id;
exception
  when unique_violation then
    select id into mov_id
    from public.cash_movements
    where user_id = p_user_id
      and (
        (p_chave is not null and origem_chave = p_chave)
        or (
          conta_id = p_payable_id
          and valor = round(p_valor, 2)
          and coalesce(dia_operacao, (data_movimento at time zone 'America/Sao_Paulo')::date) = dia
          and coalesce(estornado, false) = false
        )
      )
    order by created_at, id
    limit 1;
    if mov_id is null then
      raise;
    end if;
    return mov_id;
end;
$$;

grant execute on function public.finance_registrar_recebimento(uuid, uuid, numeric, date, uuid, text, text) to anon, authenticated;
grant execute on function public.finance_registrar_pagamento(uuid, uuid, numeric, date, uuid, text, text) to anon, authenticated;
