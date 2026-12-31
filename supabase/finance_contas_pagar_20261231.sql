-- Contas a pagar: data do pagamento, periodicidade e série.
-- Não apaga lançamentos. Não altera valor, vencimento, status nem caixa.
-- data_pagamento só entra quando existe saída de caixa ativa, usando dia_operacao.

alter table public.payables add column if not exists data_pagamento date;
alter table public.payables add column if not exists recorrencia text;
alter table public.payables add column if not exists serie_recorrencia_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'payables_recorrencia_chk'
      and conrelid = 'public.payables'::regclass
  ) then
    alter table public.payables
      add constraint payables_recorrencia_chk
      check (
        recorrencia is null
        or recorrencia in ('semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual')
      );
  end if;
end $$;

alter table public.payables disable trigger trg_payables_updated_at;

update public.payables p
set data_pagamento = c.dia_operacao
from (
  select conta_id, min(dia_operacao) as dia_operacao
  from public.cash_movements
  where tipo_conta::text in ('PAGAR', 'SAIDA', 'SAÍDA')
    and coalesce(estornado, false) = false
    and coalesce(excluir_do_saldo, false) = false
    and conta_id is not null
    and dia_operacao is not null
  group by conta_id
) c
where p.id = c.conta_id
  and p.status = 'PAGO'::public.payment_status
  and coalesce(p.cancelado, false) = false
  and p.data_pagamento is null;

update public.payables
set recorrencia = 'mensal'
where tipo = 'RECORRENTE'::public.expense_type
  and recorrencia is null
  and descricao like '%"recorrencia":"mensal"%';

with grupos as (
  select
    user_id,
    lower(btrim(regexp_replace(coalesce(descricao, ''), '\[\[finmeta:.*?\]\]\s*', '', 'g'))) as desc_limpa,
    lower(btrim(coalesce(fornecedor, ''))) as forn,
    valor,
    substring(data_vencimento::text from 9 for 2) as dia,
    gen_random_uuid() as serie
  from public.payables
  where tipo = 'RECORRENTE'::public.expense_type
  group by 1, 2, 3, 4, 5
)
update public.payables p
set serie_recorrencia_id = g.serie
from grupos g
where p.tipo = 'RECORRENTE'::public.expense_type
  and p.serie_recorrencia_id is null
  and p.user_id = g.user_id
  and lower(btrim(regexp_replace(coalesce(p.descricao, ''), '\[\[finmeta:.*?\]\]\s*', '', 'g'))) = g.desc_limpa
  and lower(btrim(coalesce(p.fornecedor, ''))) = g.forn
  and p.valor = g.valor
  and substring(p.data_vencimento::text from 9 for 2) = g.dia;

alter table public.payables enable trigger trg_payables_updated_at;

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
    data_pagamento = dia,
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
    jsonb_build_object('chave', p_chave, 'valor', round(p_valor, 2), 'movimento_id', mov_id, 'conta_financeira_id', p_conta_financeira_id, 'data_pagamento', dia)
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

grant execute on function public.finance_registrar_pagamento(uuid, uuid, numeric, date, uuid, text, text) to anon, authenticated;
