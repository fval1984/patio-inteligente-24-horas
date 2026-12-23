-- Contas a receber e Caixa por mês.
-- Preserva documentos com guarda legal por 5 anos antes de retirar o histórico operacional.

create table if not exists public.finance_guarda_legal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  vehicle_id uuid,
  placa text,
  guardar_ate date not null,
  conteudo jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.finance_guarda_legal enable row level security;
revoke all on table public.finance_guarda_legal from anon, authenticated;

drop function if exists public.finance_editar_cobranca(uuid, uuid, text, numeric);

create or replace function public.finance_editar_cobranca(
  p_user_id uuid,
  p_receivable_id uuid,
  p_rpp text,
  p_valor numeric,
  p_data_saida date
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
      period_end = case when p_data_saida is null then period_end else (p_data_saida::timestamp + interval '12 hours') end,
      updated_at = now()
  where id = rec.id;

  if rec.vehicle_id is not null then
    update public.vehicles
    set responsavel_financeiro_nome = nome,
        data_saida = case
          when p_data_saida is null then data_saida
          else (p_data_saida::timestamp + interval '12 hours')
        end,
        updated_at = now()
    where id = rec.vehicle_id and user_id = p_user_id;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'receivable', rec.id, 'editar_cobranca', jsonb_build_object('rpp', nome, 'valor', round(p_valor, 2), 'data_saida', p_data_saida));

  return rec.id;
end;
$$;

create or replace function public.finance_apagar_veiculo_definitivo(
  p_user_id uuid,
  p_actor_id uuid,
  p_vehicle_id uuid,
  p_confirmacao text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  veic public.vehicles%rowtype;
  rec_ids uuid[];
  cash_ids uuid[];
  insp_ids uuid[];
  tow_ids uuid[];
  fotos text[];
  guarda date;
  arquivo jsonb;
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
    and (conta_id = any(rec_ids) or descricao ilike '%' || veic.id::text || '%');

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

  guarda := (coalesce(veic.data_saida::date, current_date) + interval '5 years')::date;

  arquivo := jsonb_build_object(
    'veiculo', to_jsonb(veic),
    'fotos', to_jsonb(fotos),
    'vistorias', coalesce((select jsonb_agg(to_jsonb(i)) from public.vehicle_entry_inspections i where i.vehicle_id = veic.id), '[]'::jsonb),
    'fotos_vistoria', coalesce((select jsonb_agg(to_jsonb(p)) from public.vehicle_entry_inspection_photos p where p.inspection_id = any(insp_ids)), '[]'::jsonb),
    'itens_vistoria', coalesce((select jsonb_agg(to_jsonb(it)) from public.vehicle_entry_inspection_items it where it.inspection_id = any(insp_ids)), '[]'::jsonb),
    'avarias', coalesce((select jsonb_agg(to_jsonb(d)) from public.vehicle_entry_inspection_damages d where d.inspection_id = any(insp_ids)), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(to_jsonb(e)) from public.vehicle_events e where e.vehicle_id = veic.id), '[]'::jsonb),
    'cobrancas', coalesce((select jsonb_agg(to_jsonb(r)) from public.receivables r where r.vehicle_id = veic.id), '[]'::jsonb),
    'caixa', coalesce((select jsonb_agg(to_jsonb(c)) from public.cash_movements c where c.id = any(cash_ids)), '[]'::jsonb),
    'recibos', case when to_regclass('public.payment_receipts') is null then '[]'::jsonb
      else coalesce((select jsonb_agg(to_jsonb(pr)) from public.payment_receipts pr where pr.vehicle_id = veic.id), '[]'::jsonb) end,
    'recibos_ampliguard', case when to_regclass('public.ampliguard_recibos') is null then '[]'::jsonb
      else coalesce((select jsonb_agg(to_jsonb(ar)) from public.ampliguard_recibos ar where ar.vehicle_id = veic.id), '[]'::jsonb) end
  );

  insert into public.finance_guarda_legal (user_id, vehicle_id, placa, guardar_ate, conteudo)
  values (p_user_id, veic.id, veic.placa, guarda, arquivo);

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
  values (p_user_id, 'vehicle', veic.id, 'apagar_definitivo', jsonb_build_object('placa', veic.placa, 'guardar_ate', guarda));

  return jsonb_build_object('vehicle_id', veic.id, 'placa', veic.placa, 'guardar_ate', guarda, 'fotos', '[]'::jsonb);
end;
$$;

grant execute on function public.finance_editar_cobranca(uuid, uuid, text, numeric, date) to anon, authenticated;
grant execute on function public.finance_apagar_veiculo_definitivo(uuid, uuid, uuid, text) to anon, authenticated;
