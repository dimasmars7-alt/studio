begin;

-- The central account is identified by its verified login email and also kept
-- in the private allow-list for compatibility with existing deployments.
insert into planner_private.platform_administrators (user_id)
select id from auth.users where lower(email)=lower('dimasmars7@gmail.com')
on conflict (user_id) do nothing;

create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    lower(coalesce((select email from auth.users where id=auth.uid()),'')) = lower('dimasmars7@gmail.com')
    or exists (select 1 from planner_private.platform_administrators a where a.user_id = auth.uid())
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.load_workspace_snapshot_as_admin(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare result_row public.workspace_snapshots;
begin
  if auth.uid() is null or not public.is_platform_admin() then raise exception 'ADMIN_ACCESS_REQUIRED'; end if;
  select * into result_row from public.workspace_snapshots where organization_id=p_organization_id;
  if not found then return null; end if;
  return jsonb_build_object('organization_id',result_row.organization_id,'payload',result_row.payload,'schema_version',result_row.schema_version,'version',result_row.version,'updated_at',result_row.updated_at);
end;
$$;

revoke all on function public.load_workspace_snapshot_as_admin(uuid) from public, anon;
grant execute on function public.load_workspace_snapshot_as_admin(uuid) to authenticated;

commit;
