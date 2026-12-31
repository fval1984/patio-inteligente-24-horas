-- Configuração das recorrências de Contas a pagar.
-- Não altera valor, vencimento, status, pagamento nem caixa dos lançamentos existentes.

create table if not exists public.payable_recorrencias (
  id uuid primary key,
  user_id uuid not null,
  descricao text,
  fornecedor text,
  payable_category text,
  valor numeric(14, 2),
  recorrencia text,
  dia_vencimento smallint,
  data_inicial date,
  data_final date,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payable_recorrencias_recorrencia_chk check (
    recorrencia is null
    or recorrencia in ('semanal', 'quinzenal', 'mensal', 'bimestral', 'trimestral', 'semestral', 'anual')
  ),
  constraint payable_recorrencias_dia_chk check (
    dia_vencimento is null or dia_vencimento between 1 and 31
  )
);

create index if not exists idx_payable_recorrencias_user
  on public.payable_recorrencias (user_id, ativo);

insert into public.payable_recorrencias (
  id, user_id, descricao, fornecedor, payable_category, valor, recorrencia,
  dia_vencimento, data_inicial, data_final, ativo
)
select
  p.serie_recorrencia_id,
  p.user_id,
  max(btrim(regexp_replace(coalesce(p.descricao, ''), '^\[\[finmeta:.*?\]\]\s*', ''))),
  max(p.fornecedor),
  max(p.payable_category),
  max(p.valor),
  max(p.recorrencia),
  max(substring(p.data_vencimento::text from 9 for 2))::smallint,
  min(p.data_vencimento),
  null,
  bool_or(
    to_char(p.data_vencimento, 'YYYY-MM') >= to_char(((now() at time zone 'America/Sao_Paulo')::date - interval '1 month'), 'YYYY-MM')
  )
from public.payables p
where p.tipo = 'RECORRENTE'::public.expense_type
  and p.serie_recorrencia_id is not null
  and coalesce(p.cancelado, false) = false
group by p.serie_recorrencia_id, p.user_id
on conflict (id) do nothing;
