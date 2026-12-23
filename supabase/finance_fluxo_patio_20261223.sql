-- Fluxo Pátio → Contas a receber → Caixa.
-- Não apaga lançamentos existentes. As funções abaixo só agem quando o usuário confirma a ação.

create table if not exists public.finance_backup_20261223_receivables as
select * from public.receivables;

create table if not exists public.finance_backup_20261223_cash as
select * from public.cash_movements;

create table if not exists public.finance_backup_20261223_vehicles as
select * from public.vehicles;

create or replace function public.finance_voltar_retirada(
  p_user_id uuid,
  p_receivable_id uuid
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  veic public.vehicles%rowtype;
begin
  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Cobrança não encontrada.';
  end if;
  if upper(coalesce(rec.status::text, '')) = 'PAGO' or coalesce(rec.valor_recebido, 0) > 0 then
    raise exception 'Há pagamento nesta cobrança. Desfaça o recebimento no Caixa antes de voltar o veículo.';
  end if;
  if exists (
    select 1 from public.cash_movements
    where user_id = p_user_id and conta_id = rec.id and coalesce(estornado, false) = false and estorno_de is null
  ) then
    raise exception 'Há movimento de caixa nesta cobrança. Desfaça o recebimento no Caixa antes de voltar o veículo.';
  end if;
  if rec.vehicle_id is null then
    raise exception 'Esta cobrança não está ligada a um veículo.';
  end if;

  select * into veic from public.vehicles where id = rec.vehicle_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Veículo não encontrado.';
  end if;

  update public.vehicles
  set status = 'NO_PATIO'::public.vehicle_status,
      data_saida = null,
      payment_status = 'EM_ABERTO'::public.payment_status,
      updated_at = now()
  where id = veic.id;

  delete from public.patio_cycle_closures
  where user_id = p_user_id and receivable_id = rec.id;

  delete from public.receivables
  where id = rec.id and user_id = p_user_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'vehicle', veic.id, 'voltar_retirada', jsonb_build_object('receivable_id', rec.id, 'placa', veic.placa));

  return veic.id;
end;
$$;

create or replace function public.finance_apagar_cobranca(
  p_user_id uuid,
  p_receivable_id uuid
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
begin
  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Cobrança não encontrada.';
  end if;
  if upper(coalesce(rec.status::text, '')) = 'PAGO' or coalesce(rec.valor_recebido, 0) > 0 then
    raise exception 'Cobrança já recebida. Use o Caixa para desfazer ou apagar.';
  end if;
  if exists (
    select 1 from public.cash_movements
    where user_id = p_user_id and conta_id = rec.id
  ) then
    raise exception 'Esta cobrança tem movimento de caixa e não pode ser apagada por aqui.';
  end if;

  delete from public.patio_cycle_closures
  where user_id = p_user_id and receivable_id = rec.id;

  delete from public.receivables
  where id = rec.id and user_id = p_user_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'receivable', rec.id, 'apagar_cobranca', jsonb_build_object('vehicle_id', rec.vehicle_id, 'valor', rec.valor));

  return rec.id;
end;
$$;

create or replace function public.finance_editar_cobranca(
  p_user_id uuid,
  p_receivable_id uuid,
  p_rpp text,
  p_valor numeric
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  meta jsonb;
  nome text;
begin
  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe um valor maior que zero.';
  end if;
  nome := nullif(trim(coalesce(p_rpp, '')), '');
  if nome is null then
    raise exception 'Informe o RPP.';
  end if;

  select * into rec from public.receivables where id = p_receivable_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Cobrança não encontrada.';
  end if;
  if upper(coalesce(rec.status::text, '')) = 'PAGO' then
    raise exception 'Cobrança já recebida. Edite o recebimento no Caixa.';
  end if;
  if coalesce(rec.valor_recebido, 0) > p_valor + 0.009 then
    raise exception 'O valor não pode ficar menor que o já recebido.';
  end if;

  meta := public.finance_meta_ler(rec.responsavel_pagamento);
  meta := meta || jsonb_build_object('valor_faturado', round(p_valor, 2));

  update public.receivables
  set valor = round(p_valor, 2),
      responsavel_pagamento = public.finance_meta_gravar(nome, meta),
      updated_at = now()
  where id = rec.id;

  if rec.vehicle_id is not null then
    update public.vehicles
    set responsavel_financeiro_nome = nome,
        updated_at = now()
    where id = rec.vehicle_id and user_id = p_user_id;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'receivable', rec.id, 'editar_cobranca', jsonb_build_object('rpp', nome, 'valor', round(p_valor, 2)));

  return rec.id;
