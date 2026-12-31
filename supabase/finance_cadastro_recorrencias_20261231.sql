-- Cadastro de despesas recorrentes: data de vigência do valor, duplicata de cadastro ativo e vínculo do lançamento.
-- Não altera valor, vencimento, status, pagamento, caixa nem histórico dos lançamentos existentes.

do $$
begin
  if exists (
    select 1
    from public.payable_recorrencias
    where ativo = true
    group by user_id,
      lower(btrim(coalesce(descricao, ''))),
      lower(btrim(coalesce(fornecedor, ''))),
      lower(btrim(coalesce(recorrencia, '')))
    having count(*) > 1
  ) then
    raise exception 'Cadastro ativo duplicado. Índice único não criado.';
  end if;

  if exists (
    select 1
    from public.payables p
    where p.serie_recorrencia_id is not null
      and not exists (
        select 1 from public.payable_recorrencias c where c.id = p.serie_recorrencia_id
      )
  ) then
    raise exception 'Lançamento com série sem cadastro. Chave estrangeira não criada.';
  end if;
end $$;

alter table public.payable_recorrencias
  add column if not exists valor_vigente_desde date;

create unique index if not exists payable_recorrencias_ativo_uidx
  on public.payable_recorrencias (
    user_id,
    lower(btrim(coalesce(descricao, ''))),
    lower(btrim(coalesce(fornecedor, ''))),
    lower(btrim(coalesce(recorrencia, '')))
  )
  where ativo = true;

create index if not exists idx_payables_serie_recorrencia
  on public.payables (serie_recorrencia_id);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'payables_serie_recorrencia_fkey'
      and conrelid = 'public.payables'::regclass
  ) then
    alter table public.payables
      add constraint payables_serie_recorrencia_fkey
      foreign key (serie_recorrencia_id)
      references public.payable_recorrencias (id);
  end if;
end $$;
