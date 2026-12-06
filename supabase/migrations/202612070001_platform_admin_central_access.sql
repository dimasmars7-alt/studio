begin;

-- Central administrators are assigned out-of-band in planner_private.
create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from planner_private.platform_administrators a where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.platform_admin_status()
returns boolean
language sql stable security definer set search_path = ''
as $$ select public.is_platform_admin(); $$;

revoke all on function public.platform_admin_status() from public, anon;
grant execute on function public.platform_admin_status() to authenticated;

create or replace function public.is_org_member(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id and m.user_id = auth.uid() and m.status = 'active'
  );
$$;

create or replace function public.has_org_role(p_organization_id uuid, p_roles public.organization_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role = any(p_roles)
  );
$$;

create or replace function public.has_org_access(p_organization_id uuid, p_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id and m.user_id = auth.uid()
      and m.status = 'active'
      and (m.role in ('owner','photographer') or (m.role = 'director' and coalesce((m.access ->> p_permission)::boolean, false)))
  );
$$;

revoke all on function public.is_org_member(uuid), public.has_org_role(uuid, public.organization_role[]), public.has_org_access(uuid,text) from public, anon;
grant execute on function public.is_org_member(uuid), public.has_org_role(uuid, public.organization_role[]), public.has_org_access(uuid,text) to authenticated;

alter table public.organization_invitations
  add column if not exists acting_as_user_id uuid references auth.users(id) on delete set null,
  add column if not exists acting_as_name text not null default '';

create or replace function public.create_organization_invitation_as_admin(
  p_organization_id uuid, p_email text, p_job_title text, p_access jsonb,
  p_recipient_name text, p_acting_as_user_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  normalized_email text := lower(trim(coalesce(p_email,'')));
  clean_name text := left(trim(coalesce(p_recipient_name,'')),120);
  clean_job text := left(trim(coalesce(p_job_title,'')),120);
  clean_access jsonb;
  token text := encode(gen_random_bytes(32),'hex');
  invite_id uuid;
  org_name text;
  acting_name text := '';
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.is_platform_admin() then raise exception 'ADMIN_ACCESS_REQUIRED'; end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL'; end if;
  if clean_name='' then raise exception 'RECIPIENT_NAME_REQUIRED'; end if;
  if p_acting_as_user_id is not null then
    select coalesce(nullif(p.display_name,''),u.email,'Директор') into acting_name
      from public.organization_members m join auth.users u on u.id=m.user_id
      left join public.profiles p on p.id=m.user_id
      where m.organization_id=p_organization_id and m.user_id=p_acting_as_user_id
        and m.status='active' and m.role='director';
    if acting_name is null then raise exception 'DIRECTOR_NOT_FOUND'; end if;
  end if;
  if exists (select 1 from public.organization_invitations i where i.organization_id=p_organization_id and i.email=normalized_email and i.status='pending' and i.expires_at>now()) then raise exception 'INVITATION_EXISTS'; end if;
  update public.organization_invitations set status='expired' where organization_id=p_organization_id and email=normalized_email and status='pending';
  clean_access=jsonb_build_object('projects',coalesce((p_access->>'projects')::boolean,false),'shoots',coalesce((p_access->>'shoots')::boolean,false),'content',coalesce((p_access->>'content')::boolean,false),'publications',coalesce((p_access->>'publications')::boolean,false),'comments',coalesce((p_access->>'comments')::boolean,false));
  select name into org_name from public.organizations where id=p_organization_id;
  if org_name is null then raise exception 'ORGANIZATION_NOT_FOUND'; end if;
  insert into public.organization_invitations (organization_id,email,role,token_hash,invited_by,recipient_name,job_title,access,acting_as_user_id,acting_as_name)
    values(p_organization_id,normalized_email,'director',encode(digest(token,'sha256'),'hex'),auth.uid(),clean_name,clean_job,clean_access,p_acting_as_user_id,coalesce(acting_name,'')) returning id into invite_id;
  return jsonb_build_object('id',invite_id,'email',normalized_email,'recipient_name',clean_name,'role','director','job_title',clean_job,'access',clean_access,'organization_name',org_name,'token',token,'acting_as_user_id',p_acting_as_user_id,'acting_as_name',coalesce(acting_name,''),'expires_at',now()+interval '7 days');
end;
$$;

revoke all on function public.create_organization_invitation_as_admin(uuid,text,text,jsonb,text,uuid) from public, anon;
grant execute on function public.create_organization_invitation_as_admin(uuid,text,text,jsonb,text,uuid) to authenticated;

create or replace function public.organization_access_directory(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member_rows jsonb; invitation_rows jsonb; audit_rows jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.has_org_role(p_organization_id,array['owner']::public.organization_role[]) then raise exception 'FORBIDDEN'; end if;
  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at asc),'[]'::jsonb) into member_rows from (
    select m.user_id,coalesce(nullif(m.email,''),u.email,'') email,coalesce(nullif(p.display_name,''),u.email,'Пользователь') display_name,m.job_title,m.access,m.role,m.status,m.created_at
    from public.organization_members m left join auth.users u on u.id=m.user_id left join public.profiles p on p.id=m.user_id
    where m.organization_id=p_organization_id and m.status='active') m;
  select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc),'[]'::jsonb) into invitation_rows from (
    select id,email,recipient_name,job_title,access,role,status,expires_at,created_at,acting_as_user_id,acting_as_name
    from public.organization_invitations where organization_id=p_organization_id) i;
  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'action',a.action,'actor_id',a.actor_id,'actor_email',actor_u.email,'actor_name',actor_p.display_name,'target_user_id',a.target_user_id,'target_email',target_u.email,'invitation_id',a.invitation_id,'before_data',a.before_data,'after_data',a.after_data,'created_at',a.created_at) order by a.created_at desc,a.id desc),'[]'::jsonb) into audit_rows
    from (select * from public.organization_access_audit where organization_id=p_organization_id order by created_at desc,id desc limit 80) a
    left join auth.users actor_u on actor_u.id=a.actor_id left join public.profiles actor_p on actor_p.id=a.actor_id left join auth.users target_u on target_u.id=a.target_user_id;
  return jsonb_build_object('members',member_rows,'invitations',invitation_rows,'audit',audit_rows,'platform_admin',public.is_platform_admin());
end; $$;
revoke all on function public.organization_access_directory(uuid) from public, anon;
grant execute on function public.organization_access_directory(uuid) to authenticated;

commit;
