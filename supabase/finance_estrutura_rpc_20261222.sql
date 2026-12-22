-- Operações transacionais do Financeiro. Não apaga lançamentos.
-- Cada recebimento ou pagamento gera no máximo um movimento de caixa para a mesma chave.

create or replace function public.finance_meta_ler(p_raw text)
returns jsonb
language plpgsql
immutable
as $$
declare
  fim int;
begin
  if p_raw is null or left(p_raw, 10) <> '[[finmeta:' then
    return '{}'::jsonb;
  end if;
  fim := position(']]' in p_raw);
  if fim < 11 then
    return '{}'::jsonb;
  end if;
  begin
    return coalesce(substr(p_raw, 11, fim - 11)::jsonb, '{}'::jsonb);
  exception when others then
    return '{}'::jsonb;
  end;
end;
$$;

create or replace function public.finance_meta_texto(p_raw text)
returns text
language plpgsql
immutable
as $$
declare
  fim int;
begin
  if p_raw is null or left(p_raw, 10) <> '[[finmeta:' then
    return coalesce(p_raw, '');
  end if;
  fim := position(']]' in p_raw);
  if fim < 11 then
    return p_raw;
  end if;
  return substr(p_raw, fim + 2);
end;
$$;

create or replace function public.finance_meta_gravar(p_raw text, p_meta jsonb)
returns text
language sql
immutable
as $$
  select '[[finmeta:' || coalesce(p_meta, '{}'::jsonb)::text || ']]' || public.finance_meta_texto(p_raw);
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
begin
  if p_user_id is null or p_payable_id is null or coalesce(p_valor, 0) <= 0 then
    raise exception 'Pagamento inválido.';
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

  select * into pag from public.payables where id = p_payable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Despesa não encontrada.';
  end if;
  if coalesce(pag.cancelado, false) then
    raise exception 'Despesa cancelada.';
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
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, estornado, conciliado
  ) values (
    p_user_id, 'PAGAR', pag.id, round(p_valor, 2), desc_mov,
    (coalesce(p_data, current_date)::timestamp + interval '12 hours'),
    true, false, p_conta_financeira_id, false, false
  ) returning id into mov_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (
    p_user_id, 'payable', pag.id, 'pagamento',
    jsonb_build_object('chave', p_chave, 'valor', round(p_valor, 2), 'movimento_id', mov_id, 'conta_financeira_id', p_conta_financeira_id)
  );

  return mov_id;
end;
$$;

create or replace function public.finance_transferir(
  p_user_id uuid,
  p_origem uuid,
  p_destino uuid,
  p_valor numeric,
  p_data date,
  p_descricao text default null
) returns uuid
language plpgsql
as $$
declare
  transf uuid := gen_random_uuid();
  desc_mov text;
begin
  if p_user_id is null or p_origem is null or p_destino is null or p_origem = p_destino or coalesce(p_valor, 0) <= 0 then
    raise exception 'Transferência inválida.';
  end if;
  if not exists (select 1 from public.finance_contas where id = p_origem and user_id = p_user_id and ativa) then
    raise exception 'Conta de origem inválida.';
  end if;
  if not exists (select 1 from public.finance_contas where id = p_destino and user_id = p_user_id and ativa) then
    raise exception 'Conta de destino inválida.';
  end if;

  desc_mov := '[[finmeta:' || jsonb_build_object('aprovado_caixa', true, 'excluir_do_saldo', false, 'transferencia', true)::text || ']]'
    || coalesce(nullif(p_descricao, ''), 'Transferência entre contas');

  insert into public.cash_movements (
    user_id, tipo_conta, conta_id, valor, descricao, data_movimento,
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, transferencia_id, estornado, conciliado
  ) values
    (p_user_id, 'PAGAR', null, round(p_valor, 2), desc_mov, (coalesce(p_data, current_date)::timestamp + interval '12 hours'), true, false, p_origem, transf, false, false),
    (p_user_id, 'RECEBER', null, round(p_valor, 2), desc_mov, (coalesce(p_data, current_date)::timestamp + interval '12 hours'), true, false, p_destino, transf, false, false);

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'transferencia', transf, 'transferencia', jsonb_build_object('origem', p_origem, 'destino', p_destino, 'valor', round(p_valor, 2)));

  return transf;
end;
$$;

create or replace function public.finance_estornar(
  p_user_id uuid,
  p_movimento_id uuid,
  p_motivo text default null
) returns uuid
language plpgsql
as $$
declare
  mov public.cash_movements%rowtype;
  estorno_id uuid;
  rec public.receivables%rowtype;
  pag public.payables%rowtype;
  meta jsonb;
  recebido numeric(14,2);
  pago numeric(14,2);
  tipo_inv text;
