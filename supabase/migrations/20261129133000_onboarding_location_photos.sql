-- Owners can save photos during setup. The public photo functions still require a configured location.
create or replace function public.ranna_save_center_photo(wid uuid, actor uuid, target_scope text, expected uuid, image_hex text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  bid uuid;
  actual uuid;
  saved uuid;
  target uuid;
begin
  if target_scope is null or target_scope not in ('center','branch') then raise exception 'Invalid photo scope'; end if;
  bid:=public.ranna_business_workspace(wid);
  target:=case when target_scope='center' then bid else wid end;
  perform 1 from public.ranna_workspaces
    where id=target
    and data#>>'{business,type}' in ('car_wash','car_detailing') for no key update;
  if not found then raise exception 'Location is unavailable'; end if;
  if not exists(select 1 from public.ranna_members m
    where m.workspace_id=bid and m.user_id=actor and m.role='owner' and m.revoked_at is null for share)
    then raise exception 'Owner access required'; end if;
  if not exists(select 1 from public.ranna_business_plans where workspace_id=bid and access_enabled for share)
    then raise exception 'Location is unavailable'; end if;
  select id into actual from public.ranna_center_photos where workspace_id=target and scope=target_scope;
  if actual is distinct from expected then raise exception 'Photo changed'; end if;
  if image_hex is null then
    delete from public.ranna_center_photos where workspace_id=target and scope=target_scope;
    return null;
  end if;
  if length(image_hex)>614400 then raise exception 'Photo too large'; end if;
  insert into public.ranna_center_photos(workspace_id,scope,image)
    values(target,target_scope,decode(image_hex,'hex'))
    on conflict(workspace_id,scope) do update set id=excluded.id,image=excluded.image
    returning id into saved;
  return saved;
end $$;
