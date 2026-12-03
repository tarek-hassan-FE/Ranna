-- A visit that used a loyalty reward was reported at its full price. What the customer paid is not
-- known, so it now has no amount, like the Pickup card. Otherwise unchanged from 20261203100000.
create or replace function public.ranna_capture_report_item(wid uuid,k text,item jsonb,employees jsonb default '[]',menu jsonb default '[]') returns void
language plpgsql set search_path='' as $$
begin
 if k not in ('ticket','guest') or item->>'id' is null or item->>'createdAt' is null then return; end if;
 insert into public.ranna_report_sources as saved(workspace_id,kind,id,created_at,phone,data)
 values(wid,k,item->>'id',to_timestamp((item->>'createdAt')::numeric/1000),nullif(item->>'phone',''),
 (select jsonb_object_agg(key,value) from jsonb_each(item) where key=any(array['id','number','createdAt','phone','name','carModel','plate','status','calledAt','readyAt','collectedAt','completedAt','employeeId','guestId','guestName','detailsConfirmedAt','stations','sectionId','receivedBy','handedOverBy','washPassId','loyaltyRedeem']))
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

create or replace function public.ranna_report_range(wid uuid,first_day date,until_day date) returns table(data jsonb)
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
   'charged',case when jsonb_array_length(coalesce(d#>'{services,items}','[]'))>0 and (d->>'washPassId' is null or pass_state is not null) and d->'loyaltyRedeem' is null
     then greatest(0,(d#>>'{services,total}')::bigint-case when pass_state in ('reserved','redeemed') then covered else 0 end) end)
 from visits where created_at >= first_day::timestamp at time zone 'Africa/Cairo'
 and created_at < until_day::timestamp at time zone 'Africa/Cairo'
 order by created_at,d->>'visitId';
$$;

-- Mark past visits that used a reward.
select public.ranna_capture_report_item(workspace_id,kind,data) from public.ranna_ticket_archive where data ? 'loyaltyRedeem';