end;
$$;

create or replace function public.finance_editar_recebimento(
  p_user_id uuid,
  p_movimento_id uuid,
  p_data date,
  p_valor numeric,
  p_rpp text
) returns uuid
language plpgsql
as $$
declare
  mov public.cash_movements%rowtype;
  rec public.receivables%rowtype;
  outros numeric(14,2);
  nome text;
  meta jsonb;
begin
  if coalesce(p_valor, 0) <= 0 or p_data is null then
    raise exception 'Informe data e valor do recebimento.';
  end if;
  select * into mov from public.cash_movements where id = p_movimento_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Recebimento não encontrado.';
  end if;
  if coalesce(mov.estornado, false) or mov.estorno_de is not null then
    raise exception 'Este recebimento já foi desfeito.';
  end if;
  if upper(mov.tipo_conta::text) not in ('RECEBER', 'ENTRADA') then
    raise exception 'Só é possível editar um recebimento.';
  end if;

  nome := nullif(trim(coalesce(p_rpp, '')), '');

  update public.cash_movements
  set valor = round(p_valor, 2),
      data_movimento = (p_data::timestamp + interval '12 hours')
  where id = mov.id;

  if mov.conta_id is not null then
    select * into rec from public.receivables where id = mov.conta_id and user_id = p_user_id for update;
    if found then
      select coalesce(sum(valor), 0) into outros
      from public.cash_movements
      where user_id = p_user_id
        and conta_id = rec.id
        and id <> mov.id
        and upper(tipo_conta::text) in ('RECEBER', 'ENTRADA')
        and coalesce(estornado, false) = false
        and estorno_de is null
        and coalesce(excluir_do_saldo, false) = false;
      if outros + p_valor > coalesce(rec.valor, 0) + 0.009 then
        raise exception 'O valor recebido passa do valor da cobrança.';
      end if;
      meta := public.finance_meta_ler(rec.responsavel_pagamento);
      meta := meta || jsonb_build_object('valor_recebido', round(outros + p_valor, 2), 'data_pagamento', p_data::text);
      update public.receivables
      set valor_recebido = round(outros + p_valor, 2),
          status = case when outros + p_valor + 0.009 >= coalesce(rec.valor, 0) then 'PAGO'::public.payment_status else 'EM_ABERTO'::public.payment_status end,
          responsavel_pagamento = case
            when nome is null then public.finance_meta_gravar(rec.responsavel_pagamento, meta)
            else public.finance_meta_gravar(nome, meta)
          end,
          updated_at = now()
      where id = rec.id;
      if nome is not null and rec.vehicle_id is not null then
        update public.vehicles
        set responsavel_financeiro_nome = nome, updated_at = now()
        where id = rec.vehicle_id and user_id = p_user_id;
      end if;
    end if;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'cash', mov.id, 'editar_recebimento', jsonb_build_object('data', p_data, 'valor', round(p_valor, 2), 'rpp', nome));

  return mov.id;
end;
$$;

create or replace function public.finance_apagar_veiculo_definitivo(
  p_user_id uuid,
  p_actor_id uuid,
  p_vehicle_id uuid,
  p_confirmacao text
) returns jsonb
language plpgsql
as $$
declare
  veic public.vehicles%rowtype;
  rec_ids uuid[];
  cash_ids uuid[];
  insp_ids uuid[];
  tow_ids uuid[];
  fotos text[];
