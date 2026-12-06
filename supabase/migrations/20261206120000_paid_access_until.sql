-- A recorded manual payment now grants paid access until a date.
-- Monthly receipts add one calendar month and annual receipts one year. Coverage
-- runs through the end of the anniversary day (Cairo time). A receipt recorded
-- while paid access is still running extends from the current end date, so
-- paying early never loses days. Trial/pilot rows are unchanged; paid access is
-- an extra grant checked alongside them.
alter table public.ranna_business_plans add column paid_until timestamptz;

-- Backfill: replay receipts recorded before this migration, in recording order,
-- with the same rule as ranna_record_manual_payment below.
do $$
declare r record; current_until timestamptz; last_workspace uuid; paid_start timestamptz;
begin
 for r in select workspace_id,paid_on,billing_cycle from public.ranna_manual_payments order by workspace_id,recorded_at,id loop
   if last_workspace is distinct from r.workspace_id then
     if last_workspace is not null then update public.ranna_business_plans set paid_until=current_until where workspace_id=last_workspace; end if;
     last_workspace := r.workspace_id; current_until := null;
   end if;
   paid_start := (r.paid_on+1)::timestamp at time zone 'Africa/Cairo';
   if current_until is not null and current_until>paid_start-interval '1 day' then paid_start := current_until; end if;
   current_until := paid_start+case when r.billing_cycle='annual' then interval '1 year' else interval '1 month' end;
 end loop;
 if last_workspace is not null then update public.ranna_business_plans set paid_until=current_until where workspace_id=last_workspace; end if;
end $$;

create or replace function public.ranna_record_manual_payment(payment_id uuid,wid uuid,actor uuid,plan_id text,cycle text,payment_date date,previous_payment uuid,payment_note text default '')
returns jsonb language plpgsql set search_path='' as $$
declare p public.ranna_business_plans%rowtype; previous uuid; receipt public.ranna_manual_payments%rowtype; paid_start timestamptz;
begin
 -- Serialize receipts with each other and owner package changes.
 select * into strict p from public.ranna_business_plans where workspace_id=wid for update;
 select * into receipt from public.ranna_manual_payments where id=payment_id;
 if found then
   if receipt.workspace_id<>wid or receipt.recorded_by<>actor or receipt.selected_plan<>plan_id or receipt.billing_cycle<>cycle or receipt.paid_on<>payment_date or receipt.note<>payment_note then raise exception 'Payment retry mismatch'; end if;
   -- A retried receipt never extends access twice.
   return to_jsonb(receipt)||jsonb_build_object('paid_until',p.paid_until);
 end if;
 select id into previous from public.ranna_manual_payments where workspace_id=wid order by recorded_at desc,id desc limit 1;
 if previous is distinct from previous_payment or p.selected_plan<>plan_id or p.billing_cycle<>cycle then raise exception 'Payment state changed'; end if;
 if payment_date is null or payment_date>(clock_timestamp() at time zone 'Africa/Cairo')::date or payment_date<date '2000-01-01' then raise exception 'Invalid payment date'; end if;
 insert into public.ranna_manual_payments(id,workspace_id,selected_plan,billing_cycle,paid_on,recorded_by,note)
 values(payment_id,wid,plan_id,cycle,payment_date,actor,payment_note) returning * into receipt;
 -- Start of the day after payment, Cairo time: the payment day itself is covered.
 paid_start := (payment_date+1)::timestamp at time zone 'Africa/Cairo';
 if p.paid_until is not null and p.paid_until>paid_start-interval '1 day' then paid_start := p.paid_until; end if;
 update public.ranna_business_plans
   set paid_until=paid_start+case when cycle='annual' then interval '1 year' else interval '1 month' end
   where workspace_id=wid returning * into p;
 return to_jsonb(receipt)||jsonb_build_object('paid_until',p.paid_until);
