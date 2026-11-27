-- Keep a terminal event time stable when an unrelated command rewrites the
-- retained archive. Older rows without a recorded time get a date fallback.
alter table public.ranna_ticket_archive add column closed_at timestamptz;
create index ranna_ticket_archive_branch_closed on public.ranna_ticket_archive(workspace_id, closed_at);
create index ranna_wash_periods_branch_created on public.ranna_wash_periods(sold_at_branch, created_at);
create index ranna_wash_uses_branch_closed on public.ranna_wash_uses(workspace_id, closed_at);

create function public.ranna_stamp_archive_close()
returns trigger language plpgsql set search_path='' as $$
declare recorded_at numeric;
begin
  if tg_op='UPDATE' and old.data->>'status'=new.data->>'status'
    and (new.data->>'status'<>'no_show' or old.data->'calledAt' is not distinct from new.data->'calledAt') then
    new.closed_at := old.closed_at;
    return new;
  end if;
  recorded_at := coalesce((new.data->>'collectedAt')::numeric,(new.data->>'completedAt')::numeric);
  new.closed_at := coalesce(to_timestamp(recorded_at/1000), statement_timestamp());
  return new;
end $$;
create trigger ranna_stamp_archive_close before insert or update on public.ranna_ticket_archive
  for each row execute function public.ranna_stamp_archive_close();
revoke all on function public.ranna_stamp_archive_close() from public,anon,authenticated;
grant execute on function public.ranna_stamp_archive_close() to service_role;

create function public.ranna_daily_close(wid uuid, actor uuid, report_day date, lane text, page_number integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  bid uuid := public.ranna_business_workspace(wid);
  day_start timestamptz := report_day::timestamp at time zone 'Africa/Cairo';
  day_end timestamptz := (report_day+1)::timestamp at time zone 'Africa/Cairo';
  is_today boolean := report_day=(now() at time zone 'Africa/Cairo')::date;
  workspace jsonb;
  result jsonb;
begin
  if not exists(select 1 from public.ranna_members m
    where public.ranna_has_branch(m,wid,bid) and m.user_id=actor and m.role in ('owner','admin'))
    or not exists(select 1 from public.ranna_business_plans p where p.workspace_id=bid and p.access_enabled)
    then raise exception 'Branch close access required'; end if;
  select data into strict workspace from public.ranna_workspaces where id=wid;
  if workspace#>>'{business,type}' not in ('car_wash','car_detailing')
    or workspace#>>'{business,type}' is null then raise exception 'Vehicle branch required'; end if;
  if report_day>(now() at time zone 'Africa/Cairo')::date or page_number not between 1 and 1250
    or lane not in ('all','completed','skipped','cancelled','outstanding')
    then raise exception 'Invalid close query'; end if;

  with archived as (
    select a.kind, a.data as entry,
      coalesce(a.closed_at,to_timestamp(coalesce((a.data->>'collectedAt')::numeric,(a.data->>'completedAt')::numeric,
        case when a.data->>'status'='no_show' then (a.data->>'calledAt')::numeric end,(a.data->>'createdAt')::numeric)/1000)) as ended,
      a.closed_at is null and a.data->>'collectedAt' is null and a.data->>'completedAt' is null as estimated_date
    from public.ranna_ticket_archive a
    where a.workspace_id=wid and (a.closed_at is null or (a.closed_at>=day_start and a.closed_at<day_end))
      and (a.kind='guest' or (a.kind='ticket' and a.data->>'guestId' is null))
      and a.data->>'status' in ('collected','completed','no_show','cancelled')
  ), closed_visits as (
    select kind,entry,ended as event_at,estimated_date,
      case entry->>'status' when 'no_show' then 'skipped' when 'cancelled' then 'cancelled' else 'completed' end as disposition
    from archived where ended>=day_start and ended<day_end
  ), outstanding as (
    select 'guest' as kind,g as entry,to_timestamp((g->>'createdAt')::numeric/1000) as event_at,false as estimated_date,'outstanding' as disposition
      from jsonb_array_elements(workspace->'guests') g where is_today and g->>'status' in ('waiting','called','in_service','ready')
    union all
    select 'ticket',t,to_timestamp((t->>'createdAt')::numeric/1000),false,'outstanding'
      from jsonb_array_elements(workspace->'tickets') t where is_today and t->>'guestId' is null and t->>'status' in ('preparing','ready')
  ), visits as (
    select * from closed_visits union all select * from outstanding
  ), amounts as (
    select v.*,
      case when jsonb_array_length(entry#>'{services,items}')>0 then (entry#>>'{services,total}')::integer end as quoted,
      u.state as pass_state,u.covered_piasters as coverage
    from visits v left join public.ranna_wash_uses u on u.workspace_id=wid
      and (case v.kind when 'guest' then u.guest_id else u.ticket_id end)=(v.entry->>'id')::uuid
  ), priced as (
    select *,
      case when disposition in ('completed','outstanding') and quoted is not null
        and (entry->>'washPassId' is null or pass_state is not null) then
        greatest(0,quoted-case when pass_state in ('reserved','redeemed') then coverage else 0 end)
      end as due
    from amounts
  ), filtered as (
    select * from priced where lane='all' or disposition=lane
  ), visible as (
    select * from filtered order by event_at desc,kind,entry->>'id',disposition limit 20 offset (page_number-1)*20
  ), sales as (
    select service_title,price_piasters,quantity,created_at from public.ranna_wash_periods
      where sold_at_branch=wid and created_at>=day_start and created_at<day_end
  ), uses as (
    select state,covered_piasters from public.ranna_wash_uses
      where workspace_id=wid and closed_at>=day_start and closed_at<day_end
  )
  select jsonb_build_object(
    'day',report_day,'branch',workspace#>>'{business,branch}','today',is_today,
    'activeShift',(select s->>'name' from jsonb_array_elements(coalesce(workspace->'shifts','[]')) s
        where s->>'id'=workspace#>>'{business,rotation,shiftId}'),
    'totals',(select jsonb_build_object(
        'completed',count(*) filter(where disposition='completed'),
        'skipped',count(*) filter(where disposition='skipped'),
        'cancelled',count(*) filter(where disposition='cancelled'),
        'outstanding',count(*) filter(where disposition='outstanding'),
        'completedDue',coalesce(sum(due) filter(where disposition='completed'),0),
        'outstandingDue',coalesce(sum(due) filter(where disposition='outstanding'),0),
        'unknown',count(*) filter(where disposition in ('outstanding','completed') and due is null),
        'approximate',count(*) filter(where estimated_date)) from priced),
    'passes',jsonb_build_object(
      'sold',(select count(*) from sales),
      'received',(select coalesce(sum(price_piasters),0) from sales),
      'redeemed',(select count(*) from uses where state='redeemed'),
      'coverage',(select coalesce(sum(covered_piasters),0) from uses where state='redeemed'),
      'released',(select count(*) from uses where state='released')),
    'visits',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',entry->>'id','kind',kind,'number',(entry->>'number')::integer,'plate',entry->>'plate',
      'status',entry->>'status','disposition',disposition,'at',event_at,'estimatedDate',estimated_date,
      'quoted',quoted,'covered',case when pass_state in ('reserved','redeemed') then coverage end,
      'due',due,'passState',pass_state
    ) order by event_at desc,kind,entry->>'id',disposition),'[]') from visible),
    'count',(select count(*) from filtered)
  ) into result;
  return result;
end $$;
revoke all on function public.ranna_daily_close(uuid,uuid,date,text,integer) from public,anon,authenticated;
grant execute on function public.ranna_daily_close(uuid,uuid,date,text,integer) to service_role;
