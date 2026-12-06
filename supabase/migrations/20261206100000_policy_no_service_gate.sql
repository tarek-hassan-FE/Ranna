-- Staff may start, finish and hand over a visit before the guest acknowledges the center policy.
-- Same function as 20261127010000_business_branches.sql, minus the status-transition gate.
create or replace function public.ranna_check_policy(previous jsonb, following jsonb, action_name text, actor_id text, rid uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare policy jsonb:=previous#>'{business,placePolicy}'; k text; item jsonb; old_item jsonb; receipt jsonb;
        check_receipt boolean; changes integer:=0;
begin
  if policy is distinct from following#>'{business,placePolicy}' then raise exception 'Publish policy through settings'; end if;
  foreach k in array array['guests','tickets'] loop
    for item in select value from jsonb_array_elements(following->k) loop
      select value into old_item from jsonb_array_elements(previous->k) where value->>'id'=item->>'id';
      receipt:=item->'policyReceipt';
      check_receipt:=false;
      if old_item is null then
        if ((k='guests' and action_name in ('guest.create','guest.join'))
          or (k='tickets' and action_name='ticket.create')) and policy is not null
          and previous#>>'{business,type}' in ('car_wash','car_detailing') then
          if item->>'policyRequired' is distinct from 'true' then raise exception 'Policy acknowledgement required'; end if;
          check_receipt:=action_name='guest.join';
          if not check_receipt and receipt is not null then raise exception 'Record policy acknowledgement separately'; end if;
        elsif item ?| array['policyRequired','policyReceipt'] then
          raise exception 'Invalid policy scope';
        end if;
      else
        if old_item->'policyRequired' is distinct from item->'policyRequired' then raise exception 'Invalid policy requirement'; end if;
        if old_item->'policyReceipt' is distinct from receipt then
          if old_item->'policyReceipt' is not null or action_name<>'policy.acknowledge'
            or old_item->>'policyRequired' is distinct from 'true'
            or old_item->>'status' not in ('waiting','called','preparing')
            or (old_item-'policyReceipt') is distinct from (item-'policyReceipt') then raise exception 'Invalid policy acknowledgement'; end if;
          check_receipt:=true;
          changes:=changes+1;
        end if;
      end if;
      if check_receipt then
        if policy is null or receipt->>'version' is distinct from policy->>'version'
          or ((receipt->>'language'='en' and policy->>'en'<>'') or receipt->>'language'='ar') is not true
          or jsonb_typeof(receipt->'at') is distinct from 'number' then raise exception 'Current policy acknowledgement required'; end if;
        if actor_id like 'join:%' then
          if (item->>'id')::uuid<>rid or receipt->>'source' is distinct from 'guest' or receipt ? 'by'
            then raise exception 'Invalid policy acknowledgement'; end if;
        elsif actor_id like 'ticket:%' then
          if actor_id <> 'ticket:'||(item->>'id') or receipt->>'source' is distinct from 'guest' or receipt ? 'by'
            then raise exception 'Invalid policy acknowledgement'; end if;
        elsif policy->>'assisted' is distinct from 'true' or receipt->>'source' is distinct from 'staff'
          or receipt->>'by' is distinct from actor_id then raise exception 'Invalid staff policy acknowledgement';
        end if;
      end if;
    end loop;
  end loop;
  if action_name='policy.acknowledge' and changes<>1 then raise exception 'Invalid policy acknowledgement'; end if;
end $$;
revoke all on function public.ranna_check_policy(jsonb,jsonb,text,text,uuid) from public,anon,authenticated;
grant execute on function public.ranna_check_policy(jsonb,jsonb,text,text,uuid) to service_role;