end $$;
revoke all on function public.ranna_record_manual_payment(uuid,uuid,uuid,text,text,date,uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_record_manual_payment(uuid,uuid,uuid,text,text,date,uuid,text) to service_role;

create or replace function public.ranna_guard_trial_intake() returns trigger
language plpgsql security invoker set search_path='' as $$
declare p public.ranna_business_plans%rowtype;
begin
  select * into strict p from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(new.workspace_id) for share;
  if new.action in ('ticket.create','guest.create','guest.join') then
    if p.access_mode='trial' and clock_timestamp()>=p.trial_ends_at then
      if p.paid_until is null then raise exception 'Business trial expired'; end if;
      if clock_timestamp()>=p.paid_until then raise exception 'Business paid access expired'; end if;
    end if;
  end if;
  if p.selected_plan='starter' and (new.action like 'employee.%' or new.action like 'shift.%' or new.action like 'rotation.%' or new.action like 'member.%'
    or new.action in ('visit.redeem','loyalty.void','loyalty.configure','promotion.configure','promotions.configure','guest.member')) then raise exception 'Plan feature unavailable'; end if;
  return new;
end $$;

create or replace function public.ranna_creator_places(search_text text default '',page_number integer default 1,include_demos boolean default false)
returns jsonb language sql set search_path='' as $$
 with places as (
 select w.id,coalesce(nullif(w.data#>>'{business,nameAr}',''),nullif(w.data#>>'{business,name}',''),'نشاط بدون اسم') name,
 (select m.email from public.ranna_members m where m.workspace_id=w.id and m.role='owner' and m.revoked_at is null order by m.id limit 1) owner_email,
 exists(select 1 from public.ranna_internal_workspaces d where d.workspace_id=w.id) demo,
 p.selected_plan,p.billing_cycle,p.access_mode,p.trial_ends_at,p.paid_until,p.access_enabled,p.access_version,
 r.id last_payment_id,latest.id recent_receipt_id,r.paid_on last_paid_on,r.selected_plan last_paid_plan,r.billing_cycle last_paid_cycle,r.recorded_at last_recorded_at,
 r.note last_payment_note, pending.plan_request
 from public.ranna_workspaces w left join public.ranna_business_plans p on p.workspace_id=w.id
 left join lateral (select * from public.ranna_manual_payments x where x.workspace_id=w.id order by x.paid_on desc,x.recorded_at desc,x.id desc limit 1) r on true
 left join lateral (select x.id from public.ranna_manual_payments x where x.workspace_id=w.id order by x.recorded_at desc,x.id desc limit 1) latest on true
 left join lateral (select jsonb_build_object('id',q.id,'selected_plan',q.selected_plan,'billing_cycle',q.billing_cycle,'requested_at',q.requested_at) plan_request
 from public.ranna_plan_requests q where q.workspace_id=w.id and q.status='pending' limit 1) pending on true
 where w.business_workspace_id is null
 ), visible as (
 select * from places where (include_demos or not demo) and position(lower(left(search_text,80)) in lower(name||' '||coalesce(owner_email,'')))>0
 ), counts as (select count(*) total,greatest(1,ceil(count(*)/12.0)::int) pages from visible), paging as (
 select *,least(greatest(page_number,1),pages) page from counts
 )
 select jsonb_build_object('total',total,'pages',pages,'page',page,'places',coalesce((select jsonb_agg(to_jsonb(v) order by v.name,v.id) from (select * from visible order by name,id limit 12 offset ((select page from paging)-1)*12) v),'[]'::jsonb)) from paging;
$$;

create or replace function public.ranna_discover_centers(search_text text default '',page_number integer default 1,center_id uuid default null)
returns jsonb language sql stable set search_path='' as $$
 with centers as (
 select w.id,w.data,p.selected_plan,p.access_mode,p.trial_ends_at,p.paid_until,
 (select round(avg(r.rating),1) from public.ranna_center_reviews r where r.workspace_id=w.id) rating,
 (select count(*) from public.ranna_center_reviews r where r.workspace_id=w.id) review_count
 from public.ranna_workspaces w join public.ranna_business_plans p on p.workspace_id=coalesce(w.business_workspace_id,w.id)
 where p.access_enabled and w.data#>>'{business,configured}'='true'
 and w.data#>>'{business,type}' in ('car_wash','car_detailing')
 and not exists(select 1 from public.ranna_internal_workspaces i where i.workspace_id=coalesce(w.business_workspace_id,w.id))
 and (center_id is null or w.id=center_id)
 and position(lower(left(search_text,80)) in lower(coalesce(w.data#>>'{business,name}','')||' '||coalesce(w.data#>>'{business,nameAr}','')||' '||coalesce(w.data#>>'{business,branch}','')))>0
 ), page as (select * from centers order by lower(data#>>'{business,name}'),id limit 12 offset (greatest(1,least(page_number,100000))-1)*12)
 select jsonb_build_object('total',(select count(*) from centers),'items',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('reviews',case when center_id is null then '[]'::jsonb else
 (select coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) from (select rating,comment,created_at as "createdAt" from public.ranna_center_reviews where workspace_id=p.id order by created_at desc,customer_id limit 10) r) end)) from page p),'[]'::jsonb));
$$;
