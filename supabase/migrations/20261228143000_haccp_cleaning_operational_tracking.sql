-- V2.05 — suivi opérationnel du nettoyage et de la désinfection
alter table public.haccp_cleaning_logs
  add column if not exists task_id text,
  add column if not exists service_period text,
  add column if not exists product_used text,
  add column if not exists dilution text,
  add column if not exists contact_time_minutes numeric(6,2),
  add column if not exists result text not null default 'done',
  add column if not exists corrective_action text,
  add column if not exists verified_by text;

alter table public.haccp_cleaning_logs
  drop constraint if exists haccp_cleaning_logs_result_check;
alter table public.haccp_cleaning_logs
  add constraint haccp_cleaning_logs_result_check
  check (result in ('done','nonconforming','not_done'));

create index if not exists haccp_cleaning_logs_task_date_idx
  on public.haccp_cleaning_logs(task_id, cleaning_date desc);

create index if not exists haccp_cleaning_logs_service_date_idx
  on public.haccp_cleaning_logs(cleaning_date desc, service_period);
