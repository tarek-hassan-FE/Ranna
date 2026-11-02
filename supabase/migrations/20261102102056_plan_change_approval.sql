-- Existing selections remain active. Initial signup selection is unchanged.
create table public.ranna_plan_requests (
 id uuid primary key,
 workspace_id uuid not null references public.ranna_workspaces(id) on delete cascade,
 requested_by uuid not null,
 selected_plan text not null check(selected_plan in ('starter','growth','business')),
 billing_cycle text not null check(billing_cycle in ('monthly','annual')),
 previous_plan text not null,
 previous_cycle text not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 requested_at timestamptz not null default clock_timestamp(),
 reviewed_by uuid,
 reviewed_at timestamptz,
 check ((status='pending' and reviewed_by is null and reviewed_at is null) or
        (status<>'pending' and reviewed_by is not null and reviewed_at is not null))
);
create unique index ranna_plan_requests_pending on public.ranna_plan_requests(workspace_id) where status='pending';
create index ranna_plan_requests_latest on public.ranna_plan_requests(workspace_id,requested_at desc,id);
alter table public.ranna_plan_requests enable row level security;
revoke all on public.ranna_plan_requests from public,anon,authenticated;
grant select,insert,update on public.ranna_plan_requests to service_role;

create function public.ranna_request_plan_change(request_id uuid,wid uuid,actor uuid,plan_id text,cycle text)
returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; r public.ranna_plan_requests%rowtype;
begin
 select * into strict p from public.ranna_business_plans where workspace_id=wid for update;
 if not exists(select 1 from public.ranna_members where workspace_id=wid and user_id=actor and role='owner' and revoked_at is null) then
   raise exception 'Owner access required';
 end if;
 if not p.access_enabled then raise exception 'Business access disabled'; end if;
 select * into r from public.ranna_plan_requests where id=request_id;
 if found then
   if r.workspace_id<>wid or r.requested_by<>actor or r.selected_plan<>plan_id or r.billing_cycle<>cycle then raise exception 'Plan request retry mismatch'; end if;
   return to_jsonb(r);
 end if;
 if exists(select 1 from public.ranna_plan_requests where workspace_id=wid and status='pending') then raise exception 'Plan request pending'; end if;
 if p.selected_plan=plan_id and p.billing_cycle=cycle then raise exception 'Plan already selected'; end if;
 insert into public.ranna_plan_requests(id,workspace_id,requested_by,selected_plan,billing_cycle,previous_plan,previous_cycle)
 values(request_id,wid,actor,plan_id,cycle,p.selected_plan,p.billing_cycle) returning * into r;
 return to_jsonb(r);
end $$;

-- Only the creator-authenticated API calls this service-only RPC. The request ID
-- binds a decision to the exact requested plan; both decisions are retry-safe.
create function public.ranna_review_plan_change(request_id uuid,wid uuid,actor uuid,decision text)
returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; r public.ranna_plan_requests%rowtype;
begin
 if decision is null or decision not in ('approved','rejected') then raise exception 'Invalid plan decision'; end if;
 select * into strict p from public.ranna_business_plans where workspace_id=wid for update;
 select * into r from public.ranna_plan_requests where id=request_id and workspace_id=wid for update;
 if not found then raise exception 'Plan request changed'; end if;
 if r.status=decision then return to_jsonb(r); end if;
 if r.status<>'pending' then raise exception 'Plan request changed'; end if;
 if decision='approved' then
   if p.selected_plan<>r.previous_plan or p.billing_cycle<>r.previous_cycle then raise exception 'Plan request changed'; end if;
   update public.ranna_business_plans set selected_plan=r.selected_plan,billing_cycle=r.billing_cycle where workspace_id=wid;
 end if;
 update public.ranna_plan_requests set status=decision,reviewed_by=actor,reviewed_at=clock_timestamp() where id=request_id returning * into r;
 return to_jsonb(r);
end $$;
revoke all on function public.ranna_request_plan_change(uuid,uuid,uuid,text,text),public.ranna_review_plan_change(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_request_plan_change(uuid,uuid,uuid,text,text),public.ranna_review_plan_change(uuid,uuid,uuid,text) to service_role;

create or replace function public.ranna_creator_places(search_text text default '',page_number integer default 1,include_demos boolean default false)
returns jsonb language sql set search_path='' as $$
 with places as (
 select w.id,coalesce(nullif(w.data#>>'{business,nameAr}',''),nullif(w.data#>>'{business,name}',''),'نشاط بدون اسم') name,
 (select m.email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null order by m.id limit 1) owner_email,
 exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id) demo,
 p.selected_plan,p.billing_cycle,p.access_mode,p.trial_ends_at,p.access_enabled,p.access_version,
 r.id last_payment_id,latest.id recent_receipt_id,r.paid_on last_paid_on,r.selected_plan last_paid_plan,r.billing_cycle last_paid_cycle,r.recorded_at last_recorded_at,
 r.note last_payment_note, pending.plan_request
 from public.ranna_workspaces w left join public.ranna_business_plans p on p.workspace_id=w.id
 left join lateral (select * from public.ranna_manual_payments x where x.workspace_id=w.id order by x.paid_on desc,x.recorded_at desc,x.id desc limit 1) r on true
 left join lateral (select x.id from public.ranna_manual_payments x where x.workspace_id=w.id order by x.recorded_at desc,x.id desc limit 1) latest on true
 left join lateral (select jsonb_build_object('id',q.id,'selected_plan',q.selected_plan,'billing_cycle',q.billing_cycle,'requested_at',q.requested_at) plan_request
 from public.ranna_plan_requests q where q.workspace_id=w.id and q.status='pending' limit 1) pending on true
 ), visible as (
 select * from places where (include_demos or not demo) and position(lower(left(search_text,80)) in lower(name||' '||coalesce(owner_email,'')))>0
 ), counts as (select count(*) total,greatest(1,ceil(count(*)/12.0)::int) pages from visible), paging as (
 select *,least(greatest(page_number,1),pages) page from counts
 )
 select jsonb_build_object('total',total,'pages',pages,'page',page,'places',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.id) from (select * from visible order by name,id limit 12 offset ((select page from paging)-1)*12) v),'[]'::jsonb)) from paging;
$$;

