-- Private reporting ledger. Triggers participate in the existing ticket transaction.
create table public.ranna_report_sources (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 kind text not null check(kind in ('ticket','guest')), id text not null,
 created_at timestamptz not null, phone text, data jsonb not null,
 primary key(workspace_id,kind,id)
);
create index ranna_report_sources_month on public.ranna_report_sources(workspace_id,created_at);
create index ranna_report_sources_phone on public.ranna_report_sources(workspace_id,phone,created_at);
create index ranna_report_sources_link on public.ranna_report_sources(workspace_id,(data->>'guestId')) where kind='ticket';
create table public.ranna_report_settings (
 workspace_id uuid primary key references public.ranna_workspaces(id) on delete cascade,
 captured_since timestamptz not null default now(), email_enabled boolean not null default false
);
create table public.ranna_monthly_reports (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 month text not null check(month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 summary jsonb not null, generated_at timestamptz not null default now(),
 primary key(workspace_id,month)
);
create table public.ranna_report_mail (
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 month text not null, status text not null default 'pending' check(status in ('pending','sending','sent','failed','uncertain')),
 attempts int not null default 0, lease_until timestamptz, first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(), sent_at timestamptz,
 primary key(workspace_id,month), foreign key(workspace_id,month) references public.ranna_monthly_reports(workspace_id,month) on delete cascade
);
alter table public.ranna_report_sources enable row level security;
alter table public.ranna_report_settings enable row level security;
alter table public.ranna_monthly_reports enable row level security;
alter table public.ranna_report_mail enable row level security;
revoke all on public.ranna_report_sources,public.ranna_report_settings,public.ranna_monthly_reports,public.ranna_report_mail from public,anon,authenticated;
grant all on public.ranna_report_sources,public.ranna_report_settings,public.ranna_monthly_reports,public.ranna_report_mail to service_role;

create function public.ranna_capture_report_item(wid uuid,k text,item jsonb,employees jsonb default '[]') returns void
language plpgsql set search_path='' as $$
begin
 if k not in ('ticket','guest') or item->>'id' is null or item->>'createdAt' is null then return; end if;
 insert into public.ranna_report_sources(workspace_id,kind,id,created_at,phone,data)
 values(wid,k,item->>'id',to_timestamp((item->>'createdAt')::numeric/1000),nullif(item->>'phone',''),
 (select jsonb_object_agg(key,value) from jsonb_each(item) where key=any(array['id','number','createdAt','phone','name','carModel','plate','status','calledAt','readyAt','collectedAt','completedAt','employeeId','guestId'])) || jsonb_build_object('employeeName',(select e->>'name' from jsonb_array_elements(employees) e where e->>'id'=item->>'employeeId' limit 1)))
 on conflict(workspace_id,kind,id) do update set phone=excluded.phone,
 data=excluded.data || jsonb_build_object('employeeName',coalesce(excluded.data->>'employeeName',ranna_report_sources.data->>'employeeName'))
 where ranna_report_sources.data is distinct from excluded.data;
end $$;
revoke all on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) to service_role;

