-- Preserve confirmed guest names and measure direct-ticket service from guest confirmation.
-- Older direct tickets have no reliable start timestamp and are excluded from timing samples.
create or replace function public.ranna_capture_report_item(wid uuid,k text,item jsonb,employees jsonb default '[]') returns void
language plpgsql set search_path='' as $$
begin
 if k not in ('ticket','guest') or item->>'id' is null or item->>'createdAt' is null then return; end if;
 insert into public.ranna_report_sources(workspace_id,kind,id,created_at,phone,data)
 values(wid,k,item->>'id',to_timestamp((item->>'createdAt')::numeric/1000),nullif(item->>'phone',''),
 (select jsonb_object_agg(key,value) from jsonb_each(item) where key=any(array['id','number','createdAt','phone','name','carModel','plate','status','calledAt','readyAt','collectedAt','completedAt','employeeId','guestId','guestName','detailsConfirmedAt'])) || jsonb_build_object('employeeName',(select e->>'name' from jsonb_array_elements(employees) e where e->>'id'=item->>'employeeId' limit 1)))
 on conflict(workspace_id,kind,id) do update set phone=excluded.phone,
 data=excluded.data || jsonb_build_object('employeeName',coalesce(excluded.data->>'employeeName',ranna_report_sources.data->>'employeeName'))
 where ranna_report_sources.data is distinct from excluded.data;
end $$;
revoke all on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) to service_role;

create or replace function public.ranna_report_visits(wid uuid,period text) returns table(data jsonb)
language sql stable set search_path='' as $$
 with visits as (
 select g.created_at,g.phone,
 g.data || coalesce(t.data,'{}') || jsonb_build_object('visitId',g.id,'createdAt',g.data->'createdAt','calledAt',g.data->'calledAt','serviceStartedAt',t.data->'createdAt','kind','guest','name',coalesce(t.data->'guestName',g.data->'name')) as d
 from public.ranna_report_sources g
 left join public.ranna_report_sources t on t.workspace_id=g.workspace_id and t.kind='ticket' and t.data->>'guestId'=g.id
 where g.workspace_id=wid and g.kind='guest'
 union all
 select t.created_at,t.phone,t.data || jsonb_build_object('visitId',t.id,'serviceStartedAt',t.data->'detailsConfirmedAt','kind','ticket','name',coalesce(t.data->'guestName',t.data->'name'))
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

select public.ranna_capture_report_item(workspace_id,kind,data) from public.ranna_ticket_archive;
do $$ declare w record;item jsonb;k text;begin
 for w in select id,data from public.ranna_workspaces loop
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(w.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(w.id,k,item,coalesce(w.data->'employees','[]'));
 end loop;end loop;end loop;end $$;

