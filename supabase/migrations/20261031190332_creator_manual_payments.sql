alter table public.ranna_business_plans
 add column access_enabled boolean not null default true,
 add column access_version integer not null default 0;
create table public.ranna_access_events (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 enabled boolean not null,version integer not null,changed_by uuid not null,
 changed_at timestamptz not null default clock_timestamp(),
 unique(workspace_id,version)
);
alter table public.ranna_access_events enable row level security;
revoke all on public.ranna_access_events from public,anon,authenticated;
grant select,insert on public.ranna_access_events to service_role;

create function public.ranna_set_place_access(wid uuid,actor uuid,enabled boolean,expected_version integer)
returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype;
begin
 select * into strict p from public.ranna_business_plans where workspace_id=wid for update;
 -- Same desired state is safe to retry, including a lost HTTP response.
 if p.access_enabled=enabled then return jsonb_build_object('enabled',p.access_enabled,'version',p.access_version); end if;
 if p.access_version<>expected_version then raise exception 'Access state changed'; end if;
 update public.ranna_business_plans set access_enabled=enabled,access_version=access_version+1 where workspace_id=wid returning * into p;
 insert into public.ranna_access_events(workspace_id,enabled,version,changed_by) values(wid,enabled,p.access_version,actor);
 return jsonb_build_object('enabled',p.access_enabled,'version',p.access_version);
end $$;
revoke all on function public.ranna_set_place_access(uuid,uuid,boolean,integer) from public,anon,authenticated;
grant execute on function public.ranna_set_place_access(uuid,uuid,boolean,integer) to service_role;

create function public.ranna_guard_place_access() returns trigger language plpgsql set search_path='' as $$
declare enabled boolean;
begin
 select p.access_enabled into strict enabled from public.ranna_business_plans p where p.workspace_id=new.workspace_id for share;
 if not enabled then raise exception 'Business access disabled'; end if;
 return new;
end $$;
-- The command ledger is written inside the CAS transaction. A suspension that
-- wins the plan lock rolls back even an already-started operational mutation.
create trigger ranna_guard_place_access before insert on public.ranna_commands for each row execute function public.ranna_guard_place_access();
create trigger ranna_guard_subscription_access before insert or update on public.ranna_subscriptions for each row execute function public.ranna_guard_place_access();
revoke all on function public.ranna_guard_place_access() from public,anon,authenticated;
grant execute on function public.ranna_guard_place_access() to service_role;

-- Manual receipts are private accounting records, separate from plan preferences.
create table public.ranna_manual_payments (
 id uuid primary key,
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 selected_plan text not null check(selected_plan in ('starter','growth','business')),
 billing_cycle text not null check(billing_cycle in ('monthly','annual')),
 paid_on date not null,
 recorded_at timestamptz not null default clock_timestamp(),
 recorded_by uuid not null,
 note text not null default '' check(length(note)<=300)
);
create index ranna_manual_payments_latest on public.ranna_manual_payments(workspace_id,recorded_at desc,id);
alter table public.ranna_manual_payments enable row level security;
revoke all on public.ranna_manual_payments from public,anon,authenticated;
grant select,insert on public.ranna_manual_payments to service_role;

create function public.ranna_creator_places(search_text text default '',page_number integer default 1,include_demos boolean default false)
returns jsonb language sql set search_path='' as $$
 with places as (
 select w.id,coalesce(nullif(w.data#>>'{business,nameAr}',''),nullif(w.data#>>'{business,name}',''),'نشاط بدون اسم') name,
 (select m.email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null order by m.id limit 1) owner_email,
 exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id) demo,
 p.selected_plan,p.billing_cycle,p.access_mode,p.trial_ends_at,p.access_enabled,p.access_version,
 r.id last_payment_id,latest.id recent_receipt_id,r.paid_on last_paid_on,r.selected_plan last_paid_plan,r.billing_cycle last_paid_cycle,r.recorded_at last_recorded_at,
 r.note last_payment_note
 from public.ranna_workspaces w left join public.ranna_business_plans p on p.workspace_id=w.id
 left join lateral (select * from public.ranna_manual_payments x where x.workspace_id=w.id order by x.paid_on desc,x.recorded_at desc,x.id desc limit 1) r on true
 left join lateral (select x.id from public.ranna_manual_payments x where x.workspace_id=w.id order by x.recorded_at desc,x.id desc limit 1) latest on true
 ), visible as (
 select * from places where (include_demos or not demo) and position(lower(left(search_text,80)) in lower(name||' '||coalesce(owner_email,'')))>0
 ), counts as (select count(*) total,greatest(1,ceil(count(*)/12.0)::int) pages from visible), paging as (
 select *,least(greatest(page_number,1),pages) page from counts
 )
 select jsonb_build_object('total',total,'pages',pages,'page',page,'places',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.id) from (select * from visible order by name,id limit 12 offset ((select page from paging)-1)*12) v),'[]'::jsonb)) from paging;
