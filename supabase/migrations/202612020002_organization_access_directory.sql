begin;

-- Return the owner-only team and invitation directory in one database call.
create or replace function public.organization_access_directory(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  member_rows jsonb;
  invitation_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.has_org_role(
    p_organization_id,
    array['owner']::public.organization_role[]
  ) then
    raise exception 'FORBIDDEN';
  end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at asc), '[]'::jsonb)
    into member_rows
  from (
    select user_id, email, job_title, access, role, status, created_at
    from public.organization_members
    where organization_id = p_organization_id and status = 'active'
  ) m;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc), '[]'::jsonb)
    into invitation_rows
  from (
    select id, email, job_title, access, role, status, expires_at, created_at
    from public.organization_invitations
    where organization_id = p_organization_id
  ) i;

  return jsonb_build_object(
    'members', member_rows,
    'invitations', invitation_rows
  );
end;
$$;

revoke all on function public.organization_access_directory(uuid) from public, anon;
grant execute on function public.organization_access_directory(uuid) to authenticated;

-- Invalidate existing unaccepted invitation links. Preserve accepted members
-- and active client sessions; these no longer depend on their invite links.
update public.organization_invitations
set status = 'revoked'
where status = 'pending';

update planner_private.client_invitations
set status = 'revoked', changed_at = now()
where status = 'open';

commit;

