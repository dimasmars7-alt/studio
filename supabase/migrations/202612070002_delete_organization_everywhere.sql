begin;

-- Permanently removes one organization and every dependent cloud record.
-- The caller must be the organization owner or the central platform admin.
create or replace function public.delete_organization_everywhere(p_organization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, storage, extensions
as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'FORBIDDEN';
  end if;

  -- Storage objects are not covered by relational foreign-key cascades.
  delete from storage.objects
   where bucket_id = 'project-media'
     and name like p_organization_id::text || '/%';

  delete from public.organizations where id = p_organization_id;
  if not found then raise exception 'ORGANIZATION_NOT_FOUND'; end if;
  return true;
end;
$$;

revoke all on function public.delete_organization_everywhere(uuid) from public, anon;
grant execute on function public.delete_organization_everywhere(uuid) to authenticated;

commit;