$$;

create function public.ranna_record_manual_payment(payment_id uuid,wid uuid,actor uuid,plan_id text,cycle text,payment_date date,previous_payment uuid,payment_note text default '')
returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; previous uuid; receipt public.ranna_manual_payments%rowtype;
begin
 -- Serialize receipts with each other and owner package changes.
 select * into strict p from public.ranna_business_plans where workspace_id=wid for update;
 select * into receipt from public.ranna_manual_payments where id=payment_id;
 if found then
   if receipt.workspace_id<>wid or receipt.recorded_by<>actor or receipt.selected_plan<>plan_id or receipt.billing_cycle<>cycle or receipt.paid_on<>payment_date or receipt.note<>payment_note then raise exception 'Payment retry mismatch'; end if;
   return to_jsonb(receipt);
 end if;
 select id into previous from public.ranna_manual_payments where workspace_id=wid order by recorded_at desc,id desc limit 1;
 if previous is distinct from previous_payment or p.selected_plan<>plan_id or p.billing_cycle<>cycle then raise exception 'Payment state changed'; end if;
 if payment_date is null or payment_date>(clock_timestamp() at time zone 'Africa/Cairo')::date or payment_date<date '2000-01-01' then raise exception 'Invalid payment date'; end if;
 insert into public.ranna_manual_payments(id,workspace_id,selected_plan,billing_cycle,paid_on,recorded_by,note)
 values(payment_id,wid,plan_id,cycle,payment_date,actor,payment_note) returning * into receipt;
 return to_jsonb(receipt);
end $$;
revoke all on function public.ranna_creator_places(text,integer,boolean),public.ranna_record_manual_payment(uuid,uuid,uuid,text,text,date,uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_creator_places(text,integer,boolean),public.ranna_record_manual_payment(uuid,uuid,uuid,text,text,date,uuid,text) to service_role;

create or replace function public.ranna_claim_jobs(only_workspace uuid default null)
returns setof public.ranna_push_jobs language sql set search_path = '' as $$
  update public.ranna_push_jobs set attempts=attempts+1,next_attempt_at=now()+interval '60 seconds'
  where id in (select id from public.ranna_push_jobs where completed_at is null and next_attempt_at<=now()
    and exists(select 1 from public.ranna_business_plans p where p.workspace_id=ranna_push_jobs.workspace_id and p.access_enabled)
    and (only_workspace is null or workspace_id=only_workspace) order by next_attempt_at for update skip locked limit 20)
  returning *;
$$;

create or replace function public.ranna_due_queues() returns table(id uuid) language sql set search_path = '' as $$
  select w.id from public.ranna_workspaces w
  where exists(select 1 from public.ranna_business_plans p where p.workspace_id=w.id and p.access_enabled)
  and exists (select 1 from jsonb_array_elements(w.data->'guests') g
    where g->>'status'='called' and g->>'skipMode'='auto'
    and (g->>'deadlineAt')::bigint <= (extract(epoch from now())*1000)::bigint)
  order by w.id limit 50;
$$;

create or replace function public.ranna_due_reports(period text,mail_ready boolean default false) returns table(workspace_id uuid) language sql stable set search_path='' as $$
 select p.workspace_id from public.ranna_business_plans p join public.ranna_report_settings s using(workspace_id)
 left join public.ranna_monthly_reports r on r.workspace_id=p.workspace_id and r.month=period
 left join public.ranna_report_mail m on m.workspace_id=p.workspace_id and m.month=period
 where p.access_enabled and p.selected_plan='business' and (r.workspace_id is null or (mail_ready and s.email_enabled and
 (m.workspace_id is null or (m.status in ('pending','failed','sending') and m.attempts<5 and m.next_attempt_at<=now() and coalesce(m.lease_until,now())<=now()))))
 order by r.generated_at nulls first,p.workspace_id limit 2;
$$;
