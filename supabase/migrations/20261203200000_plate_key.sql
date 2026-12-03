-- Match a car by its plate however it was typed (ص ن ب ١٢٣٤, صنب1234, ص-ن-ب 1234).
-- Additive only: the stored plate text is never changed. Keep ranna_plate_key identical to plateKey() in lib/plate.ts.
create function public.ranna_plate_key(value text) returns text
language sql immutable parallel safe set search_path='' as $$
 select regexp_replace(
   translate(
     regexp_replace(coalesce(value,''),
       '[\u0009-\u000D\u0020\u00A0\u002D\u2010-\u2015_.,/|:\u060C\u0640\u064B-\u065F\u0670\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]','','g'),
     '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹أإآٱىئیېةھہەؤکڪabcdefghijklmnopqrstuvwxyz',
     '01234567890123456789ااااييييههههوككABCDEFGHIJKLMNOPQRSTUVWXYZ'),
   '^([0-9]+)([\u0621-\u064A]+)$','\2\1')
$$;
revoke all on function public.ranna_plate_key(text) from public,anon,authenticated;
grant execute on function public.ranna_plate_key(text) to service_role;

-- Generated, so existing rows are filled in now and every later check-in stays in step.
alter table public.ranna_guest_profiles add column plate_key text
  generated always as (nullif(public.ranna_plate_key(plate),'')) stored;
create index ranna_guest_profiles_plate_key on public.ranna_guest_profiles(workspace_id,plate_key);
-- A guest profile keeps only the latest car; older visits find the others.
create index ranna_ticket_archive_plate_key on public.ranna_ticket_archive(workspace_id,public.ranna_plate_key(data->>'plate'));

-- The car with this plate at one branch, and who brought it last. Exact plate only.
create function public.ranna_find_plate(wid uuid, searched text) returns jsonb
language sql stable security invoker set search_path='' as $$
 with wanted as (select public.ranna_plate_key(searched) as key),
 visits as (
   select v.item from public.ranna_workspaces w
     cross join lateral jsonb_array_elements(coalesce(w.data->'guests','[]')||coalesce(w.data->'tickets','[]')) v(item)
     where w.id=wid and public.ranna_plate_key(v.item->>'plate')=(select key from wanted)
   union all
   select a.data from public.ranna_ticket_archive a
     where a.workspace_id=wid and public.ranna_plate_key(a.data->>'plate')=(select key from wanted)
 ),
 cars as (
   select coalesce(item->>'phone','') phone, coalesce(item->>'carModel','') model,
     coalesce(nullif(item->>'guestName',''),nullif(item->>'name','Customer'),'') guest_name, item->>'plate' plate,
     coalesce((item->>'createdAt')::numeric,0) seen from visits
   union all
   select phone,car_model,name,plate,extract(epoch from last_seen)*1000 from public.ranna_guest_profiles
     where workspace_id=wid and plate_key=(select key from wanted)
 )
 select jsonb_build_object('plate',c.plate,'phone',c.phone,
   'name',coalesce(nullif(p.name,''),c.guest_name),
   'carModel',coalesce(nullif(c.model,''),(select m.model from cars m where m.model<>'' order by m.seen desc limit 1),''))
 from cars c left join public.ranna_guest_profiles p on p.workspace_id=wid and p.phone=c.phone
 where (select key from wanted)<>''
 order by (c.phone<>'') desc, c.seen desc limit 1
$$;
revoke all on function public.ranna_find_plate(uuid,text) from public,anon,authenticated;
grant execute on function public.ranna_find_plate(uuid,text) to service_role;

-- A wash pass covers its car even when the plate was typed with another form of a letter (ا / أ).
-- Both functions are otherwise unchanged from 20261127214100 and 20261203110000.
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
      visit is null or (public.ranna_plate_key(p.plate)=nullif(public.ranna_plate_key(current_entry->>'plate'),'')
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

create or replace function public.ranna_apply_wash_pass(wid uuid, previous jsonb, following jsonb, action_name text, actor_id text)
returns void language plpgsql security invoker set search_path='' as $$
declare ticket jsonb; old_ticket jsonb; guest jsonb; selected_service jsonb; pass public.ranna_wash_periods%rowtype;
        pass_id uuid; bid uuid:=public.ranna_business_workspace(wid);
begin
  for ticket in select value from jsonb_array_elements(following->'tickets') where value ? 'washPassId' loop
    select value into old_ticket from jsonb_array_elements(previous->'tickets') where value->>'id'=ticket->>'id';
    if old_ticket=ticket then continue; end if;
    pass_id:=(ticket->>'washPassId')::uuid;
    if old_ticket is null then
      if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and selected_plan<>'starter')
        then raise exception 'Wash pass unavailable'; end if;
      if action_name<>'guest.start' or ticket->>'guestId' is null or ticket->>'status'<>'preparing' then raise exception 'Invalid wash pass reservation'; end if;
      select value into guest from jsonb_array_elements(previous->'guests') where value->>'id'=ticket->>'guestId' and value->>'status' in ('waiting','called');
      select * into pass from public.ranna_wash_periods where id=pass_id and business_id=bid for update;
      if not found or guest is null or pass.phone is distinct from guest->>'phone' or public.ranna_plate_key(pass.plate) is distinct from nullif(public.ranna_plate_key(guest->>'plate'),'')
        or clock_timestamp()<pass.starts_at or clock_timestamp()>=pass.expires_at or public.ranna_pass_balance(pass_id)<=0
        then raise exception 'Wash pass unavailable'; end if;
      if previous#>>'{business,servicesEnabled}' is distinct from 'true'
        or coalesce(previous#>'{business,services,hiddenIds}' ? pass.service_id::text,false)
        or not exists(select 1 from jsonb_array_elements(previous#>'{business,services,items}') i where i->>'id'=pass.service_id::text and i->>'active'='true')
        then raise exception 'Wash service unavailable at this branch'; end if;
      select i into selected_service from jsonb_array_elements(guest#>'{services,items}') i where i->>'id'=pass.service_id::text;
      if selected_service is null or coalesce((selected_service->>'price')::integer,0)<=0
        then raise exception 'Wash pass requires a quoted service with a positive price'; end if;
      insert into public.ranna_wash_uses(workspace_id,ticket_id,guest_id,visit_number,period_id,covered_piasters,state,staff_actor)
        values(wid,(ticket->>'id')::uuid,(guest->>'id')::uuid,(guest->>'number')::bigint,pass_id,(selected_service->>'price')::integer,'reserved',actor_id::uuid);
    elsif old_ticket->'washPassId' is distinct from ticket->'washPassId' then
      raise exception 'Wash pass reservation cannot change';
    elsif old_ticket->>'status' is distinct from ticket->>'status' and ticket->>'status' in ('collected','cancelled') then
      perform 1 from public.ranna_wash_periods where id=pass_id for update;
      update public.ranna_wash_uses set state=case when ticket->>'status'='collected' then 'redeemed' else 'released' end,
        closed_at=now(),closed_by=case when actor_id like 'device:%' then null else actor_id::uuid end
        where workspace_id=wid and ticket_id=(ticket->>'id')::uuid and period_id=pass_id and state='reserved';
      if not found then raise exception 'Wash pass reservation unavailable'; end if;
    end if;
  end loop;
  if exists(select 1 from jsonb_array_elements(previous->'tickets') t
    join jsonb_array_elements(following->'tickets') n on n->>'id'=t->>'id'
    where t ? 'washPassId' and not n ? 'washPassId') then raise exception 'Wash pass reservation cannot be removed'; end if;
end $$;