begin
  if p_actor_id is null or p_actor_id <> p_user_id then
    raise exception 'Somente o administrador pode apagar o histórico do veículo.';
  end if;

  select * into veic from public.vehicles where id = p_vehicle_id and user_id = p_user_id for update;
  if not found then
    raise exception 'Veículo não encontrado.';
  end if;
  if upper(trim(coalesce(p_confirmacao, ''))) <> upper(trim(coalesce(veic.placa, ''))) then
    raise exception 'A confirmação precisa repetir a placa do veículo.';
  end if;

  select coalesce(array_agg(id), '{}') into rec_ids
  from public.receivables where user_id = p_user_id and vehicle_id = veic.id;

  select coalesce(array_agg(id), '{}') into cash_ids
  from public.cash_movements
  where user_id = p_user_id
    and (
      conta_id = any(rec_ids)
      or descricao ilike '%' || veic.id::text || '%'
    );

  select coalesce(array_agg(id), '{}') into insp_ids
  from public.vehicle_entry_inspections where vehicle_id = veic.id;

  select coalesce(array_agg(storage_path), '{}') into fotos
  from public.vehicle_entry_inspection_photos
  where inspection_id = any(insp_ids) and storage_path is not null;

  if veic.foto_entrada_path is not null then
    fotos := fotos || veic.foto_entrada_path;
  end if;

  select coalesce(array_agg(id), '{}') into tow_ids
  from public.tow_services where vehicle_id = veic.id;

  if to_regclass('public.finance_conciliacao') is not null then
    delete from public.finance_conciliacao
    where user_id = p_user_id and (cash_movement_id = any(cash_ids) or receivable_id = any(rec_ids));
  end if;

  delete from public.cash_movements where user_id = p_user_id and id = any(cash_ids);
  delete from public.patio_cycle_closures where vehicle_id = veic.id;
  if to_regclass('public.payment_receipts') is not null then
    delete from public.payment_receipts where vehicle_id = veic.id;
  end if;
  if to_regclass('public.ampliguard_recibos') is not null then
    delete from public.ampliguard_recibos where vehicle_id = veic.id;
  end if;
  if to_regclass('public.cobranca_itens') is not null then
    delete from public.cobranca_itens where vehicle_id = veic.id;
  end if;
  if to_regclass('public.advocacy_office_link_history') is not null then
    delete from public.advocacy_office_link_history where vehicle_id = veic.id;
  end if;
  delete from public.receivables where user_id = p_user_id and vehicle_id = veic.id;

  if to_regclass('public.tow_service_payments') is not null then
    delete from public.tow_service_payments where service_id = any(tow_ids);
  end if;
  if to_regclass('public.tow_service_finance') is not null then
    delete from public.tow_service_finance where service_id = any(tow_ids);
  end if;
  delete from public.tow_services where vehicle_id = veic.id;

  delete from public.vehicle_entry_inspection_photos where inspection_id = any(insp_ids);
  delete from public.vehicle_entry_inspection_damages where inspection_id = any(insp_ids);
  delete from public.vehicle_entry_inspection_items where inspection_id = any(insp_ids);
  delete from public.vehicle_entry_inspections where vehicle_id = veic.id;
  delete from public.vehicle_events where vehicle_id = veic.id;
  delete from public.vehicles where id = veic.id and user_id = p_user_id;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'vehicle', veic.id, 'apagar_definitivo', jsonb_build_object('placa', veic.placa));

  return jsonb_build_object('vehicle_id', veic.id, 'placa', veic.placa, 'fotos', to_jsonb(fotos));
end;
$$;

grant execute on function public.finance_voltar_retirada(uuid, uuid) to anon, authenticated;
grant execute on function public.finance_apagar_cobranca(uuid, uuid) to anon, authenticated;
grant execute on function public.finance_editar_cobranca(uuid, uuid, text, numeric) to anon, authenticated;
grant execute on function public.finance_editar_recebimento(uuid, uuid, date, numeric, text) to anon, authenticated;
grant execute on function public.finance_apagar_veiculo_definitivo(uuid, uuid, uuid, text) to anon, authenticated;