begin
  select * into mov from public.cash_movements where id = p_movimento_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Movimento não encontrado.';
  end if;
  if coalesce(mov.estornado, false) or mov.estorno_de is not null then
    raise exception 'Este movimento já foi estornado ou é um estorno.';
  end if;
  if mov.transferencia_id is not null then
    if exists (
      select 1 from public.cash_movements
      where user_id = p_user_id and transferencia_id = mov.transferencia_id and (coalesce(estornado, false) or estorno_de is not null)
    ) then
      raise exception 'Esta transferência já foi estornada.';
    end if;
    for mov in
      select * from public.cash_movements
      where user_id = p_user_id and transferencia_id = mov.transferencia_id
      for update
    loop
      tipo_inv := case when upper(mov.tipo_conta::text) in ('RECEBER', 'ENTRADA') then 'PAGAR' else 'RECEBER' end;
      insert into public.cash_movements (
        user_id, tipo_conta, conta_id, valor, descricao, data_movimento,
        aprovado_caixa, excluir_do_saldo, conta_financeira_id, transferencia_id, estorno_de, estornado, conciliado
      ) values (
        p_user_id, tipo_inv::public.account_type, mov.conta_id, mov.valor,
        '[[finmeta:' || jsonb_build_object('aprovado_caixa', true, 'excluir_do_saldo', false, 'estorno', true, 'transferencia', true)::text || ']]Estorno de transferência',
        (current_date::timestamp + interval '12 hours'),
        true, false, mov.conta_financeira_id, mov.transferencia_id, mov.id, false, false
      ) returning id into estorno_id;
      update public.cash_movements set estornado = true where id = mov.id;
    end loop;
    insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
    values (p_user_id, 'transferencia', mov.transferencia_id, 'estorno', jsonb_build_object('motivo', p_motivo));
    return estorno_id;
  end if;

  tipo_inv := case when upper(mov.tipo_conta::text) in ('RECEBER', 'ENTRADA') then 'PAGAR' else 'RECEBER' end;

  insert into public.cash_movements (
    user_id, tipo_conta, conta_id, valor, descricao, data_movimento,
    aprovado_caixa, excluir_do_saldo, conta_financeira_id, estorno_de, estornado, conciliado
  ) values (
    p_user_id, tipo_inv::public.account_type, mov.conta_id, mov.valor,
    '[[finmeta:' || jsonb_build_object('aprovado_caixa', true, 'excluir_do_saldo', false, 'estorno', true)::text || ']]Estorno'
      || case when coalesce(p_motivo, '') = '' then '' else ' — ' || p_motivo end,
    (current_date::timestamp + interval '12 hours'),
    true, false, mov.conta_financeira_id, mov.id, false, false
  ) returning id into estorno_id;

  update public.cash_movements set estornado = true where id = mov.id;

  if mov.conta_id is not null and upper(mov.tipo_conta::text) in ('RECEBER', 'ENTRADA') then
    select * into rec from public.receivables where id = mov.conta_id and user_id = p_user_id for update;
    if found then
      meta := public.finance_meta_ler(rec.responsavel_pagamento);
      recebido := greatest(0, round(greatest(coalesce(rec.valor_recebido, 0), coalesce(nullif(meta->>'valor_recebido', '')::numeric, 0)) - mov.valor, 2));
      meta := meta || jsonb_build_object('valor_recebido', recebido);
      update public.receivables
      set valor_recebido = recebido,
          status = 'EM_ABERTO'::public.payment_status,
          responsavel_pagamento = public.finance_meta_gravar(rec.responsavel_pagamento, meta),
          updated_at = now()
      where id = rec.id;
    end if;
  elsif mov.conta_id is not null and upper(mov.tipo_conta::text) in ('PAGAR', 'SAIDA', 'SAÍDA') then
    select * into pag from public.payables where id = mov.conta_id and user_id = p_user_id for update;
    if found then
      pago := greatest(0, round(coalesce(pag.valor_pago, 0) - mov.valor, 2));
      update public.payables
      set valor_pago = pago,
          status = 'EM_ABERTO'::public.payment_status,
          updated_at = now()
      where id = pag.id;
    end if;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'cash', mov.id, 'estorno', jsonb_build_object('estorno_id', estorno_id, 'motivo', p_motivo, 'valor', mov.valor));

  return estorno_id;
end;
$$;

grant execute on function public.finance_meta_ler(text) to anon, authenticated;
grant execute on function public.finance_meta_texto(text) to anon, authenticated;
grant execute on function public.finance_meta_gravar(text, jsonb) to anon, authenticated;
grant execute on function public.finance_registrar_recebimento(uuid, uuid, numeric, date, uuid, text, text) to anon, authenticated;
grant execute on function public.finance_registrar_pagamento(uuid, uuid, numeric, date, uuid, text, text) to anon, authenticated;
grant execute on function public.finance_transferir(uuid, uuid, uuid, numeric, date, text) to anon, authenticated;
grant execute on function public.finance_estornar(uuid, uuid, text) to anon, authenticated;
