-- Missing passEligible is off for new sales. Existing balances and redemption
-- continue under their recorded terms; visit snapshots exclude catalog flags.
create or replace function public.ranna_check_services(previous jsonb, following jsonb, action_name text, actor_id text, wid uuid, rid uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare plan_id text; k text; entry jsonb; old_entry jsonb; source_entry jsonb; selection jsonb; line jsonb; catalog_item jsonb; amount bigint; seen text[];
begin
 select selected_plan into strict plan_id from public.ranna_business_plans where workspace_id=public.ranna_business_workspace(wid) for share;
 if previous #> '{business,services}' is distinct from following #> '{business,services}' then
   if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
   if action_name not in ('services.configure','services.availability') or not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id and role='owner' for share)
     then raise exception 'Service catalog requires owner'; end if;
   if action_name='services.configure' and (wid<>public.ranna_business_workspace(wid)
     or following#>'{business,services,hiddenIds}' is not null) then raise exception 'Shared menu requires the primary branch'; end if;
   if action_name='services.availability' and (wid=public.ranna_business_workspace(wid)
     or ((previous#>'{business,services}')-array['revision','hiddenIds']) is distinct from ((following#>'{business,services}')-array['revision','hiddenIds'])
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
         and exists(select 1 from public.ranna_members m
           where public.ranna_has_branch(m,wid,public.ranna_business_workspace(wid)) and user_id::text=actor_id
             and role in ('owner','admin','cashier','operator') for share))
       or (k='tickets' and old_entry is not null and action_name='ticket.details' and actor_id='ticket:'||(entry->>'id') and old_entry->>'phone' is null and old_entry->>'status'='preparing')) then raise exception 'Invalid service selection action'; end if;
     if plan_id not in ('growth','business') then raise exception 'Plan feature unavailable'; end if;
     if previous #>> '{business,servicesEnabled}' is distinct from 'true' then raise exception 'Service packages unavailable'; end if;
     selection:=entry->'services';amount:=0;seen:=array[]::text[];
     if jsonb_typeof(selection->'items') is distinct from 'array' or jsonb_array_length(selection->'items')>30
       or selection->>'currency' is distinct from 'EGP' or jsonb_typeof(selection->'note') is distinct from 'string' or length(selection->>'note')>500 then raise exception 'Invalid service selection'; end if;
     for line in select value from jsonb_array_elements(selection->'items') loop
       select value into catalog_item from jsonb_array_elements(coalesce(previous #> '{business,services,items}','[]')) where value->>'id'=line->>'id' and value->>'active'='true'
         and not coalesce(previous#>'{business,services,hiddenIds}' ? (value->>'id'),false);
       if catalog_item is null or line is distinct from catalog_item-array['active','passEligible'] or (line->>'id')=any(seen) then raise exception 'Invalid service price or package'; end if;
       amount:=amount+(catalog_item->>'price')::bigint;seen:=array_append(seen,line->>'id');
     end loop;
     if (selection->>'total')::bigint is distinct from amount then raise exception 'Invalid service total'; end if;
   end loop;
 end loop;
end $$;

create or replace function public.ranna_sell_wash_pass(wid uuid, actor uuid, pid uuid, mobile text, vehicle_plate text, service uuid,
  washes integer, paid integer, start_time timestamptz, end_time timestamptz, previous_period uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare bid uuid:=public.ranna_business_workspace(wid); item jsonb; p public.ranna_wash_periods%rowtype;
begin
  if not exists(select 1 from public.ranna_members m where public.ranna_has_branch(m,wid,bid)
    and m.user_id=actor and m.role in ('owner','admin','cashier','operator') for share)
    then raise exception 'Membership revoked or insufficient role'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  perform pg_advisory_xact_lock(hashtextextended(pid::text,27));
  select * into p from public.ranna_wash_periods where id=pid;
  if found then
    if p.business_id<>bid or p.sold_at_branch<>wid or p.sold_by<>actor or
      (p.phone,p.plate,p.service_id,p.quantity,p.price_piasters,p.starts_at,p.expires_at,p.renewed_from)
      is distinct from (mobile,public.ranna_pass_plate(vehicle_plate),service,washes,paid,start_time,end_time,previous_period)
      then raise exception 'Request identifier already used'; end if;
    return p.id;
  end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and selected_plan<>'starter')
    then raise exception 'Choose an available service'; end if;
  select i into item from public.ranna_workspaces w
    cross join lateral jsonb_array_elements(w.data#>'{business,services,items}') i
    where w.id=wid and w.data#>>'{business,type}' in ('car_wash','car_detailing')
    and w.data#>>'{business,servicesEnabled}'='true'
    and i->>'id'=service::text and i->>'active'='true'
    and i->>'passEligible'='true' and (i->>'price')::integer>0
    and not coalesce(w.data#>'{business,services,hiddenIds}' ? service::text,false);
  if item is null then raise exception 'Choose an available service'; end if;
  if previous_period is not null and not exists(select 1 from public.ranna_wash_periods p0
    where p0.id=previous_period and p0.business_id=bid and p0.phone=mobile and p0.plate=public.ranna_pass_plate(vehicle_plate) and p0.service_id=service)
    then raise exception 'Pass cannot be renewed'; end if;
  insert into public.ranna_wash_periods(id,business_id,sold_at_branch,sold_by,phone,plate,service_id,service_title,quantity,price_piasters,starts_at,expires_at,renewed_from)
    values(pid,bid,wid,actor,mobile,public.ranna_pass_plate(vehicle_plate),service,item->>'title',washes,paid,start_time,end_time,previous_period);
  return pid;
end $$;

create or replace function public.ranna_read_wash_passes(wid uuid, actor uuid, mobile text, visit uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare bid uuid:=public.ranna_business_workspace(wid); current_entry jsonb; staff_role text; result jsonb;
begin
  select m.role into staff_role from public.ranna_members m where public.ranna_has_branch(m,wid,bid) and m.user_id=actor;
  if staff_role is null or staff_role in ('display','handover') then raise exception 'Membership revoked or insufficient role'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled) then raise exception 'Business access disabled'; end if;
  if visit is not null then
    select g into current_entry from public.ranna_workspaces w
      cross join lateral jsonb_array_elements(w.data->'guests') g
      where w.id=wid and g->>'id'=visit::text and g->>'status' in ('waiting','called');
    if current_entry is null then return '[]'::jsonb; end if;
    mobile:=current_entry->>'phone';
  elsif staff_role not in ('owner','admin','cashier','operator') then raise exception 'Membership revoked or insufficient role';
  end if;
  select coalesce(jsonb_agg(to_jsonb(a) order by a.expires_at desc,a.id),'[]') into result from (
    select p.id,p.phone,p.plate,p.service_id,p.service_title,p.quantity,p.price_piasters,p.starts_at,p.expires_at,
      public.ranna_pass_balance(p.id) as remaining,
      case when staff_role='owner' and visit is null then
        (select coalesce(jsonb_agg(to_jsonb(u)||jsonb_build_object('branch',b.data#>>'{business,branch}','staff',m.email,'closed_staff',c.email) order by u.reserved_at desc),'[]') from public.ranna_wash_uses u join public.ranna_workspaces b on b.id=u.workspace_id
         left join public.ranna_members m on m.workspace_id=bid and m.user_id=u.staff_actor
         left join public.ranna_members c on c.workspace_id=bid and c.user_id=u.closed_by where u.period_id=p.id)
        end as uses,
      case when staff_role='owner' and visit is null then
        (select coalesce(jsonb_agg(to_jsonb(a)||jsonb_build_object('staff',m.email) order by a.created_at desc),'[]') from public.ranna_wash_adjustments a left join public.ranna_members m on m.workspace_id=bid and m.user_id=a.staff_actor where a.period_id=p.id)
        end as adjustments
    from public.ranna_wash_periods p where p.business_id=bid and p.phone=mobile and (
      visit is null or (p.plate=public.ranna_pass_plate(current_entry->>'plate')
        and p.starts_at<=now() and p.expires_at>now() and public.ranna_pass_balance(p.id)>0
        and exists(select 1 from public.ranna_workspaces b cross join lateral jsonb_array_elements(b.data#>'{business,services,items}') i
          where b.id=wid and b.data#>>'{business,servicesEnabled}'='true'
          and i->>'id'=p.service_id::text and i->>'active'='true' and not coalesce(b.data#>'{business,services,hiddenIds}' ? p.service_id::text,false))
        and exists(select 1 from jsonb_array_elements(current_entry#>'{services,items}') s
          where s->>'id'=p.service_id::text and (s->>'price')::integer>0)))
    order by p.expires_at desc,p.id limit 20
  ) a;
  return result;
end $$;

create function public.ranna_sell_wash_pass_receipt(wid uuid, actor uuid, pid uuid, mobile text,
  vehicle_plate text, service uuid, washes integer, paid integer, start_time timestamptz,
  end_time timestamptz, previous_period uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare receipt_id uuid; receipt jsonb;
begin
  receipt_id := public.ranna_sell_wash_pass(wid,actor,pid,mobile,vehicle_plate,service,washes,paid,start_time,end_time,previous_period);
  select jsonb_build_object('id',id,'plate',plate,'service_title',service_title,'quantity',quantity,
    'price_piasters',price_piasters,'starts_at',starts_at,'expires_at',expires_at) into strict receipt
    from public.ranna_wash_periods where id=receipt_id;
  return receipt;
end $$;
revoke all on function public.ranna_sell_wash_pass_receipt(uuid,uuid,uuid,text,text,uuid,integer,integer,timestamptz,timestamptz,uuid)
  from public,anon,authenticated;
grant execute on function public.ranna_sell_wash_pass_receipt(uuid,uuid,uuid,text,text,uuid,integer,integer,timestamptz,timestamptz,uuid)
  to service_role;
