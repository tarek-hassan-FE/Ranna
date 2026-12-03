-- Owner reports by day, month or quarter, with the services, amount charged and cost of every visit.
-- Apply this BEFORE releasing the app code: once an owner saves a service cost, the old
-- ranna_check_services rejects check-ins that choose that service.
-- 1. ranna_check_services: a visit's saved services never carry the owner-only cost.
-- 2. ranna_capture_report_item: keep price, cost and total per visit in the private ledger.
-- 3. ranna_report_range: visits between two Cairo dates, with what was charged.

-- Unchanged from 20261202100000 except for 'cost' in the keys left out of a visit's services.
create or replace function public.ranna_check_services(previous jsonb, following jsonb, action_name text, actor_id text, wid uuid, rid uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; old_entry jsonb; source_entry jsonb; selection jsonb; line jsonb; catalog_item jsonb; amount bigint; seen text[];
begin
 select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid) for share;
 if previous #> '{business,services}' is distinct from following #> '{business,services}' then
   if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
   if action_name not in ('services.configure','services.availability') or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service catalog requires owner'; end if;
   if action_name='services.configure' and wid<>public.ranna_business_workspace(wid) then raise exception 'Shared menu requires the primary branch'; end if;
   -- The primary keeps its own unavailable services across menu edits, minus removed ones.
   if action_name='services.configure' and following#>'{business,services,hiddenIds}' is distinct from (
     case when previous#>'{business,services,hiddenIds}' is null then null else
       coalesce((select jsonb_agg(h.value order by h.ord) from jsonb_array_elements(previous#>'{business,services,hiddenIds}') with ordinality h(value,ord)
         where exists(select 1 from jsonb_array_elements(following#>'{business,services,items}') i where i->'id'=h.value)),'[]'::jsonb) end)
     then raise exception 'Invalid branch menu'; end if;
   if action_name='services.availability' and (((previous#>'{business,services}')-array['revision','hiddenIds']) is distinct from ((following#>'{business,services}')-array['revision','hiddenIds'])
     or jsonb_typeof(following#>'{business,services,hiddenIds}') is distinct from 'array'
     or exists(select 1 from jsonb_array_elements_text(following#>'{business,services,hiddenIds}') hidden
       where not exists(select 1 from jsonb_array_elements(previous#>'{business,services,items}') i where i->>'id'=hidden)))
       then raise exception 'Invalid branch menu'; end if;
   if (following #>> '{business,services,revision}')::bigint<>coalesce((previous #>> '{business,services,revision}')::bigint,0)+1
     or jsonb_typeof(following #> '{business,services,items}')<>'array' or jsonb_array_length(following #> '{business,services,items}')>30 then raise exception 'Invalid service catalog'; end if;
 end if;
 if previous #> '{business,servicesEnabled}' is distinct from following #> '{business,servicesEnabled}' then
   if action_name<>'feature.toggle' or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service switch requires owner'; end if;
   if following #>> '{business,servicesEnabled}'='true' and plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
 end if;
 if action_name='services.configure' and plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
 foreach k in array array['guests','tickets'] loop
   for entry in select value from jsonb_array_elements(following->k) loop
     select value into old_entry from jsonb_array_elements(previous->k) where value->>'id'=entry->>'id';
     if entry->'services' is not distinct from old_entry->'services' then continue; end if;
     -- A previously accepted waiting visit keeps its contract when service starts.
     if k='tickets' and old_entry is null and entry->>'guestId' is not null then
       select value into source_entry from jsonb_array_elements(previous->'guests') where value->>'id'=entry->>'guestId';
       if source_entry is not null and entry->'services' is not distinct from source_entry->'services' then continue; end if;
     end if;
     if old_entry->'services' is not null then raise exception 'Accepted services cannot change'; end if;
     if not ((k='guests' and old_entry is null and action_name='guest.join' and entry->>'id'=rid::text and actor_id like 'join:%')
       or (k='guests' and old_entry is null and action_name='guest.create' and entry->>'id'=rid::text and entry->>'status'='waiting'
         and previous#>>'{business,type}' in ('car_wash','car_detailing')
         and (exists(select 1 from public.ranna_members m
           where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id
             and role in ('owner','admin','cashier','operator') for share)
           -- A live phone paired to the reception station registers cars like reception staff.
           or exists(select 1 from jsonb_array_elements(coalesce(previous->'stationDevices','[]')) d
             where 'device:'||(d->>'id')=actor_id and d->>'station'='reception' and not d ? 'revokedAt'
               and (d->>'expiresAt')::numeric > extract(epoch from now())*1000)))
       or (k='tickets' and old_entry is not null and action_name='ticket.details' and actor_id='ticket:'||(entry->>'id') and old_entry->>'phone' is null and old_entry->>'status'='preparing')) then raise exception 'Invalid service selection action'; end if;
     if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
     if previous #>> '{business,servicesEnabled}' is distinct from 'true' then raise exception 'Service packages unavailable'; end if;
     selection:=entry->'services';amount:=0;seen:=array[]::text[];
     if jsonb_typeof(selection->'items') is distinct from 'array' or jsonb_array_length(selection->'items')>30
       or selection->>'currency' is distinct from 'EGP' or jsonb_typeof(selection->'note') is distinct from 'string' or length(selection->>'note')>500 then raise exception 'Invalid service selection'; end if;
     for line in select value from jsonb_array_elements(selection->'items') loop
       select value into catalog_item from jsonb_array_elements(coalesce(previous #> '{business,services,items}','[]')) where value->>'id'=line->>'id' and value->>'active'='true'
         and not coalesce(previous#>'{business,services,hiddenIds}' ? (value->>'id'),false);
       if catalog_item is null or line is distinct from catalog_item-array['active','passEligible','cost'] or (line->>'id')=any(seen) then raise exception 'Invalid service price or package'; end if;
       amount:=amount+(catalog_item->>'price')::bigint;seen:=array_append(seen,line->>'id');
     end loop;
     if (selection->>'total')::bigint is distinct from amount then raise exception 'Invalid service total'; end if;
   end loop;
 end loop;
end $$;

-- The shared menu is passed in, so the cost is read once per save and not once per visit.
drop function public.ranna_capture_report_item(uuid,text,jsonb,jsonb);
create function public.ranna_capture_report_item(wid uuid,k text,item jsonb,employees jsonb default '[]',menu jsonb default '[]') returns void
language plpgsql set search_path='' as $$
begin
 if k not in ('ticket','guest') or item->>'id' is null or item->>'createdAt' is null then return; end if;
 insert into public.ranna_report_sources as saved(workspace_id,kind,id,created_at,phone,data)
 values(wid,k,item->>'id',to_timestamp((item->>'createdAt')::numeric/1000),nullif(item->>'phone',''),
 (select jsonb_object_agg(key,value) from jsonb_each(item) where key=any(array['id','number','createdAt','phone','name','carModel','plate','status','calledAt','readyAt','collectedAt','completedAt','employeeId','guestId','guestName','detailsConfirmedAt','stations','sectionId','receivedBy','handedOverBy','washPassId']))
 || case when jsonb_typeof(item->'services'->'items')='array' then jsonb_build_object('services',jsonb_build_object(
   'total',item->'services'->'total',
   'items',(select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id',x->'id','title',x->'title','price',x->'price',
     'cost',(select m->'cost' from jsonb_array_elements(case when jsonb_typeof(menu)='array' then menu else '[]' end) m where m->>'id'=x->>'id' limit 1))) order by ord),'[]')
     from jsonb_array_elements(item->'services'->'items') with ordinality as lines(x,ord)))) else '{}' end
 || jsonb_build_object('employeeName',(select e->>'name' from jsonb_array_elements(employees) e where e->>'id'=item->>'employeeId' limit 1)))
 on conflict(workspace_id,kind,id) do update set phone=excluded.phone,
 data=excluded.data || jsonb_build_object('employeeName',coalesce(excluded.data->>'employeeName',saved.data->>'employeeName'))
   -- Accepted services never change, so the cost recorded with them stays too when the menu changes later.
   || case when saved.data#>'{services,total}' is not null then jsonb_build_object('services',saved.data->'services') else '{}' end
 where (saved.data-'services') is distinct from (excluded.data-'services')
   or (excluded.data ? 'services' and saved.data#>'{services,total}' is null);
end $$;
revoke all on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb,jsonb) to service_role;

create or replace function public.ranna_capture_report_workspace() returns trigger language plpgsql set search_path='' as $$
declare item jsonb; k text; menu jsonb:=coalesce(new.data#>'{business,services,items}','[]');
begin
 insert into public.ranna_report_settings(workspace_id) values(new.id) on conflict do nothing;
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(new.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(new.id,k,item,coalesce(new.data->'employees','[]'),menu);
 end loop; end loop; return new;
end $$;

-- `charged` is what the center collects: quoted services minus wash-pass coverage. It is null when
-- nothing was quoted or the pass coverage is unknown, like ranna_daily_close.
create function public.ranna_report_range(wid uuid,first_day date,until_day date) returns table(data jsonb)
language sql stable set search_path='' as $$
 with visits as (
 select g.created_at,g.phone,u.state as pass_state,u.covered_piasters as covered,
 g.data || coalesce(t.data,'{}') || jsonb_build_object('visitId',g.id,'createdAt',g.data->'createdAt','calledAt',g.data->'calledAt','serviceStartedAt',t.data->'createdAt','kind','guest','queueNumber',g.data->'number','name',coalesce(t.data->'guestName',g.data->'name'))
  -- The cost saved at check-in wins over the one read again when service started.
  || case when g.data#>'{services,total}' is not null then jsonb_build_object('services',g.data->'services') else '{}' end as d
 from public.ranna_report_sources g
 left join public.ranna_report_sources t on t.workspace_id=g.workspace_id and t.kind='ticket' and t.data->>'guestId'=g.id
 left join public.ranna_wash_uses u on u.workspace_id=g.workspace_id and u.guest_id::text=g.id
 where g.workspace_id=wid and g.kind='guest'
 union all
 select t.created_at,t.phone,u.state,u.covered_piasters,
 t.data || jsonb_build_object('visitId',t.id,'serviceStartedAt',t.data->'detailsConfirmedAt','kind','ticket','name',coalesce(t.data->'guestName',t.data->'name'))
 from public.ranna_report_sources t
 left join public.ranna_wash_uses u on u.workspace_id=t.workspace_id and u.ticket_id::text=t.id
 where t.workspace_id=wid and t.kind='ticket'
 and not exists(select 1 from public.ranna_report_sources g where g.workspace_id=wid and g.kind='guest' and g.id=t.data->>'guestId')
 )
 select d || jsonb_build_object('returning',phone is not null and exists(
   select 1 from public.ranna_report_sources p where p.workspace_id=wid and p.phone=visits.phone and p.created_at<visits.created_at),
   'charged',case when jsonb_array_length(coalesce(d#>'{services,items}','[]'))>0 and (d->>'washPassId' is null or pass_state is not null)
     then greatest(0,(d#>>'{services,total}')::bigint-case when pass_state in ('reserved','redeemed') then covered else 0 end) end)
 from visits where created_at >= first_day::timestamp at time zone 'Africa/Cairo'
 and created_at < until_day::timestamp at time zone 'Africa/Cairo'
 order by created_at,d->>'visitId';
$$;
revoke all on function public.ranna_report_range(uuid,date,date) from public,anon,authenticated;
grant execute on function public.ranna_report_range(uuid,date,date) to service_role;

-- Monthly emails, snapshots and weekly insights keep their call.
create or replace function public.ranna_report_visits(wid uuid,period text) returns table(data jsonb)
language sql stable set search_path='' as $$
 select r.data from public.ranna_report_range(wid,(period||'-01')::date,((period||'-01')::date+interval '1 month')::date) r;
$$;

-- Backfill totals and prices for visits still retained in archives and live snapshots.
select public.ranna_capture_report_item(workspace_id,kind,data) from public.ranna_ticket_archive;
do $$ declare w record;item jsonb;k text;begin
 for w in select id,data from public.ranna_workspaces loop
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(w.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(w.id,k,item,coalesce(w.data->'employees','[]'),coalesce(w.data#>'{business,services,items}','[]'));
 end loop;end loop;end loop;end $$;
