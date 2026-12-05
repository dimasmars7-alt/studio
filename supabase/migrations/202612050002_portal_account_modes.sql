begin;

create or replace function public.update_organization_portal_settings(
  p_organization_id uuid,
  p_settings jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare saved jsonb;
begin
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_settings) <> 'object' then raise exception 'INVALID_SETTINGS'; end if;
  saved:=jsonb_build_object(
    'title',left(coalesce(nullif(trim(coalesce(p_settings->'client'->>'title',p_settings->>'title','')),''),'Личный кабинет клиента'),120),
    'welcome',left(coalesce(nullif(trim(coalesce(p_settings->'client'->>'welcome',p_settings->>'welcome','')),''),'Здесь собраны доступные проекты, материалы и согласования.'),500),
    'accent',case when coalesce(p_settings->'client'->>'accent',p_settings->>'accent','') ~ '^#[0-9a-fA-F]{6}$' then coalesce(p_settings->'client'->>'accent',p_settings->>'accent') else '#c86f4a' end,
    'logoUrl',left(coalesce(p_settings->'client'->>'logoUrl',p_settings->>'logoUrl',''),1000),
    'showLogo',coalesce((coalesce(p_settings->'client'->>'showLogo',p_settings->>'showLogo','true'))::boolean,true),
    'sections',jsonb_build_object(
      'projects',coalesce((coalesce(p_settings->'client'->'sections'->>'projects',p_settings->'sections'->>'projects','true'))::boolean,true),
      'calendar',coalesce((coalesce(p_settings->'client'->'sections'->>'calendar',p_settings->'sections'->>'calendar','true'))::boolean,true),
      'content',coalesce((coalesce(p_settings->'client'->'sections'->>'content',p_settings->'sections'->>'content','true'))::boolean,true),
      'publications',coalesce((coalesce(p_settings->'client'->'sections'->>'publications',p_settings->'sections'->>'publications','true'))::boolean,true),
      'comments',coalesce((coalesce(p_settings->'client'->'sections'->>'comments',p_settings->'sections'->>'comments','true'))::boolean,true)
    ),
    'client',jsonb_build_object(
      'title',left(coalesce(nullif(trim(coalesce(p_settings->'client'->>'title',p_settings->>'title','')),''),'Личный кабинет клиента'),120),
      'welcome',left(coalesce(nullif(trim(coalesce(p_settings->'client'->>'welcome',p_settings->>'welcome','')),''),'Здесь собраны доступные проекты, материалы и согласования.'),500),
      'accent',case when coalesce(p_settings->'client'->>'accent',p_settings->>'accent','') ~ '^#[0-9a-fA-F]{6}$' then coalesce(p_settings->'client'->>'accent',p_settings->>'accent') else '#c86f4a' end,
      'logoUrl',left(coalesce(p_settings->'client'->>'logoUrl',p_settings->>'logoUrl',''),1000),
      'showLogo',coalesce((coalesce(p_settings->'client'->>'showLogo',p_settings->>'showLogo','true'))::boolean,true),
      'sections',jsonb_build_object(
        'projects',coalesce((coalesce(p_settings->'client'->'sections'->>'projects',p_settings->'sections'->>'projects','true'))::boolean,true),
        'calendar',coalesce((coalesce(p_settings->'client'->'sections'->>'calendar',p_settings->'sections'->>'calendar','true'))::boolean,true),
        'content',coalesce((coalesce(p_settings->'client'->'sections'->>'content',p_settings->'sections'->>'content','true'))::boolean,true),
        'publications',coalesce((coalesce(p_settings->'client'->'sections'->>'publications',p_settings->'sections'->>'publications','true'))::boolean,true),
        'comments',coalesce((coalesce(p_settings->'client'->'sections'->>'comments',p_settings->'sections'->>'comments','true'))::boolean,true)
      )
    ),
    'staff',jsonb_build_object(
      'title',left(coalesce(nullif(trim(p_settings->'staff'->>'title'),''),'Рабочий кабинет сотрудника'),120),
      'welcome',left(coalesce(nullif(trim(p_settings->'staff'->>'welcome'),''),'Здесь собраны рабочие проекты, расписание и задачи команды.'),500),
      'accent',case when coalesce(p_settings->'staff'->>'accent','') ~ '^#[0-9a-fA-F]{6}$' then p_settings->'staff'->>'accent' else '#c86f4a' end,
      'logoUrl',left(coalesce(p_settings->'staff'->>'logoUrl',''),1000),
      'showLogo',coalesce((p_settings->'staff'->>'showLogo')::boolean,true),
      'sections',jsonb_build_object(
        'projects',coalesce((p_settings->'staff'->'sections'->>'projects')::boolean,true),
        'calendar',coalesce((p_settings->'staff'->'sections'->>'calendar')::boolean,true),
        'content',coalesce((p_settings->'staff'->'sections'->>'content')::boolean,true),
        'publications',coalesce((p_settings->'staff'->'sections'->>'publications')::boolean,true),
        'comments',coalesce((p_settings->'staff'->'sections'->>'comments')::boolean,true)
      )
    )
  );
  update public.organizations set portal_settings=saved where id=p_organization_id and deleted_at is null;
  return saved;
end;
$$;

revoke all on function public.update_organization_portal_settings(uuid,jsonb) from public, anon;
grant execute on function public.update_organization_portal_settings(uuid,jsonb) to authenticated;

commit;