create function public.ranna_capture_report_workspace() returns trigger language plpgsql set search_path='' as $$
declare item jsonb; k text;
begin
 insert into public.ranna_report_settings(workspace_id) values(new.id) on conflict do nothing;
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(new.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(new.id,k,item,coalesce(new.data->'employees','[]'));
 end loop; end loop; return new;
end $$;
revoke all on function public.ranna_capture_report_workspace() from public,anon,authenticated;
create trigger ranna_reporting_workspace after insert or update of data on public.ranna_workspaces for each row execute function public.ranna_capture_report_workspace();
create function public.ranna_capture_report_archive() returns trigger language plpgsql set search_path='' as $$
begin perform public.ranna_capture_report_item(new.workspace_id,new.kind,new.data);return new;end $$;
revoke all on function public.ranna_capture_report_archive() from public,anon,authenticated;
create trigger ranna_reporting_archive after insert or update on public.ranna_ticket_archive for each row execute function public.ranna_capture_report_archive();

-- Backfill only retained data; captured_since explicitly marks older history as partial.
insert into public.ranna_report_settings(workspace_id) select id from public.ranna_workspaces;
select public.ranna_capture_report_item(workspace_id,kind,data) from public.ranna_ticket_archive;
do $$ declare w record;item jsonb;k text;begin
 for w in select id,data from public.ranna_workspaces loop
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(w.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(w.id,k,item,coalesce(w.data->'employees','[]'));
 end loop;end loop;end loop;end $$;

-- One visit for a waiting entry and its linked ticket, even across calendar months.
create function public.ranna_report_visits(wid uuid,period text) returns table(data jsonb)
language sql stable set search_path='' as $$
 with visits as (
 select g.created_at,g.phone,
 g.data || coalesce(t.data,'{}') || jsonb_build_object('visitId',g.id,'createdAt',g.data->'createdAt','calledAt',g.data->'calledAt','serviceStartedAt',t.data->'createdAt','kind','guest') as d
 from public.ranna_report_sources g
 left join public.ranna_report_sources t on t.workspace_id=g.workspace_id and t.kind='ticket' and t.data->>'guestId'=g.id
 where g.workspace_id=wid and g.kind='guest'
 union all
 select t.created_at,t.phone,t.data || jsonb_build_object('visitId',t.id,'serviceStartedAt',t.data->'createdAt','kind','ticket')
 from public.ranna_report_sources t where t.workspace_id=wid and t.kind='ticket'
 and not exists(select 1 from public.ranna_report_sources g where g.workspace_id=wid and g.kind='guest' and g.id=t.data->>'guestId')
 )
 select d || jsonb_build_object('returning',phone is not null and exists(
 select 1 from public.ranna_report_sources p where p.workspace_id=wid and p.phone=visits.phone and p.created_at<visits.created_at))
 from visits where created_at >= (period||'-01')::timestamp at time zone 'Africa/Cairo'
 and created_at < ((period||'-01')::date+interval '1 month')::timestamp at time zone 'Africa/Cairo'
 order by created_at,d->>'visitId';
$$;
revoke all on function public.ranna_report_visits(uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_report_visits(uuid,text) to service_role;

create function public.ranna_claim_report_mail(wid uuid,period text) returns boolean language plpgsql set search_path='' as $$
begin
 update public.ranna_report_mail set status='uncertain' where workspace_id=wid and month=period and status<>'sent'
 and first_attempt_at < now()-interval '23 hours';
 update public.ranna_report_mail set status='sending',attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),lease_until=now()+interval '2 minutes'
 where workspace_id=wid and month=period and attempts<5 and next_attempt_at<=now()
 and (status in ('pending','failed') or (status='sending' and lease_until<now()));
 return found;
end $$;
revoke all on function public.ranna_claim_report_mail(uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_claim_report_mail(uuid,text) to service_role;
create function public.ranna_due_reports(period text,mail_ready boolean default false) returns table(workspace_id uuid) language sql stable set search_path='' as $$
 select p.workspace_id from public.ranna_business_plans p join public.ranna_report_settings s using(workspace_id)
 left join public.ranna_monthly_reports r on r.workspace_id=p.workspace_id and r.month=period
 left join public.ranna_report_mail m on m.workspace_id=p.workspace_id and m.month=period
 where p.selected_plan='business' and (r.workspace_id is null or (mail_ready and s.email_enabled and
 (m.workspace_id is null or (m.status in ('pending','failed','sending') and m.attempts<5 and m.next_attempt_at<=now() and coalesce(m.lease_until,now())<=now()))))
 order by r.generated_at nulls first,p.workspace_id limit 2;
$$;
revoke all on function public.ranna_due_reports(text,boolean) from public,anon,authenticated;
grant execute on function public.ranna_due_reports(text,boolean) to service_role;
