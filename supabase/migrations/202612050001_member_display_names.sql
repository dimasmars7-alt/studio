begin;

-- Return safe display data for the protected owner-only access directory.
-- The directory already exposes member email and permissions to the owner;
-- this adds the profile name without opening direct profile-table access.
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
  audit_rows jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at asc), '[]'::jsonb) into member_rows
  from (
    select m.user_id,
      coalesce(nullif(m.email,''), u.email, '') as email,
      coalesce(nullif(p.display_name,''), u.email, 'Пользователь') as display_name,
      m.job_title, m.access, m.role, m.status, m.created_at
    from public.organization_members m
    left join auth.users u on u.id=m.user_id
    left join public.profiles p on p.id=m.user_id
    where m.organization_id = p_organization_id and m.status = 'active'
  ) m;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc), '[]'::jsonb) into invitation_rows
  from (
    select id, email, recipient_name, job_title, access, role, status, expires_at, created_at
    from public.organization_invitations
    where organization_id = p_organization_id
  ) i;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'action', a.action, 'actor_id', a.actor_id,
    'actor_email', actor_u.email, 'actor_name', actor_p.display_name,
    'target_user_id', a.target_user_id, 'target_email', target_u.email,
    'invitation_id', a.invitation_id, 'before_data', a.before_data,
    'after_data', a.after_data, 'created_at', a.created_at
  ) order by a.created_at desc, a.id desc), '[]'::jsonb) into audit_rows
  from (select * from public.organization_access_audit where organization_id=p_organization_id order by created_at desc, id desc limit 80) a
  left join auth.users actor_u on actor_u.id=a.actor_id
  left join public.profiles actor_p on actor_p.id=a.actor_id
  left join auth.users target_u on target_u.id=a.target_user_id;

  return jsonb_build_object('members',member_rows,'invitations',invitation_rows,'audit',audit_rows);
end;
$$;

revoke all on function public.organization_access_directory(uuid) from public, anon;
grant execute on function public.organization_access_directory(uuid) to authenticated;

commit;

