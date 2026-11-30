-- Weekly owner insights: keep the services a guest asked for in the private reporting ledger,
-- (id and title only; no prices or guest notes), plus station-mode stays and the car's section,
-- so the summary can count cars per service and per section per day and time each station. Everything else is unchanged from
-- 20261031134247_reporting_accuracy.sql. Visits captured before this keep no services.
create or replace function public.ranna_capture_report_item(wid uuid,k text,item jsonb,employees jsonb default '[]') returns void
language plpgsql set search_path='' as $$
begin
 if k not in ('ticket','guest') or item->>'id' is null or item->>'createdAt' is null then return; end if;
 insert into public.ranna_report_sources(workspace_id,kind,id,created_at,phone,data)
 values(wid,k,item->>'id',to_timestamp((item->>'createdAt')::numeric/1000),nullif(item->>'phone',''),
 (select jsonb_object_agg(key,value) from jsonb_each(item) where key=any(array['id','number','createdAt','phone','name','carModel','plate','status','calledAt','readyAt','collectedAt','completedAt','employeeId','guestId','guestName','detailsConfirmedAt','stations','sectionId']))
 || case when jsonb_typeof(item->'services'->'items')='array' then jsonb_build_object('services',jsonb_build_object('items',(select coalesce(jsonb_agg(jsonb_build_object('id',x->'id','title',x->'title')),'[]') from jsonb_array_elements(item->'services'->'items') x))) else '{}' end
 || jsonb_build_object('employeeName',(select e->>'name' from jsonb_array_elements(employees) e where e->>'id'=item->>'employeeId' limit 1)))
 on conflict(workspace_id,kind,id) do update set phone=excluded.phone,
 data=excluded.data || jsonb_build_object('employeeName',coalesce(excluded.data->>'employeeName',ranna_report_sources.data->>'employeeName'))
 where ranna_report_sources.data is distinct from excluded.data;
end $$;
revoke all on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.ranna_capture_report_item(uuid,text,jsonb,jsonb) to service_role;

-- Backfill services for visits still retained in archives and live snapshots.
select public.ranna_capture_report_item(workspace_id,kind,data) from public.ranna_ticket_archive;
do $$ declare w record;item jsonb;k text;begin
 for w in select id,data from public.ranna_workspaces loop
 for k in select unnest(array['ticket','guest']) loop
 for item in select value from jsonb_array_elements(coalesce(w.data->(case k when 'ticket' then 'tickets' else 'guests' end),'[]')) loop
 perform public.ranna_capture_report_item(w.id,k,item,coalesce(w.data->'employees','[]'));
 end loop;end loop;end loop;end $$;
