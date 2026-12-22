-- Reestruturação do Financeiro. Não apaga tabelas nem registros.
-- Backup prévio das bases atuais.

create table if not exists public.finance_backup_20261222_receivables as
select * from public.receivables;

create table if not exists public.finance_backup_20261222_payables as
select * from public.payables;

create table if not exists public.finance_backup_20261222_cash as
select * from public.cash_movements;

alter table public.receivables add column if not exists valor_recebido numeric(14,2);
alter table public.receivables add column if not exists cancelado boolean not null default false;
alter table public.receivables add column if not exists descricao_servico text;
alter table public.receivables add column if not exists data_lancamento date;

alter table public.payables add column if not exists fornecedor text;
alter table public.payables add column if not exists centro_custo text;
alter table public.payables add column if not exists valor_pago numeric(14,2) not null default 0;
alter table public.payables add column if not exists observacoes text;
alter table public.payables add column if not exists anexo_path text;
alter table public.payables add column if not exists data_lancamento date;
alter table public.payables add column if not exists cancelado boolean not null default false;
alter table public.payables add column if not exists parcela_grupo uuid;
alter table public.payables add column if not exists parcela_numero integer;
alter table public.payables add column if not exists parcela_total integer;

alter table public.cash_movements add column if not exists conta_financeira_id uuid;
alter table public.cash_movements add column if not exists transferencia_id uuid;
alter table public.cash_movements add column if not exists estornado boolean not null default false;
alter table public.cash_movements add column if not exists estorno_de uuid;
alter table public.cash_movements add column if not exists conciliado boolean not null default false;

create table if not exists public.finance_contas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  nome text not null,
  tipo text not null default 'BANCO' check (tipo in ('BANCO', 'CAIXA', 'OUTRA')),
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_centros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  nome text not null,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_categorias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  tipo text not null check (tipo in ('RECEITA', 'DESPESA')),
  nome text not null,
  ativa boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_historico (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  entidade text not null,
  entidade_id uuid,
  acao text not null,
  detalhe jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_conciliacao (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  conta_financeira_id uuid,
  origem text not null check (origem in ('OFX', 'CSV')),
  data_movimento date,
  descricao text,
  valor numeric(14,2) not null,
  tipo text not null check (tipo in ('ENTRADA', 'SAIDA')),
  fitid text,
  cash_movement_id uuid,
  receivable_id uuid,
  payable_id uuid,
  situacao text not null default 'PENDENTE' check (situacao in ('PENDENTE', 'CONCILIADO', 'IGNORADO')),
  created_at timestamptz not null default now()
);

create unique index if not exists finance_conciliacao_fitid_uidx
  on public.finance_conciliacao (user_id, fitid)
  where fitid is not null and fitid <> '';

create index if not exists finance_contas_user_idx on public.finance_contas (user_id, ativa);
create index if not exists finance_historico_user_idx on public.finance_historico (user_id, created_at desc);
create index if not exists finance_conciliacao_user_idx on public.finance_conciliacao (user_id, situacao);

insert into public.finance_contas (user_id, nome, tipo)
select dono.user_id, conta.nome, conta.tipo
from (
  select distinct user_id from public.receivables where user_id is not null
  union
  select distinct user_id from public.payables where user_id is not null
  union
  select distinct user_id from public.cash_movements where user_id is not null
) dono
cross join (
  values
    ('Nubank PJ', 'BANCO'),
    ('Banco Inter', 'BANCO'),
    ('Caixa em dinheiro', 'CAIXA')
) as conta(nome, tipo)
where not exists (
  select 1 from public.finance_contas c
  where c.user_id = dono.user_id and c.nome = conta.nome
);

insert into public.finance_centros (user_id, nome)
select dono.user_id, centro.nome
from (
  select distinct user_id from public.receivables where user_id is not null
  union
  select distinct user_id from public.payables where user_id is not null
  union
  select distinct user_id from public.cash_movements where user_id is not null
) dono
cross join (
  values ('Pátio'), ('Reboque'), ('Lava-jato'), ('Administrativo'), ('Outros')
) as centro(nome)
where not exists (
  select 1 from public.finance_centros c
  where c.user_id = dono.user_id and c.nome = centro.nome
);

insert into public.finance_categorias (user_id, tipo, nome)
select dono.user_id, cat.tipo, cat.nome
from (
  select distinct user_id from public.receivables where user_id is not null
  union
  select distinct user_id from public.payables where user_id is not null
  union
  select distinct user_id from public.cash_movements where user_id is not null
) dono
cross join (
  values
    ('RECEITA', 'Guarda e custódia'),
    ('RECEITA', 'Remoção de veículos'),
    ('RECEITA', 'Lavagem'),
    ('RECEITA', 'Outras receitas'),
    ('DESPESA', 'Aluguel'),
    ('DESPESA', 'Energia'),
    ('DESPESA', 'Água'),
    ('DESPESA', 'Internet'),
    ('DESPESA', 'Contabilidade'),
    ('DESPESA', 'Funcionários'),
    ('DESPESA', 'Combustível'),
    ('DESPESA', 'Manutenção'),
    ('DESPESA', 'Impostos'),
    ('DESPESA', 'Fornecedores'),
    ('DESPESA', 'Pró-labore'),
    ('DESPESA', 'Outras despesas')
) as cat(tipo, nome)
where not exists (
  select 1 from public.finance_categorias c
  where c.user_id = dono.user_id and c.tipo = cat.tipo and c.nome = cat.nome
);
