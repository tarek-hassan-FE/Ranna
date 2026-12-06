-- A paired Pickup phone commits as device:<id>, which is not a user id, so handing off a car paid with a
-- wash pass failed. Such a visit now closes without a staff user; the ticket keeps who handed it over.
-- Otherwise unchanged from 20261127205000.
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
      if not found or guest is null or pass.phone is distinct from guest->>'phone' or pass.plate<>public.ranna_pass_plate(guest->>'plate')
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
