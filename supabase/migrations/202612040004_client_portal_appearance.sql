begin;

alter table public.organizations
  add column if not exists portal_settings jsonb not null default '{}'::jsonb;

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
    'title',left(coalesce(nullif(trim(p_settings->>'title'),''),'Личный кабинет клиента'),120),
    'welcome',left(coalesce(nullif(trim(p_settings->>'welcome'),''),'Здесь собраны доступные проекты, материалы и согласования.'),500),
    'accent',case when coalesce(p_settings->>'accent','') ~ '^#[0-9a-fA-F]{6}$' then p_settings->>'accent' else '#c86f4a' end,
    'logoUrl',left(coalesce(p_settings->>'logoUrl',''),1000),
    'showLogo',coalesce((p_settings->>'showLogo')::boolean,true),
    'sections',jsonb_build_object(
      'projects',coalesce((p_settings->'sections'->>'projects')::boolean,true),
      'calendar',coalesce((p_settings->'sections'->>'calendar')::boolean,true),
      'content',coalesce((p_settings->'sections'->>'content')::boolean,true),
      'publications',coalesce((p_settings->'sections'->>'publications')::boolean,true),
      'comments',coalesce((p_settings->'sections'->>'comments')::boolean,true)
    )
  );
  update public.organizations set portal_settings=saved where id=p_organization_id and deleted_at is null;
  return saved;
end;
$$;

revoke all on function public.update_organization_portal_settings(uuid,jsonb) from public, anon;
grant execute on function public.update_organization_portal_settings(uuid,jsonb) to authenticated;

commit;
