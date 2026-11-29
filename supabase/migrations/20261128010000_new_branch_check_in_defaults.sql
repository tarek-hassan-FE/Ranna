-- New branches use the entrance QR and require keys at check-in by default.
-- Existing branch snapshots keep their settings and their printed QR codes.
create or replace function public.ranna_create_branch(bid uuid, wid uuid, actor uuid, location text, map_url text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare original jsonb; details jsonb;
begin
  select data into strict original from public.ranna_workspaces
    where id=bid and business_workspace_id is null for update;
  if not exists(select 1 from public.ranna_members m where m.workspace_id=bid
    and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Business access disabled'; end if;
  if original#>>'{business,configured}' is distinct from 'true'
    or coalesce(original#>>'{business,type}','generic') not in ('car_wash','car_detailing')
    then raise exception 'Set up a vehicle business first'; end if;
  if exists(select 1 from public.ranna_workspaces where id=wid and business_workspace_id=bid)
    then return wid; end if;
  if length(trim(location)) not between 1 and 70 then raise exception 'Invalid branch location'; end if;
  if exists(select 1 from public.ranna_workspaces where (id=bid or business_workspace_id=bid)
    and lower(data#>>'{business,branch}')=lower(trim(location))) then raise exception 'Branch already exists'; end if;
  details := jsonb_build_object('type',original#>>'{business,type}','name',original#>>'{business,name}',
    'nameAr',coalesce(original#>>'{business,nameAr}',''),'branch',trim(location),
    'mapUrl',coalesce(map_url,''),'pickup','Please collect your vehicle at reception · استلم عربيتك من الاستقبال',
    'phone',coalesce(original#>>'{business,phone}',''),
    'configured',true,'waitlist',true,'joinEnabled',true,'returnEnabled',false,'loyalty',false,'target',8);
  if original#>'{business,services}' is not null then
    details:=details||jsonb_build_object('services',(original#>'{business,services}')-'hiddenIds',
      'servicesEnabled',coalesce((original#>>'{business,servicesEnabled}')::boolean,false));
  end if;
  if original#>'{business,placePolicy}' is not null then details:=details||jsonb_build_object('placePolicy',original#>'{business,placePolicy}'); end if;
  insert into public.ranna_workspaces(id,business_workspace_id,data)
  values(wid,bid,jsonb_build_object('business',details,'tickets','[]'::jsonb,'guests','[]'::jsonb,
    'members','[]'::jsonb,'activities','[]'::jsonb,'nextTicket',1,'nextGuest',1,'requests','[]'::jsonb));
  return wid;
end $$;
