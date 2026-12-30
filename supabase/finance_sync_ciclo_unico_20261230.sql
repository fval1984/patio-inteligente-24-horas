-- Apagar a última cobrança de uma saída não pode fazer a sincronização recriar o título.
-- Não altera caixa, valores nem baixas já gravadas.
-- Uma cobrança aberta por veículo. Aplicar só depois de retirar cópias extras.

CREATE UNIQUE INDEX IF NOT EXISTS receivables_uma_aberta_por_veiculo
  ON public.receivables (vehicle_id)
  WHERE vehicle_id IS NOT NULL
    AND status = 'EM_ABERTO'
    AND COALESCE(cancelado, false) = false;

create or replace function public.finance_apagar_cobranca(
  p_user_id uuid,
  p_receivable_id uuid
) returns uuid
language plpgsql
as $$
declare
  rec public.receivables%rowtype;
  veic public.vehicles%rowtype;
  ymd text;
  meta jsonb;
  ymds jsonb;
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

  if rec.vehicle_id is not null and not exists (
    select 1 from public.receivables
    where user_id = p_user_id and vehicle_id = rec.vehicle_id
  ) then
    select * into veic from public.vehicles where id = rec.vehicle_id and user_id = p_user_id for update;
    if found then
      ymd := to_char(coalesce(veic.data_saida, rec.period_end) at time zone 'America/Sao_Paulo', 'YYYY-MM-DD');
      if ymd is not null then
        meta := public.finance_meta_ler(veic.observacoes);
        ymds := coalesce(meta->'aguardando_dismissed_ymds', '[]'::jsonb);
        if jsonb_typeof(ymds) <> 'array' then
          ymds := '[]'::jsonb;
        end if;
        if not ymds @> to_jsonb(ymd) then
          ymds := ymds || to_jsonb(ymd);
        end if;
        meta := meta || jsonb_build_object('aguardando_dismissed_ymds', ymds);
        update public.vehicles
        set observacoes = public.finance_meta_gravar(veic.observacoes, meta)
        where id = veic.id and user_id = p_user_id;
      end if;
    end if;
  end if;

  insert into public.finance_historico (user_id, entidade, entidade_id, acao, detalhe)
  values (p_user_id, 'receivable', rec.id, 'apagar_cobranca', jsonb_build_object('vehicle_id', rec.vehicle_id, 'valor', rec.valor));

  return rec.id;
end;
$$;
