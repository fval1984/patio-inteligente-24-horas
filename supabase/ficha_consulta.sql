-- Campos opcionais da ficha de consulta. O histórico continua em vehicle_events
-- mesmo que estas colunas ainda não existam.

alter table public.vehicles add column if not exists nfse_numero text;
alter table public.vehicles add column if not exists cobranca_status text;
alter table public.vehicles add column if not exists cobranca_em timestamptz;
alter table public.vehicles add column if not exists ficha_acordo text;

comment on column public.vehicles.nfse_numero is 'Número da nota fiscal informado na ficha do veículo.';
comment on column public.vehicles.cobranca_status is 'PENDENTE ou REALIZADA, controlado na ficha do veículo.';
comment on column public.vehicles.cobranca_em is 'Data da última cobrança registrada na ficha.';
comment on column public.vehicles.ficha_acordo is 'Observações e acordos com o responsável pelo pagamento.';
